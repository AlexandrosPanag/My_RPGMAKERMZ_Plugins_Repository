# =============================================
# 3D Object Extractor Mapper for MZ Simple 3D Plugin
# By Alexandros Panagiotakopoulos
# https://alexandrospanag.github.io
# Version 1.0
# LICENSE: CC BY NC SA 4.0
# =============================================

#!/usr/bin/env python3
"""Map tagger for Simple3D: drag boxes on a map image, get the note tags.

Install once:   pip install pillow
Run:            python map_tagger.py Map004.jpg
                (or just: python map_tagger.py, then pick the file)

Mouse:  left drag = add box          right click = delete box
        wheel = scroll               Shift+wheel = scroll sideways
        Ctrl+wheel = zoom            middle drag = pan
Keys:   1-9 = tag type               S = stamp (repeat last box) on/off
        Ctrl+Z = undo                Ctrl+C = copy all tags

3DBuilding makes a box (roof = sloped rows, peak = rows with no sides).
For a pointed roof, drag ONE box from the tip to the base and set "pointy tip"
to the number of rows the point takes up.
3DNote only describes an area (pick or type a label); the game ignores it.
"Export report" writes a .txt and a .png to attach when asking for help.
Put the map's .json (from the game's data folder) next to the image, or use
"Map data", to include the real tile numbers in the report.
"""
import argparse
import json
import re
import sys
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

from PIL import Image, ImageDraw, ImageTk

Image.MAX_IMAGE_PIXELS = None  # huge maps are expected

# name, colour, shape ("box", "column" = one tile wide, "tile" = single)
TYPES = [
    ("3DBuilding", "#ff8080", "box"),
    ("3DWall", "#ff4040", "box"),
    ("3DUp", "#40ff40", "box"),
    ("3DFlat", "#ffffff", "box"),
    ("3DBlock", "#ffd000", "column"),
    ("3DGap", "#ff40ff", "tile"),
    ("3DSideL", "#00e0ff", "column"),
    ("3DSideR", "#4080ff", "column"),
    ("3DEdgeL", "#ff9020", "column"),
    ("3DEdgeR", "#b070ff", "column"),
    ("3DSunk", "#00ffb0", "box"),
    ("3DDrop", "#c08050", "box"),
    ("3DNote", "#ffff80", "box"),
]
LABELS = ["building", "wall", "roof", "tree", "bush", "bridge", "merchant stand",
          "half up", "half down", "diagonal /", "diagonal \\", "stairs", "keep flat"]
INFO = {name: (colour, shape) for name, colour, shape in TYPES}
TAG = re.compile(r"<(%s):([^>]*)>" % "|".join(INFO), re.I)


def parse(text):
    """Split note text into boxes and the other lines (kept as they are)."""
    boxes, other = [], []
    names = {n.lower(): n for n in INFO}

    def take(match):
        body, kind = match[2], names[match[1].lower()]
        coords = re.match(r"\s*(\d+)\s*,\s*(\d+)(?:\s*(?:to|-)?\s*(\d+)\s*,\s*(\d+))?", body)
        if not coords:
            return match[0]
        x1, y1 = int(coords[1]), int(coords[2])
        x2, y2 = (int(coords[3]), int(coords[4])) if coords[3] else (x1, y1)
        rest = body[coords.end():].strip()

        def opt(name):
            found = re.search(rf"\b{name}\s*=?\s*(\d+)", rest, re.I)
            return int(found[1]) if found else 0

        box = {"type": kind, "rect": (min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2))}
        if kind == "3DWall":
            box.update(height=opt("height"),
                       at=opt("at") if re.search(r"\bat\s+\d", rest) else None)
        elif kind == "3DBuilding":
            box.update(roof=opt("roof"), peak=opt("peak"), tip=opt("tip"), depth=opt("depth"))
        elif kind == "3DNote":
            box["label"] = rest
        boxes.append(box)
        return ""

    for line in text.splitlines():
        rest = TAG.sub(take, line).strip()
        if rest and rest != "<3D>":
            other.append(rest)
    return boxes, other


def format_box(box):
    x1, y1, x2, y2 = box["rect"]
    text = f"{x1},{y1}"
    if box["type"] != "3DGap":
        text += f" to {x2},{y2}"
    for name in ("height", "roof", "peak", "tip", "depth"):
        if box.get(name):
            text += f" {name} {box[name]}"
    if box.get("at") is not None:
        text += f" at {box['at']}"
    if box.get("label"):
        text += " " + box["label"]
    return f"<{box['type']}: {text}>"


def warnings(boxes, cols, rows):
    """Likely mistakes, listed in the report."""
    found = []
    solid = {"3DBuilding", "3DWall", "3DUp"}
    for i, a in enumerate(boxes, 1):
        ax1, ay1, ax2, ay2 = a["rect"]
        if ax2 >= cols or ay2 >= rows:
            found.append(f"#{i} goes outside the map")
        for j, b in enumerate(boxes[i:], i + 1):
            bx1, by1, bx2, by2 = b["rect"]
            if (a["type"] in solid and b["type"] in solid
                    and ax1 <= bx2 and bx1 <= ax2 and ay1 <= by2 and by1 <= ay2):
                found.append(f"#{i} {a['type']} overlaps #{j} {b['type']}")
    return found


class Tagger:
    def __init__(self, root, path, tile):
        self.root, self.tile = root, tile
        if path.suffix.lower() != ".png":
            png = path.with_suffix(".png")
            # redo it when the .jpg has been exported again
            if not png.exists() or png.stat().st_mtime < path.stat().st_mtime:
                Image.open(path).convert("RGB").save(png)
            path = png
        self.image = Image.open(path).convert("RGB")
        self.cols = self.image.width // tile
        self.rows = self.image.height // tile
        self.save_path = path.with_name(path.stem + "_tags.txt")
        self.boxes, self.other = [], []
        self.image_path, self.map = path, None
        if path.with_suffix(".json").exists():
            self.read_map(path.with_suffix(".json"))
        if self.save_path.exists():
            self.boxes, self.other = parse(self.save_path.read_text(encoding="utf-8"))
        self.history = []
        self.zoom = 0.5
        self.ox = self.oy = 0  # top-left of the view, in image pixels
        self.drag = self.pan = self.hover = None
        self.last = self.boxes[-1] if self.boxes else None
        self.photo = None
        self.build_ui(path)

    def build_ui(self, path):
        self.root.title(f"Map tagger - {path.name} ({self.cols}x{self.rows} tiles)")
        self.root.geometry("1200x800")
        bar = tk.Frame(self.root)
        bar.pack(fill="x")
        self.kind = tk.StringVar(value="3DWall")
        tk.OptionMenu(bar, self.kind, *INFO).pack(side="left")
        tk.Button(bar, text="Bush / tree / stand / fence",
                  command=lambda: self.kind.set("3DUp")).pack(side="left", padx=4)
        extra = tk.Frame(self.root)
        extra.pack(fill="x")
        self.roof, self.peak, self.depth = tk.StringVar(), tk.StringVar(), tk.StringVar()
        self.tip = tk.StringVar()
        for label, var in (("Building roof", self.roof), ("peak", self.peak),
                           ("pointy tip /\\ rows", self.tip), ("depth", self.depth)):
            tk.Label(extra, text=label).pack(side="left", padx=(8, 2))
            tk.Entry(extra, textvariable=var, width=4).pack(side="left")
        tk.Label(extra, text="Note label").pack(side="left", padx=(8, 2))
        self.label = tk.StringVar(value=LABELS[0])
        ttk.Combobox(extra, textvariable=self.label, values=LABELS, width=16).pack(side="left")
        for text, command in (("Import file", self.import_file), ("Paste note", self.paste),
                              ("Map data", self.pick_map), ("Export report", self.export)):
            tk.Button(extra, text=text, command=command).pack(side="left", padx=3)
        self.height = tk.StringVar()
        self.at = tk.StringVar()
        for label, var in (("Wall height", self.height), ("at row", self.at)):
            tk.Label(bar, text=label).pack(side="left", padx=(8, 2))
            tk.Entry(bar, textvariable=var, width=4).pack(side="left")
        self.stamp = tk.BooleanVar()
        tk.Checkbutton(bar, text="Stamp (S)", variable=self.stamp,
                       command=self.draw).pack(side="left", padx=8)
        tk.Button(bar, text="Undo", command=self.undo).pack(side="left")
        tk.Button(bar, text="Copy tags", command=self.copy).pack(side="left", padx=4)
        self.status = tk.Label(bar, anchor="w")
        self.status.pack(side="left", fill="x", expand=True, padx=8)

        self.canvas = tk.Canvas(self.root, bg="#222", highlightthickness=0, cursor="crosshair")
        self.canvas.pack(fill="both", expand=True)
        c = self.canvas
        c.bind("<Configure>", lambda e: self.draw())
        c.bind("<ButtonPress-1>", self.press)
        c.bind("<B1-Motion>", self.motion)
        c.bind("<ButtonRelease-1>", self.release)
        c.bind("<Motion>", self.motion)
        c.bind("<ButtonPress-2>", self.pan_start)
        c.bind("<B2-Motion>", self.pan_move)
        c.bind("<ButtonPress-3>", self.delete)
        for event in ("<MouseWheel>", "<Button-4>", "<Button-5>"):
            c.bind(event, self.wheel)
        self.root.bind("<Key>", self.key)
        self.root.bind("<Control-z>", lambda e: self.undo())
        self.root.bind("<Control-c>", lambda e: self.copy())

    # ---- coordinates ----
    def tile_at(self, event):
        x = int((self.ox + event.x / self.zoom) // self.tile)
        y = int((self.oy + event.y / self.zoom) // self.tile)
        return max(0, min(x, self.cols - 1)), max(0, min(y, self.rows - 1))

    def screen(self, rect):
        x1, y1, x2, y2 = rect
        t, z = self.tile, self.zoom
        return ((x1 * t - self.ox) * z, (y1 * t - self.oy) * z,
                ((x2 + 1) * t - self.ox) * z, ((y2 + 1) * t - self.oy) * z)

    def dragged_rect(self):
        (ax, ay), (bx, by) = self.drag
        shape = INFO[self.kind.get()][1]
        if shape == "tile":
            return bx, by, bx, by
        if shape == "column":
            bx = ax
        return min(ax, bx), min(ay, by), max(ax, bx), max(ay, by)

    def stamped_box(self):
        """A copy of the last box, with its top-left on the hovered tile."""
        x1, y1, x2, y2 = self.last["rect"]
        x, y = self.hover
        box = dict(self.last, rect=(x, y, x + x2 - x1, y + y2 - y1))
        if box["at"] is not None:
            box["at"] += y - y1
        return box

    # ---- editing ----
    def press(self, event):
        self.canvas.focus_set()
        self.hover = self.tile_at(event)
        if self.stamp.get() and self.last:
            self.add(self.stamped_box())
        else:
            self.drag = [self.hover, self.hover]
            self.draw()

    def motion(self, event):
        tile = self.tile_at(event)
        if tile == self.hover:
            return
        self.hover = tile
        if self.drag:
            self.drag[1] = tile
        self.draw()

    def release(self, event):
        if not self.drag:
            return
        self.drag[1] = self.tile_at(event)
        rect = self.dragged_rect()
        self.drag = None
        kind = self.kind.get()
        if kind == "3DBlock" and rect[1] == rect[3]:
            messagebox.showinfo("3DBlock", "Drag at least 2 tiles: cap down to brick face.")
            self.draw()
            return
        def number(var):
            value = var.get().strip()
            return int(value) if value.isdigit() else None

        box = {"type": kind, "rect": rect}
        if kind == "3DWall":
            box.update(height=number(self.height), at=number(self.at))
        elif kind == "3DBuilding":
            box.update(roof=number(self.roof), peak=number(self.peak),
                       tip=number(self.tip), depth=number(self.depth))
        elif kind == "3DNote":
            box["label"] = self.label.get().replace(">", "").strip()
        self.add(box)

    def remember(self):
        self.history.append((list(self.boxes), list(self.other)))

    # ---- import and report ----
    def load_text(self, text):
        boxes, other = parse(text)
        if not boxes:
            messagebox.showinfo("Import", "No 3D tags found.")
            return
        self.remember()
        self.boxes, self.other, self.last = boxes, other, boxes[-1]
        self.save()
        self.draw()

    def import_file(self):
        path = filedialog.askopenfilename(filetypes=[("Text", "*.txt"), ("All files", "*.*")])
        if path:
            self.load_text(Path(path).read_text(encoding="utf-8-sig"))

    def paste(self):
        try:
            self.load_text(self.root.clipboard_get())
        except tk.TclError:
            messagebox.showinfo("Paste", "The clipboard has no text.")

    def read_map(self, path):
        try:
            data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
            if len(data["data"]) != data["width"] * data["height"] * 6:
                raise ValueError("wrong size")
            self.map = data
        except (OSError, ValueError, KeyError, TypeError) as error:
            messagebox.showerror("Map data", f"Not an MZ map file: {error}")

    def pick_map(self):
        path = filedialog.askopenfilename(filetypes=[("MZ map", "*.json")])
        if path:
            self.read_map(path)

    def report(self):
        lines = [f"MAP {self.image_path.name}: {self.cols}x{self.rows} tiles of {self.tile}px",
                 "", "NOTE", self.text(), "BOXES"]
        lines += [f"#{i} {format_box(b)}" for i, b in enumerate(self.boxes, 1)]
        lines += ["", "WARNINGS", *(warnings(self.boxes, self.cols, self.rows) or ["none"])]
        if not self.map:
            return "\n".join(lines + ["", "NO MAP DATA LOADED"]) + "\n"
        w, h, data = self.map["width"], self.map["height"], self.map["data"]
        lines += ["", f"MAP DATA {w}x{h}, tileset {self.map.get('tilesetId')}",
                  "Per box: tile ids by layer (z0-z3) and region (z5), one line per row."]
        for i, box in enumerate(self.boxes, 1):
            x1, y1, x2, y2 = box["rect"]
            # one extra tile all round, to show the surroundings
            xs = range(max(0, x1 - 1), min(w, x2 + 2))
            ys = range(max(0, y1 - 1), min(h, y2 + 2))
            lines.append(f"#{i} x {xs.start}..{xs.stop - 1}")
            for z in (0, 1, 2, 3, 5):
                grid = [[data[(z * h + y) * w + x] for x in xs] for y in ys]
                if any(map(any, grid)):
                    lines.append(f" z{z}")
                    lines += [f"  y{y}: " + " ".join(map(str, row)) for y, row in zip(ys, grid)]
        return "\n".join(lines) + "\n"

    def export(self):
        stem = self.image_path.with_name(self.image_path.stem + "_report")
        stem.with_suffix(".txt").write_text(self.report(), encoding="utf-8")
        picture = self.image.copy()
        pen = ImageDraw.Draw(picture)
        for i, box in enumerate(self.boxes, 1):
            x1, y1, x2, y2 = box["rect"]
            t, colour = self.tile, INFO[box["type"]][0]
            pen.rectangle((x1 * t, y1 * t, (x2 + 1) * t - 1, (y2 + 1) * t - 1),
                          outline=colour, width=4)
            pen.rectangle((x1 * t + 4, y1 * t + 4, x1 * t + 30, y1 * t + 18), fill="#000")
            pen.text((x1 * t + 7, y1 * t + 6), str(i), fill=colour)
        picture.save(stem.with_suffix(".png"))
        messagebox.showinfo("Report", f"Attach these two files:\n{stem}.txt\n{stem}.png")

    def add(self, box):
        self.remember()
        self.boxes.append(box)
        self.last = box
        self.save()
        self.draw()

    def delete(self, event):
        x, y = self.tile_at(event)
        for i in range(len(self.boxes) - 1, -1, -1):
            x1, y1, x2, y2 = self.boxes[i]["rect"]
            if x1 <= x <= x2 and y1 <= y <= y2:
                self.remember()
                del self.boxes[i]
                self.save()
                self.draw()
                return

    def undo(self):
        if self.history:
            self.boxes, self.other = self.history.pop()
            self.save()
            self.draw()

    # ---- output ----
    def text(self):
        return "\n".join(["<3D>", *self.other, *map(format_box, self.boxes)]) + "\n"

    def save(self):
        self.save_path.write_text(self.text(), encoding="utf-8")

    def copy(self):
        self.root.clipboard_clear()
        self.root.clipboard_append(self.text())
        self.status.config(text=f"Copied {len(self.boxes)} tags")

    # ---- view ----
    def key(self, event):
        if isinstance(event.widget, tk.Entry) or event.state & 0x4:
            return
        if event.char and event.char in "123456789":
            self.kind.set(TYPES[int(event.char) - 1][0])
            self.stamp.set(False)
        elif event.char.lower() == "s":
            self.stamp.set(not self.stamp.get())
        self.draw()

    def pan_start(self, event):
        self.pan = (event.x, event.y)

    def pan_move(self, event):
        self.ox -= (event.x - self.pan[0]) / self.zoom
        self.oy -= (event.y - self.pan[1]) / self.zoom
        self.pan = (event.x, event.y)
        self.draw()

    def wheel(self, event):
        up = event.num == 4 or event.delta > 0
        if event.state & 0x4:  # Ctrl: zoom around the pointer
            px, py = self.ox + event.x / self.zoom, self.oy + event.y / self.zoom
            self.zoom = max(0.1, min(4, self.zoom * (1.25 if up else 0.8)))
            self.ox, self.oy = px - event.x / self.zoom, py - event.y / self.zoom
        else:
            step = (-100 if up else 100) / self.zoom
            if event.state & 0x1:
                self.ox += step
            else:
                self.oy += step
        self.draw()

    def draw(self):
        c, z, t = self.canvas, self.zoom, self.tile
        w, h = c.winfo_width(), c.winfo_height()
        self.ox = max(0, min(self.ox, self.image.width - w / z))
        self.oy = max(0, min(self.oy, self.image.height - h / z))
        c.delete("all")
        # Only scale the visible part, so large maps stay fast
        left, top = int(self.ox), int(self.oy)
        right = min(self.image.width, int(self.ox + w / z) + 2)
        bottom = min(self.image.height, int(self.oy + h / z) + 2)
        size = (max(1, round((right - left) * z)), max(1, round((bottom - top) * z)))
        view = self.image.crop((left, top, right, bottom)).resize(size, Image.NEAREST)
        self.photo = ImageTk.PhotoImage(view)
        c.create_image((left - self.ox) * z, (top - self.oy) * z, image=self.photo, anchor="nw")

        if t * z >= 10:
            for x in range(left // t, right // t + 1):
                sx = (x * t - self.ox) * z
                c.create_line(sx, 0, sx, h, fill="#000", stipple="gray50")
                c.create_text(sx + 2, 2, text=x, anchor="nw", fill="#ff0")
            for y in range(top // t, bottom // t + 1):
                sy = (y * t - self.oy) * z
                c.create_line(0, sy, w, sy, fill="#000", stipple="gray50")
                c.create_text(2, sy + 12, text=y, anchor="nw", fill="#ff0")

        for box in self.boxes:
            x1, y1, x2, y2 = self.screen(box["rect"])
            colour = INFO[box["type"]][0]
            c.create_rectangle(x1, y1, x2, y2, outline=colour, width=3)
            c.create_text(x1 + 4, y2 - 4, text=box.get("label") or box["type"][2:],
                          anchor="sw", fill=colour)

        preview = None
        if self.drag:
            preview = self.dragged_rect()
        elif self.stamp.get() and self.last and self.hover:
            preview = self.stamped_box()["rect"]
        if preview:
            c.create_rectangle(*self.screen(preview), outline="#fff", width=2, dash=(4, 4))
        if self.hover:
            self.status.config(text=f"tile {self.hover[0]},{self.hover[1]}   "
                                    f"{len(self.boxes)} tags -> {self.save_path.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("image", nargs="?", help="map image (.jpg or .png) at 1x1 scale")
    parser.add_argument("--tile", type=int, default=48, help="tile size in pixels")
    args = parser.parse_args()
    root = tk.Tk()
    path = args.image or filedialog.askopenfilename(
        filetypes=[("Map image", "*.png *.jpg *.jpeg"), ("All files", "*.*")])
    if not path:
        sys.exit()
    Tagger(root, Path(path), args.tile)
    root.mainloop()


if __name__ == "__main__":
    main()