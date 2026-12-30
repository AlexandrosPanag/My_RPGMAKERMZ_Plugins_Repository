# Simple3D Plugin & Map Tagger

![RPG Maker MZ](https://img.shields.io/badge/RPG%20Maker-MZ-blue)
![Version](https://img.shields.io/badge/version-1.0.0-green)
![Status](https://img.shields.io/badge/status-highly%20experimental-red)
![License](https://img.shields.io/badge/license-CC%20BY--NC--SA%204.0-orange)

A lightweight 3D map view for RPG Maker MZ, with a companion tool for tagging your maps visually.

> ## ⚠️ Disclaimer: Highly Experimental
> Simple3D and Map Tagger are **highly experimental**, which is why they are offered **free of charge for non-commercial use, provided attribution is given**. Expect visual glitches, maps that need manual tuning and changes that may break existing tags. They are provided **as is, without warranty of any kind**. **Back up your project before using them** and test thoroughly before releasing a game.

## 📋 Description

**Simple3D** (`Simple3D.js`) renders your existing 2D maps in 3D using three.js. Add `<3D>` to a map's note box, then use region IDs and note tags to raise terrain, stand up trees, and build walls and buildings from your tileset art.

**Map Tagger** (`map_tagger.py`) is a desktop helper. Drag boxes on an image of your map and it writes the note tags for you.

## ✨ Features

- 3D view enabled per map, so other maps stay 2D
- Raised terrain using region IDs
- Upright trees, pillars and fences
- Box-shaped buildings, background and angled walls, capped pillars
- Sunken water with walkway edges, and animated water tiles
- Optional automatic wall and waterfall detection
- Click or touch movement in the 3D view
- Adjustable camera angle, distance and render scale

## 🎮 Compatibility

- **RPG Maker Version:** MZ
- **Required library:** Simple3D needs three.js r149 (`three.min.js`) to function. It is not included
- **Requirements:** WebGL support. Map Tagger needs Python 3 with Tkinter and Pillow
- **Scope:** Map scenes only
- **Not supported:** Looping maps, shadows, runtime tile changes
- **Possible conflicts:** Plugins that change map rendering, the tilemap, character sprites or map touch input

## 📦 Installation

1. Get `three.min.js` (r149) separately and place it in your project's `js/libs/` folder (the file name must match exactly)
2. Place `Simple3D.js` in `js/plugins/`
3. Open RPG Maker MZ and go to **Plugin Manager** (F10)
4. Add `Simple3D`, set it to **ON** and keep it at the **bottom** of the list
5. Click **OK**
6. Add `<3D>` to the note box of each map you want in 3D

## 🔧 Usage

### Region IDs

| Region | Effect |
|--------|--------|
| 1–7 | Raises the tile by that many tiles |
| 8 | Bottom tile of an upright object |
| 9 | Tiles above the bottom of an upright object |

Regions do not change passability. Set that in the tileset as usual.

### Note Tags

Coordinates are in tiles, written from top-left to bottom-right.

| Tag | Example | Effect |
|-----|---------|--------|
| `<3D>` | `<3D>` | Turns on the 3D view |
| `<3DUp>` | `<3DUp: 5,4 to 6,6>` | Stands tiles upright |
| `<3DBuilding>` | `<3DBuilding: 4,31 to 8,36 roof 2 depth 2>` | Box-shaped building |
| `<3DWall>` | `<3DWall: 4,5 to 6,7 height 4>` | Background wall |
| `<3DAuto>` | `<3DAuto>` | Stands up wall faces and waterfalls automatically |
| `<3DFlat>` | `<3DFlat: 0,0 to 10,10>` | Keeps an area flat (removes walls there) |
| `<3DGap>` | `<3DGap: 14,24>` | Opening in a wall |
| `<3DEdgeL>` | `<3DEdgeL: 5,3 to 5,5>` | Angled `/` wall, one column |
| `<3DEdgeR>` | `<3DEdgeR: 11,3 to 11,5>` | Angled `\` wall, one column |
| `<3DSideL>` | `<3DSideL: 7,5 to 7,7>` | Side wall on the left edge of a column |
| `<3DSideR>` | `<3DSideR: 9,5 to 9,7>` | Side wall on the right edge of a column |
| `<3DBlock>` | `<3DBlock: 5,9 to 5,10>` | Capped pillar, from cap tile to brick face |
| `<3DSunk>` | `<3DSunk: 12,16 to 14,16>` | Half wall, half water tiles |
| `<3DDepth>` | `<3DDepth: 1.5>` | Lowers water by this many tiles |
| `<3DDrop>` | `<3DDrop: 13,33 to 17,34>` | Painted brick face below a walkway (needs `<3DDepth>`) |

**Building options**
- `roof N`, `peak N` or `tip N`: top N rows get no side walls
- `depth N`: how far back the building reaches (default 1)

**Wall options**
- `height N`: makes the wall taller than painted
- `at N`: stands the wall at row N, for example to line it up with another wall

**Events:** put `<3DWall>` in an event's note box, and place the event on or just below a wall, to draw it flat on that wall (waterfalls, splashes).

### Example Map Note

```
<3D>
<3DAuto>
<3DBuilding: 4,31 to 8,36 roof 2>
<3DUp: 5,4 to 6,6>
<3DDepth: 1.5>
```

## 🗺️ Map Tagger

### Setup

```bash
pip install pillow
python map_tagger.py Map004.jpg
```

Run it without a file name to pick the image from a dialog. The image must be a `.png` or `.jpg` of the map at **1:1 scale**. For tile sizes other than 48 px, add `--tile`, for example `--tile 32`.

### Workflow

1. Open your map image
2. If the map already has 3D tags, copy its note and click **Paste note**
3. Choose a tag type, set any options and drag a box on the map
4. Click **Copy tags** (or press Ctrl+C)
5. Paste the result into the map's note box in RPG Maker MZ, then playtest

> **Note:** **Copy tags** gives you a complete note. If your map note contains other text, keep a copy of it before replacing anything. **Paste note** carries other lines over only when the pasted note has at least one tag with coordinates.

### Controls

| Input | Action |
|-------|--------|
| Left drag | Add a box |
| Right click | Delete a box |
| Wheel / Shift + wheel | Scroll vertically / sideways |
| Ctrl + wheel | Zoom |
| Middle drag | Pan |
| 1–9 | Select a tag type (see below) |
| S | Stamp on/off (repeats the last box) |
| Ctrl + Z | Undo |
| Ctrl + C | Copy all tags |

Number keys: **1** Building, **2** Wall, **3** Up, **4** Flat, **5** Block, **6** Gap, **7** SideL, **8** SideR, **9** EdgeL. Pick EdgeR, Sunk, Drop and Note from the dropdown.

On some macOS setups, the right and middle mouse buttons are swapped.

### Good to Know

- **Pointed roofs:** drag one box from the tip to the base and set **pointy tip** to the number of rows the point takes up. Set **depth** too if the tower should be deeper than one tile.
- **3DNote** labels an area for your own reference. The game ignores it.
- `<3DDepth>` and `<3DAuto>` have no box tool. Type them into the map note yourself.
- **Map data** loads the map's `.json` from the game's `data` folder, so reports include real tile numbers. A `.json` with the same name as the image, placed next to it, loads automatically.

### Files It Creates

| File | Contents |
|------|----------|
| `Map004_tags.txt` | Your tags, saved automatically after each change |
| `Map004.png` | PNG copy of a `.jpg` input (replaces an older PNG of the same name) |
| `Map004_report.txt` / `.png` | Created by **Export report**. Attach both when asking for help |

## 📝 Parameters

| Parameter | Default | Description |
|-----------|---------|-------------|
| Camera angle (`pitch`) | 40 | Degrees, 20 to 85 |
| Camera distance (`distance`) | 18 | In tiles |
| Render scale (`scale`) | 100 | 25 to 100%. Lower is faster |
| Leader gem size (`gemScale`) | 200 | %. Used with a `PartyLeaderIndicator` plugin |
| Party shadow size (`shadowScale`) | 180 | %. Used when party shadows are present |
| Pillar cube height (`cubeHeight`) | 70 | Height of `<3DBlock>` pillars. 100 = one tile |

## ⚙️ How It Works

The plugin bakes the map's tile layers into a texture and builds a three.js scene from it, shown beneath the game's characters. It extends `Spriteset_Map.prototype.update`, `Spriteset_Map.prototype.destroy` and `Scene_Map.prototype.onMapTouch`. Maps without `<3D>` are not affected.

Very large maps are scaled down to fit a 4096 px texture, so they may look less sharp.

## 📜 Changelog

### Version 1.0.0 - Initial Experimental Release
- Simple3D 3D map view
- Map Tagger companion tool

## 👤 Author

**Alexandros Panagiotakopoulos**
- Website: [alexandrospanag.github.io](https://alexandrospanag.github.io)

## 🐛 Bug Reports & Feature Requests

Please open an issue on the GitHub repository. For map problems, attach both files from **Export report**.

## 📄 License & Credits

Simple3D and Map Tagger are **free of charge** under the **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License**.

You are free to:
- ✅ **Share**: copy and redistribute in any medium or format
- ✅ **Adapt**: remix, transform and build upon the material

Under the following terms:
- 📝 **Attribution**: you must give appropriate credit, provide a link to the license and indicate if changes were made.
- 🚫 **NonCommercial**: you may not use the material for commercial purposes.
- 🔁 **ShareAlike**: if you remix, transform or build upon the material, you must distribute your contributions under the same license.

**Suggested credit:**
> Simple3D & Map Tagger by Alexandros Panagiotakopoulos (alexandrospanag.github.io), licensed under CC BY-NC-SA 4.0

[View Full License](https://creativecommons.org/licenses/by-nc-sa/4.0/)

---

Made with ❤️ for the RPG Maker MZ community
