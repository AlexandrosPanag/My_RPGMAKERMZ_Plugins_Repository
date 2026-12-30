//=============================================================================
// Simple3D.js
// By Alexandros Panagiotakopoulos
// https://alexandrospanag.github.io
// Version 1.0
// LICENSE: CC BY NC SA 4.0
//=============================================================================


/*:
 * @target MZ
 * @plugindesc Lightweight 3D map view. Add <3D> to a map's note box.
 *
 * @help
 * Place Simple3D at the BOTTOM of the plugin list.
 *
 * 1. Put three.min.js in js/libs/ and Simple3D.js in js/plugins/.
 * 2. Enable Simple3D in the Plugin Manager.
 * 3. Add <3D> to the note box of a map.
 * 4. Paint region IDs 1-7 to raise tiles by that many tiles.
 *    Passability is unchanged; set it in the tileset as usual.
 * 5. To stand tiles upright (trees, pillars, fences):
 *    Region 8 = bottom tile of an object, region 9 = tiles above it.
 *    Or use coordinate ranges in the map note (top-left to bottom-right):
 *      <3DUp: 0,2 to 31,2>    a row of 1-tile pillars
 *      <3DUp: 5,4 to 6,6>     a tree 2 wide and 3 tall
 *      <3DUp: 10,8>           one tile
 *    Box-shaped buildings (front, two sides, lid, clean ground below):
 *      <3DBuilding: 4,31 to 8,36>
 *      <3DBuilding: 4,31 to 8,36 roof 2>    top 2 rows get no side walls
 *                                           (peak and tip mean the same)
 *      <3DBuilding: 4,31 to 8,36 depth 2>   how far back it reaches
 * 6. Background walls, which may sit behind upright objects:
 *      <3DWall: 0,0 to 29,2>
 *      <3DWall: 4,5 to 6,7 height 4>   (taller than painted)
 *      <3DWall: 4,5 to 6,7 height 2 at 4>   (level with a wall ending on row 4)
 * 7. Angled walls, one column each, from top tile to bottom tile:
 *      <3DEdgeL: 5,3 to 5,5>      a "/" wall
 *      <3DEdgeR: 11,3 to 11,5>    a "\" wall
 *    An EVENT with <3DWall> in its own note box, on or just below a wall,
 *    is drawn flat on that wall (waterfalls, splashes).
 *    <3DAuto> stands up wall faces and waterfalls automatically. Faces
 *    below walkable ground (ledges) stay flat. To force an area flat:
 *      <3DFlat: 0,0 to 10,10>
 * 9. Capped pillars: from the top cap tile down to the brick face tile
 *      <3DBlock: 5,9 to 5,10>
 *    Openings in a wall:  <3DGap: 14,24>
 *    Side walls of a passage (left or right edge of a tile column):
 *      <3DSideL: 7,5 to 7,7>   <3DSideR: 9,5 to 9,7>
 *    Sunken water with real walkway edges (depth in tiles):
 *      <3DDepth: 1.5>
 *      <3DDrop: 13,33 to 17,34>   painted brick face below a walkway
 * 8. Half wall, half water tiles (water sits half a tile lower):
 *      <3DSunk: 12,16 to 14,16>
 *
 * Not supported: looping maps, shadows, runtime tile changes.
 *
 * @param pitch
 * @text Camera angle (degrees)
 * @type number
 * @min 20
 * @max 85
 * @default 40
 *
 * @param distance
 * @text Camera distance (tiles)
 * @type number
 * @default 18
 *
 * @param scale
 * @text Render scale (%)
 * @desc Lower = faster.
 * @type number
 * @min 25
 * @max 100
 * @default 100
 *
 * @param gemScale
 * @text Leader gem size (%)
 * @type number
 * @default 200
 *
 * @param shadowScale
 * @text Party shadow size (%)
 * @type number
 * @default 180
 *
 * @param cubeHeight
 * @text Pillar cube height (%)
 * @desc Height of <3DBlock> pillars. 100 = one tile.
 * @type number
 * @default 70
 */
(() => {
    const P = PluginManager.parameters("Simple3D");
    const PITCH = Number(P.pitch || 40) * Math.PI / 180;
    const DIST = Number(P.distance || 18);
    const SCALE = Number(P.scale || 100) / 100;
    const GEM = Number(P.gemScale || 200) / 100;
    const SHADOW = Number(P.shadowScale || 180) / 100;
    const BLOCK = Number(P.cubeHeight || 70) / 100;
    let renderer = null, output = null, loading = false;

    const active = () => !!($dataMap && $dataMap.meta["3D"]) && !!window.THREE;
    const heightAt = (x, y) => {
        const r = $gameMap.regionId(x, y);
        return r >= 1 && r <= 7 ? r : 0;
    };

    function loadThree() {
        if (window.THREE || loading) return;
        loading = true;
        const s = document.createElement("script");
        s.src = "js/libs/three.min.js";
        s.async = false;
        s.onerror = () => console.error("Simple3D: js/libs/three.min.js not found");
        document.body.appendChild(s);
    }
    loadThree();

    function makeTexture(image) {
        const t = new THREE.Texture(image);
        t.magFilter = t.minFilter = THREE.NearestFilter;
        t.generateMipmaps = false;
        t.needsUpdate = true;
        return t;
    }

    // Upright tiles: "x,y" -> { base: ground row, level: height above ground }
    function uprightTiles() {
        const marks = new Map();
        for (let y = 0; y < $gameMap.height(); y++) {
            for (let x = 0; x < $gameMap.width(); x++) {
                const r = $gameMap.regionId(x, y);
                if (r === 8 || r === 9) marks.set(x + "," + y, r);
            }
        }
        for (const tag of $dataMap.note.matchAll(/<3DUp:([^>]*)>/gi)) {
            const n = (tag[1].match(/\d+/g) || []).map(Number);
            if (n.length < 2) continue;
            const [x1, y1, x2 = x1, y2 = y1] = n;
            for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
                for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
                    if ($gameMap.isValid(x, y)) {
                        marks.set(x + "," + y, y === Math.max(y1, y2) ? 8 : 9);
                    }
                }
            }
        }
        for (const key of buildingCells().keys()) marks.delete(key);
        const result = new Map();
        for (const [key, mark] of marks) {
            const [x, y] = key.split(",").map(Number);
            let base = y;
            if (mark === 9) {
                while (marks.get(x + "," + base) === 9) base++;
                if (!marks.has(x + "," + base)) base--;
            }
            result.set(key, { x, y, base, level: base - y });
        }
        return result;
    }

    function buildings() {
        const list = [];
        for (const tag of $dataMap.note.matchAll(/<3DBuilding:([^>]*)>/gi)) {
            const opt = name => Number((new RegExp(name + "\\s+(\\d+)", "i").exec(tag[1]) || [])[1] || 0);
            const n = (tag[1].split(/roof|peak|tip|depth/i)[0].match(/\d+/g) || []).map(Number);
            if (n.length < 4) continue;
            const x1 = Math.max(0, Math.min(n[0], n[2])), y1 = Math.max(0, Math.min(n[1], n[3]));
            const x2 = Math.min($gameMap.width() - 1, Math.max(n[0], n[2]));
            const y2 = Math.min($gameMap.height() - 1, Math.max(n[1], n[3]));
            const rows = y2 - y1 + 1;
            const roof = Math.min(opt("roof"), rows - 1);
            const peak = roof ? 0 : Math.min(opt("peak"), rows - 1);
            const tip = Math.min(opt("tip"), rows - 1);
            // A pointed roof sits on a tower about as deep as it is wide
            const depth = opt("depth") || 1;
            const cap = Math.min(rows - 1, roof + peak + tip); // rows without sides
            list.push({ x1, y1, x2, y2, cap, depth });
        }
        return list;
    }

    // "x,y" of each building cell -> the plain ground tile to show under it
    function buildingCells() {
        const cells = new Map();
        for (const b of buildings()) {
            // Most common ground around the building: A2 first, then any
            // other floor tile that is not water
            const count = new Map(), other = new Map();
            for (let y = b.y1 - 2; y <= b.y2 + 2; y++) {
                for (let x = b.x1 - 2; x <= b.x2 + 2; x++) {
                    const inside = x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2;
                    const id = !inside && $gameMap.isValid(x, y) ? $gameMap.tileId(x, y, 0) : 0;
                    if (!id || Tilemap.isTileA1(id)) continue;
                    if (Tilemap.isTileA2(id)) {
                        const full = Tilemap.makeAutotileId(Tilemap.getAutotileKind(id), 0);
                        count.set(full, (count.get(full) || 0) + 1);
                    } else {
                        other.set(id, (other.get(id) || 0) + 1);
                    }
                }
            }
            const ground = [...(count.size ? count : other)].sort((p, q) => q[1] - p[1])[0];
            const floor = { id: ground ? ground[0] : 0, others: new Set(other.keys()) };
            for (let y = b.y1; y <= b.y2; y++) {
                for (let x = b.x1; x <= b.x2; x++) cells.set(x + "," + y, floor);
            }
        }
        return cells;
    }

    // Box buildings, textured with the art that was lifted off the ground
    function buildingMesh(image) {
        const w = $gameMap.width(), h = $gameMap.height();
        const pos = [], uv = [], col = [], index = [];
        // Corners: top left, top right, bottom left, bottom right.
        // (u1, u2) and (row) pick the piece of art, in tiles
        const face = (corners, u1, u2, row, shade) => {
            const n = pos.length / 3;
            const v0 = 1 - (row + 1) / h, v1 = 1 - row / h;
            corners.forEach(c => pos.push(...c));
            uv.push(u1 / w, v1, u2 / w, v1, u1 / w, v0, u2 / w, v0);
            for (let i = 0; i < 4; i++) col.push(shade, shade, shade);
            index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
        };
        for (const b of buildings()) {
            const { x1, y1, x2, y2, cap, depth } = b;
            const front = y2 + 1, back = front - depth;
            const rows = y2 - y1 + 1, wall = rows - cap;
            for (let x = x1; x <= x2; x++) {
                // The whole painted building stands up once, as drawn
                for (let i = 0; i < rows; i++) {
                    face([[x, i + 1, front], [x + 1, i + 1, front],
                    [x, i, front], [x + 1, i, front]], x, x + 1, y2 - i, 1);
                }
                // A flat lid, only where nothing is painted above the walls
                if (!cap) {
                    face([[x, wall, back], [x + 1, wall, back],
                    [x, wall, front], [x + 1, wall, front]], x + 0.3, x + 0.4, y1, 0.5);
                }
            }
            // Sides: a narrow strip of the edge art, so no windows repeat
            for (let i = 0; i < wall; i++) {
                const row = y2 - i;
                face([[x1, i + 1, back], [x1, i + 1, front], [x1, i, back], [x1, i, front]],
                    x1 + 0.25, x1 + 0.35, row, 0.65);
                face([[x2 + 1, i + 1, front], [x2 + 1, i + 1, back], [x2 + 1, i, front], [x2 + 1, i, back]],
                    x2 + 0.65, x2 + 0.75, row, 0.65);
            }
        }
        if (!index.length) return null;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(index);
        return new THREE.Mesh(g, new THREE.MeshBasicMaterial({
            map: makeTexture(image), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide
        }));
    }

    // Wall cells: "x,y" -> bottom row of that wall
    function wallTiles() {
        const walls = new Map();
        walls.at = new Map(); // optional "at N": stand at row N
        walls.tall = new Map(); // optional "height N": key -> [N, painted rows]
        if ($dataMap.meta["3DAuto"]) autoWalls(walls);
        for (const tag of $dataMap.note.matchAll(/<3DWall:([^>]*)>/gi)) {
            const height = /height\s*=?\s*(\d+)/i.exec(tag[1]);
            const at = /\bat\s+(\d+)/i.exec(tag[1]);
            const n = (tag[1].replace(/(height|\bat\b).*/i, "").match(/\d+/g) || []).map(Number);
            if (n.length < 2) continue;
            const [x1, y1, x2 = x1, y2 = y1] = n;
            for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
                for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
                    if (!$gameMap.isValid(x, y)) continue;
                    walls.set(x + "," + y, Math.max(y1, y2));
                    if (at) walls.at.set(x + "," + y, Number(at[1]));
                    if (height) {
                        walls.tall.set(x + "," + y, [Number(height[1]), Math.abs(y2 - y1) + 1]);
                    }
                }
            }
        }
        for (const tag of $dataMap.note.matchAll(/<3DFlat:([^>]*)>/gi)) {
            const height = /height\s*=?\s*(\d+)/i.exec(tag[1]);
            const n = (tag[1].replace(/height.*/i, "").match(/\d+/g) || []).map(Number);
            if (n.length < 2) continue;
            const [x1, y1, x2 = x1, y2 = y1] = n;
            for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
                for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) walls.delete(x + "," + y);
            }
        }
        for (const tag of $dataMap.note.matchAll(/<3DGap:([^>]*)>/gi)) {
            const [x, y] = (tag[1].match(/\d+/g) || []).map(Number);
            walls.delete(x + "," + y);
        }
        for (const key of buildingCells().keys()) walls.delete(key);
        return walls;
    }

    // Each vertical run of wall-face or waterfall tiles becomes one wall
    function autoWalls(walls) {
        const isFace = (x, y) => [0, 1].some(z => {
            const id = $gameMap.tileId(x, y, z);
            return Tilemap.isWallSideTile(id) || Tilemap.isWaterfallTile(id);
        });
        const walkable = (x, y) => $gameMap.isValid(x, y) &&
            [2, 4, 6, 8].some(d => $gameMap.isPassable(x, y, d));
        for (let x = 0; x < $gameMap.width(); x++) {
            for (let y = 0; y < $gameMap.height(); y++) {
                if (!isFace(x, y)) continue;
                const top = y;
                while (y + 1 < $gameMap.height() && isFace(x, y + 1)) y++;
                if (walkable(x, top - 1)) continue; // ledge: leave flat
                for (let i = top; i <= y; i++) walls.set(x + "," + i, y);
            }
        }
    }

    // Bake all tile layers into one canvas, reusing MZ's autotile logic
    function bakeMap(tilemap, upright) {
        const w = $gameMap.width(), h = $gameMap.height();
        const tw = $gameMap.tileWidth(), th = $gameMap.tileHeight();
        const k = Math.min(1, 4096 / (w * tw), 4096 / (h * th));
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(w * tw * k);
        canvas.height = Math.ceil(h * th * k);
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.scale(k, k);
        const layer = {
            addRect(set, sx, sy, dx, dy, rw, rh) {
                const b = tilemap._bitmaps[set];
                const src = b && (b._canvas || b._image);
                if (src) target.drawImage(src, sx, sy, rw, rh, dx, dy, rw, rh);
            }
        };
        const objects = document.createElement("canvas");
        objects.width = canvas.width;
        objects.height = canvas.height;
        const octx = objects.getContext("2d");
        octx.imageSmoothingEnabled = false;
        octx.scale(k, k);
        let target = ctx;
        const draw = (tileId, x, y) =>
            tilemap._addTile(layer, tileId, x * tw, y * th);
        const walls = wallTiles();
        // Which layers of an upright cell are the object (the rest is ground)
        const objectLayers = (x, y) => {
            const id = z => $gameMap.tileId(x, y, z);
            const isGround = z => Tilemap.isTileA1(id(z)) || Tilemap.isTileA2(id(z));
            const top = [2, 3].filter(z => id(z) > 0);
            // In a wall, the lower layers always stay with the wall
            if (walls.has(x + "," + y)) return top;
            // Flat ground on layer 1 (flowerbeds, grass edges) never stands up
            if (id(1) > 0 && !isGround(1)) top.unshift(1);
            if (top.length) return top;
            return id(0) > 0 && !isGround(0) && !Tilemap.isTileA5(id(0)) ? [0] : [];
        };
        const built = buildingCells();
        const drawCell = (x, y) => {
            const ground = built.get(x + "," + y);
            if (ground !== undefined) {
                const base = $gameMap.tileId(x, y, 0);
                // Ground: water, A2, or paving that also lies around the building
                const flat = Tilemap.isTileA2(base) || Tilemap.isTileA1(base) ||
                    (Tilemap.isTileA5(base) && ground.others.has(base));
                target = ctx;
                draw(flat || !ground.id ? base : ground.id, x, y);
                target = octx;
                for (let z = flat ? 1 : 0; z < 4; z++) draw($gameMap.tileId(x, y, z), x, y);
                target = ctx;
                return;
            }
            const up = upright.has(x + "," + y) ? objectLayers(x, y) : [];
            for (let z = 0; z < 4; z++) {
                target = up.includes(z) ? octx : ctx;
                if (z === 0 && up.includes(0)) {
                    // Borrow ground from the nearest ordinary tile
                    const dy = [1, -1, 2, -2, 3, -3].find(d =>
                        $gameMap.isValid(x, y + d) && !upright.has(x + "," + (y + d)));
                    if (dy) {
                        target = ctx;
                        draw($gameMap.tileId(x, y + dy, 0), x, y);
                        target = octx;
                    }
                }
                draw($gameMap.tileId(x, y, z), x, y);
            }
            target = ctx;
        };
        // Remember water cells so only those are redrawn when animating
        const water = [];
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                drawCell(x, y);
                if ([0, 1, 2, 3].some(z => Tilemap.isTileA1($gameMap.tileId(x, y, z)))) {
                    water.push([x, y]);
                }
            }
        }
        canvas.animate = () => {
            for (const [x, y] of water) {
                ctx.clearRect(x * tw, y * th, tw, th);
                octx.clearRect(x * tw, y * th, tw, th);
                drawCell(x, y);
            }
            return water.length > 0;
        };
        canvas.objects = objects;
        return canvas;
    }

    // One merged mesh = one draw call for the whole map
    function buildMesh(canvas, upright) {
        const w = $gameMap.width(), h = $gameMap.height();
        const pos = [], uv = [], col = [], index = [];
        const quad = (corners, x, y, shade) => {
            const n = pos.length / 3;
            const u0 = x / w, u1 = (x + 1) / w;
            const v0 = 1 - (y + 1) / h, v1 = 1 - y / h;
            corners.forEach(c => pos.push(...c));
            uv.push(u0, v1, u1, v1, u0, v0, u1, v0);
            for (let i = 0; i < 4; i++) col.push(shade, shade, shade);
            index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
        };
        const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
        const near = (x, y) => (inside(x, y) ? heightAt(x, y) : 0);
        const walls = wallTiles();
        // Angled walls: textured from the matching slanted area of the 2D map
        const edgeCells = new Set();
        const push = (points, shade) => {
            for (const [px, py, pz, mx, my] of points) {
                pos.push(px, py, pz);
                uv.push(mx / w, 1 - my / h);
                col.push(shade, shade, shade);
            }
        };
        for (const tag of $dataMap.note.matchAll(/<3DEdge([LR]):([^>]*)>/gi)) {
            const nums = (tag[2].match(/\d+/g) || []).map(Number);
            if (nums.length < 4) continue;
            const x = nums[0], a = x + 1;
            const y1 = Math.min(nums[1], nums[3]), y2 = Math.max(nums[1], nums[3]);
            const t = y2 - y1, b = y2 + 1;
            if (!t || !$gameMap.isValid(x, y1) || !$gameMap.isValid(x, y2)) continue;
            for (let y = y1; y <= y2; y++) edgeCells.add(x + "," + y);
            const left = tag[1].toUpperCase() === "L";
            const zl = left ? b : y2, zr = left ? y2 : b; // floor line ends
            let n = pos.length / 3;
            push([[x, t, zl, x, zl - t], [a, t, zr, a, zr - t],
            [x, 0, zl, x, zl], [a, 0, zr, a, zr]], 0.75);
            index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
            // Half tile of floor in front of the wall
            n = pos.length / 3;
            push((left ? [[x, b], [a, b], [a, y2]] : [[x, y2], [x, b], [a, b]])
                .map(([mx, my]) => [mx, 0, my, mx, my]), 1);
            index.push(n, n + 1, n + 2);
        }
        // Sunken water: top half of the tile is the drop, bottom half is water
        const sunk = new Set();
        const face = (points, shade) => {
            const n = pos.length / 3;
            push(points, shade);
            index.push(n, n + 2, n + 1, n + 2, n + 3, n + 1);
        };
        for (const tag of $dataMap.note.matchAll(/<3DSunk:([^>]*)>/gi)) {
            const n = (tag[1].match(/\d+/g) || []).map(Number);
            if (n.length < 2) continue;
            const [x1, y1, x2 = x1, y2 = y1] = n;
            for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
                for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) sunk.add(x + "," + y);
            }
        }
        for (const key of sunk) {
            const [x, y] = key.split(",").map(Number);
            const a = x + 1, b = y + 1, m = y + 0.5, d = -0.5;
            face([[x, d, y, x, m], [a, d, y, a, m], [x, d, b, x, b], [a, d, b, a, b]], 1);
            if (!sunk.has(x + "," + (y - 1))) {
                face([[x, 0, y, x, y], [a, 0, y, a, y], [x, d, y, x, m], [a, d, y, a, m]], 1);
            }
            if (!sunk.has((x - 1) + "," + y)) {
                face([[x, 0, b, x, y], [x, 0, y, a, y], [x, d, b, x, m], [x, d, y, a, m]], 0.6);
            }
            if (!sunk.has(a + "," + y)) {
                face([[a, 0, y, x, y], [a, 0, b, a, y], [a, d, y, x, m], [a, d, b, a, m]], 0.6);
            }
        }
        // Capped pillars: a one-tile-high box with the cap art on top
        const blocked = new Set();
        const tops = new Map(); // cap cells, for events standing on them
        for (const tag of $dataMap.note.matchAll(/<3DBlock:([^>]*)>/gi)) {
            const nums = (tag[1].match(/\d+/g) || []).map(Number);
            if (nums.length < 4) continue;
            const x = nums[0], a = x + 1;
            const y1 = Math.min(nums[1], nums[3]), y2 = Math.max(nums[1], nums[3]);
            const b = y2 + 1, zt = y2; // always one tile deep
            if (y1 >= y2) continue;
            for (let y = y1; y <= y2; y++) blocked.add(x + "," + y);
            for (let y = y1; y < y2; y++) tops.set(x + "," + y, y2 - y);
            face([[x, BLOCK, zt, x, y1], [a, BLOCK, zt, a, y1], [x, BLOCK, b, x, y2], [a, BLOCK, b, a, y2]], 1);
            face([[x, BLOCK, b, x, y2], [a, BLOCK, b, a, y2], [x, 0, b, x, b], [a, 0, b, a, b]], 0.85);
            for (let z = zt; z < b; z++) {
                face([[x, BLOCK, z, x, y2], [x, BLOCK, z + 1, a, y2], [x, 0, z, x, b], [x, 0, z + 1, a, b]], 0.55);
                face([[a, BLOCK, z + 1, x, y2], [a, BLOCK, z, a, y2], [a, 0, z + 1, x, b], [a, 0, z, a, b]], 0.55);
            }
            // Behind the pillar, repeat the neighbouring ground
            for (let y = y1; y < y2; y++) {
                face([[x, 0, y, x - 1, y], [a, 0, y, x, y],
                [x, 0, y + 1, x - 1, y + 1], [a, 0, y + 1, x, y + 1]], 1);
            }
        }
        const gaps = new Set();
        for (const tag of $dataMap.note.matchAll(/<3DGap:([^>]*)>/gi)) {
            gaps.add((tag[1].match(/\d+/g) || []).slice(0, 2).map(Number).join(","));
        }
        // Side walls, only where tagged. L = left edge of the column, R = right
        for (const tag of $dataMap.note.matchAll(/<3DSide([LR]):([^>]*)>/gi)) {
            const nums = (tag[2].match(/\d+/g) || []).map(Number);
            if (nums.length < 4) continue;
            const left = tag[1].toUpperCase() === "L";
            const x = nums[0], y1 = Math.min(nums[1], nums[3]), y2 = Math.max(nums[1], nums[3]);
            const wx = left ? x - 1 : x + 1, px = left ? x : x + 1;
            // Take height and bricks from the wall beside it
            const rows = y2 - y1 + 1;
            const tall = walls.tall.get(wx + "," + y2);
            const top = tall ? tall[0] : rows;
            for (let z = y1; z <= y2; z++) {
                const z0 = left ? z + 1 : z, z1 = left ? z : z + 1;
                for (let i = 0; i < top; i++) {
                    const row = y2 - (i % rows);
                    face([[px, i + 1, z0, wx, row], [px, i + 1, z1, wx + 1, row],
                    [px, i, z0, wx, row + 1], [px, i, z1, wx + 1, row + 1]], 0.6);
                }
            }
        }
        // Lowered water: walkways stay put, their edges drop down to the water
        const D = Number((/<3DDepth:\s*([\d.]+)>/i.exec($dataMap.note) || [])[1] || 0);
        const drops = new Map(); // "x,y" -> painted brick face rows [top, bottom]
        for (const tag of $dataMap.note.matchAll(/<3DDrop:([^>]*)>/gi)) {
            const n = (tag[1].match(/\d+/g) || []).map(Number);
            if (n.length < 4) continue;
            const top = Math.min(n[1], n[3]), bottom = Math.max(n[1], n[3]);
            for (let y = top; y <= bottom; y++) {
                for (let x = Math.min(n[0], n[2]); x <= Math.max(n[0], n[2]); x++) {
                    drops.set(x + "," + y, [top, bottom + 1]);
                }
            }
        }
        const isWater = (x, y) => Tilemap.isTileA1($gameMap.tileId(x, y, 0));
        const covered = (x, y) => $gameMap.tileId(x, y, 2) > 0 || $gameMap.tileId(x, y, 3) > 0;
        // Plain water: nothing painted on it, no wall or pillar there
        const pure = (x, y) => isWater(x, y) && !covered(x, y) &&
            !$gameMap.tileId(x, y, 1) && !walls.has(x + "," + y) &&
            !blocked.has(x + "," + y);
        let water = null;
        for (let y = 0; y < h && !water; y++) {
            for (let x = 0; x < w && !water; x++) {
                if (pure(x, y) && pure(x, y - 1) && pure(x, y + 1)) water = [x, y];
            }
        }
        const builtOn = buildingCells();
        const low = (x, y) => {
            if (!D || !inside(x, y) || blocked.has(x + "," + y)) return false;
            // Never sink the ground out from under a building on dry land
            if (builtOn.has(x + "," + y) && !isWater(x, y)) return false;
            const base = walls.get(x + "," + y);
            if (base !== undefined) {
                const at = walls.at.get(x + "," + y);
                return at !== undefined && y > at;
            }
            return drops.has(x + "," + y) || (isWater(x, y) && !covered(x, y));
        };
        // Flat tile at height t, showing the art of cell (mx, my)
        const tile = (x, y, t, mx, my) => face([[x, t, y, mx, my], [x + 1, t, y, mx + 1, my],
        [x, t, y + 1, mx, my + 1], [x + 1, t, y + 1, mx + 1, my + 1]], 1);
        // Vertical face from height 0 down to the water, along (ax,az)-(bx,bz)
        const bank = (ax, az, bx, bz, mx, m0, m1, shade) =>
            face([[ax, 0, az, mx, m0], [bx, 0, bz, mx + 1, m0],
            [ax, -D, az, mx, m1], [bx, -D, bz, mx + 1, m1]], shade);
        const brick = drops.size ? [...drops.keys()][0].split(",").map(Number) : null;
        for (let y = 0; y < h && D; y++) {
            for (let x = 0; x < w; x++) {
                // Water under bridges and other things that cross it
                if (water && isWater(x, y) && covered(x, y) && !walls.has(x + "," + y)) {
                    tile(x, y, -D, ...water);
                }
                if (low(x, y) || blocked.has(x + "," + y) || walls.has(x + "," + y) ||
                    isWater(x, y)) continue;
                const [bx, by] = brick || [x, y];
                if (low(x, y + 1)) {
                    const d = drops.get(x + "," + (y + 1));
                    bank(x, y + 1, x + 1, y + 1, d ? x : bx, d ? d[0] : by, d ? d[1] : by + 1, 0.85);
                }
                if (low(x - 1, y)) bank(x, y, x, y + 1, bx, by, by + 1, 0.6);
                if (low(x + 1, y)) bank(x + 1, y + 1, x + 1, y, bx, by, by + 1, 0.6);
            }
        }
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                // Walls and pillars standing in lowered water reach down to it
                const wallBase = walls.get(x + "," + y);
                if (D && wallBase === y) {
                    const z = (walls.at.get(x + "," + y) ?? y) + 1;
                    if (low(x, z)) bank(x, z, x + 1, z, x, y, y + 1, 1);
                }
                if (D && blocked.has(x + "," + y) && !blocked.has(x + "," + (y + 1))) {
                    bank(x, y + 1, x + 1, y + 1, x, y, y + 1, 0.85);
                    bank(x, y, x, y + 1, x, y, y + 1, 0.55);
                    bank(x + 1, y + 1, x + 1, y, x, y, y + 1, 0.55);
                }
                if (D && !walls.has(x + "," + y) && low(x, y)) {
                    const [mx, my] = drops.has(x + "," + y) && water ? water : [x, y];
                    tile(x, y, -D, mx, my);
                    continue;
                }
                if (blocked.has(x + "," + y)) continue;
                if (sunk.has(x + "," + y)) continue;
                if (edgeCells.has(x + "," + y)) {
                    // Original art underneath, so angled walls leave no holes
                    quad([[x, -0.01, y], [x + 1, -0.01, y], [x, -0.01, y + 1], [x + 1, -0.01, y + 1]], x, y, 0.8);
                    continue;
                }
                const base = walls.get(x + "," + y);
                if (base !== undefined) {
                    // Behind a <3DGap>, continue its floor so no hole shows
                    const at = walls.at.get(x + "," + y);
                    if (at !== undefined) {
                        // Water in front of the moved wall instead of flat bricks
                        // Row base + 1 is replaced only where it is plain water
                        const end = pure(x, base + 1) ? base + 1 : base;
                        // Water's edge art for the foot of the wall
                        let ex = 0;
                        while (ex < w && !pure(ex, base + 1)) ex++;
                        for (let z = at + 1; y === base && water && z <= end; z++) {
                            const foot = z === at + 1 && ex < w;
                            const sx = foot ? ex : water[0];
                            const row = foot ? base + 1 : water[1];
                            face([[x, D ? -D : 0.005, z, sx, row], [x + 1, D ? -D : 0.005, z, sx + 1, row],
                            [x, D ? -D : 0.005, z + 1, sx, row + 1], [x + 1, D ? -D : 0.005, z + 1, sx + 1, row + 1]], 1);
                        }
                    } else if (!gaps.has(x + "," + base)) {
                        // Original art flat underneath, so no black holes show
                        quad([[x, 0, y], [x + 1, 0, y], [x, 0, y + 1], [x + 1, 0, y + 1]], x, y, 0.8);
                    } else {
                        face([[x, 0, y, x, base], [x + 1, 0, y, x + 1, base],
                        [x, 0, y + 1, x, base + 1], [x + 1, 0, y + 1, x + 1, base + 1]], 1);
                    }
                    const l = base - y, zb = (at ?? base) + 1;
                    const tall = walls.tall.get(x + "," + y);
                    // A "height" wall is built from its bottom cell, repeating its rows
                    const levels = !tall ? [l] : l ? [] : [...Array(tall[0]).keys()];
                    for (const i of levels) {
                        quad([[x, i + 1, zb], [x + 1, i + 1, zb], [x, i, zb], [x + 1, i, zb]],
                            x, tall ? base - (i % tall[1]) : y, 1);
                    }
                    continue;
                }
                const t = heightAt(x, y), a = x + 1, b = y + 1;
                quad([[x, t, y], [a, t, y], [x, t, b], [a, t, b]], x, y, 1);
                for (let l = near(x, y + 1); l < t; l++) // south
                    quad([[x, l + 1, b], [a, l + 1, b], [x, l, b], [a, l, b]], x, y, 0.7);
                for (let l = near(x - 1, y); l < t; l++) // west
                    quad([[x, l + 1, y], [x, l + 1, b], [x, l, y], [x, l, b]], x, y, 0.55);
                for (let l = near(x + 1, y); l < t; l++) // east
                    quad([[a, l + 1, b], [a, l + 1, y], [a, l, b], [a, l, y]], x, y, 0.55);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(index);
        const m = new THREE.MeshBasicMaterial({
            map: makeTexture(canvas), vertexColors: true, transparent: true, alphaTest: 0.5
        });
        const mesh = new THREE.Mesh(g, m);
        mesh.userData.tops = tops;
        return mesh;
    }

    class View {
        constructor(spriteset) {
            this.spriteset = spriteset;
            if (!renderer) {
                renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
                renderer.setSize(Graphics.width * SCALE, Graphics.height * SCALE, false);
                // three.js r152+: keep the tile colors from being washed out
                if ("outputColorSpace" in renderer) {
                    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
                }
                output = PIXI.Texture.from(renderer.domElement);
            }
            // A closed scene may have destroyed the shared texture
            if (!output.baseTexture) {
                output = new PIXI.Texture(new PIXI.BaseTexture(renderer.domElement));
            }
            this.scene = new THREE.Scene();
            // Level camera with a shifted view: vertical lines stay vertical
            const half = Math.tan(22.5 * Math.PI / 180) / Math.cos(PITCH);
            this.camera = new THREE.PerspectiveCamera(Math.atan(half) * 360 / Math.PI,
                Graphics.width / Graphics.height, 0.1, 200);
            this.camera.setViewOffset(Graphics.width, Graphics.height, 0,
                Math.tan(PITCH) / half * Graphics.height / 2,
                Graphics.width, Graphics.height);
            this.walls = wallTiles();
            this.createSolid();
            const upright = uprightTiles();
            this.map = buildMesh(bakeMap(spriteset._tilemap, upright), upright);
            this.scene.add(this.map);
            this.built = buildingMesh(this.map.material.map.image.objects);
            if (this.built) this.map.add(this.built);
            this.createUpright(upright, this.map.material.map.image.objects);
            this.screen = new PIXI.Sprite(output);
            this.screen.width = Graphics.width;
            this.screen.height = Graphics.height;
            const base = spriteset._baseSprite;
            base.addChildAt(this.screen, base.getChildIndex(spriteset._tilemap));
        }

        // How tall the solid thing on each tile is
        createSolid() {
            const w = $gameMap.width(), h = $gameMap.height();
            const solid = this.solid = new Float32Array(w * h);
            const raise = (x, y, top) => {
                if ($gameMap.isValid(x, y)) solid[y * w + x] = Math.max(solid[y * w + x], top);
            };
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) raise(x, y, heightAt(x, y));
            }
            for (const [key, base] of this.walls) {
                const [x, y] = key.split(",").map(Number);
                if (!this.walls.has(x + "," + base)) continue; // opening at the foot
                const tall = this.walls.tall.get(key);
                raise(x, this.walls.at.get(key) ?? base, tall ? tall[0] : base - y + 1);
            }
            for (const b of buildings()) {
                const rows = b.y2 - b.y1 + 1;
                // Spires are narrow, so count only half of the rows above the walls
                for (let x = b.x1; x <= b.x2; x++) raise(x, b.y2, rows - b.cap / 2);
            }
            this.tallest = solid.reduce((a, v) => Math.max(a, v), 0);
        }

        // Walk from a point toward the camera: does anything stand in the way?
        blocked(x, y, z) {
            const eye = this.camera.position;
            const w = $gameMap.width(), h = $gameMap.height();
            const dx = (eye.x - x) / (eye.z - z), dy = (eye.y - y) / (eye.z - z);
            for (let d = 0.25; z + d < eye.z; d += 0.25) {
                const ray = y + dy * d;
                if (ray >= this.tallest) break;
                const tx = Math.floor(x + dx * d), tz = Math.floor(z + d);
                if (tx >= 0 && tz >= 0 && tx < w && tz < h && this.solid[tz * w + tx] > ray) {
                    return true;
                }
            }
            return false;
        }

        // Upright tiles are sprites in the tilemap, depth-sorted with characters
        createUpright(upright, canvas) {
            this.upright = [];
            this.objectBase = null;
            if (!upright.size) return;
            this.objectBase = new PIXI.BaseTexture(canvas, {
                scaleMode: PIXI.SCALE_MODES.NEAREST
            });
            const w = canvas.width / $gameMap.width();
            const h = canvas.height / $gameMap.height();
            for (const { x, y, base, level } of upright.values()) {
                const frame = new PIXI.Rectangle(Math.floor(x * w), Math.floor(y * h),
                    Math.floor(w), Math.floor(h));
                const sprite = new PIXI.Sprite(new PIXI.Texture(this.objectBase, frame));
                sprite.anchor.set(0, 1 + level);
                sprite.z = 3;
                sprite.spriteId = 0;
                this.spriteset._tilemap.addChild(sprite);
                this.upright.push({
                    sprite, x, z: base + 0.6, ground: heightAt(x, base),
                    level, onWall: this.walls.has(x + "," + y)
                });
            }
        }

        updateUpright() {
            const v = new THREE.Vector3();
            for (const o of this.upright) {
                v.set(o.x, o.ground, o.z).project(this.camera);
                const left = (v.x + 1) / 2 * Graphics.width;
                const bottom = (1 - v.y) / 2 * Graphics.height;
                v.set(o.x + 1, o.ground + 1, o.z).project(this.camera);
                const width = (v.x + 1) / 2 * Graphics.width - left;
                const height = bottom - (1 - v.y) / 2 * Graphics.height;
                const s = o.sprite;
                s.position.set(left, bottom);
                s.width = width + 0.5;
                s.height = height;
                s.renderable = left < Graphics.width && left + width > 0 &&
                    bottom - height * 8 < Graphics.height && bottom > -height;
                // Sprites draw over the 3D picture, so hide the covered ones
                if (s.renderable && !o.onWall &&
                    this.blocked(o.x + 0.5, o.ground + o.level + 0.5, o.z)) {
                    s.renderable = false;
                }
            }
        }

        update() {
            const s = this.spriteset, tm = s._tilemap;
            tm._lowerLayer.visible = tm._upperLayer.visible = false;
            if (s._shadowSprite) s._shadowSprite.renderable = false;
            const tx = $gamePlayer._realX + 0.5, tz = $gamePlayer._realY + 0.5;
            this.camera.position.set(tx, Math.sin(PITCH) * DIST, tz + Math.cos(PITCH) * DIST);
            this.camera.updateMatrixWorld();
            if (this.waterFrame !== tm.animationFrame) {
                this.waterFrame = tm.animationFrame;
                const map = this.map.material.map;
                if (map.image.animate()) {
                    map.needsUpdate = true;
                    if (this.built) this.built.material.map.needsUpdate = true;
                    if (this.objectBase) this.objectBase.update();
                }
            }
            this.updateUpright();
            this.updateOverlays();
            renderer.render(this.scene, this.camera);
            output.baseTexture.update();
        }

        // Convert a flat 2D map position (pixels) to its place in the 3D view
        project(fx, fy, lift = 0, ground = null) {
            const x = $gameMap.displayX() + fx / $gameMap.tileWidth();
            const z = $gameMap.displayY() + fy / $gameMap.tileHeight();
            const h = ground ?? heightAt(Math.floor(x), Math.floor(z));
            const toScreen = wx => {
                const v = new THREE.Vector3(wx, h + lift, z).project(this.camera);
                return [(v.x + 1) / 2 * Graphics.width, (1 - v.y) / 2 * Graphics.height, v.z];
            };
            const p = toScreen(x), q = toScreen(x + 1);
            return {
                x: p[0], y: p[1], k: (q[0] - p[0]) / $gameMap.tileWidth(),
                wx: x, wz: z, h, front: p[2] < 1
            };
        }

        // Apply perspective scale on top of the scale set by the owner
        rescale(node, kx, ky = kx) {
            if (node.scale.x !== node._outX || node.scale.y !== node._outY) {
                node._baseX = node.scale.x;
                node._baseY = node.scale.y;
            }
            node.scale.set(node._baseX * kx, node._baseY * ky);
            node._outX = node.scale.x;
            node._outY = node.scale.y;
        }

        place(node, lift, ground) {
            const p = this.project(node.x, node.y, lift, ground);
            node.x = p.x;
            node.y = p.y;
            this.rescale(node, p.k);
            return p;
        }

        updateOverlays() {
            const s = this.spriteset;
            // Balloons first: they need the characters' flat positions
            for (const b of s._balloonSprites || []) {
                const t = b._target;
                if (!t) continue;
                const e = t._character ? this.elevation(t._character) :
                    { dy: 0, lift: 0, ground: null };
                const p = this.project(t.x, t.y + e.dy, e.lift, e.ground);
                b.x = p.x + (b.x - t.x) * p.k;
                b.y = p.y + (b.y - t.y) * p.k;
                this.rescale(b, p.k);
            }
            // Leader gem: set from scratch each frame so nothing can accumulate
            const gem = s._leaderGem;
            const lead = s._characterSprites.find(sp => sp._character === $gamePlayer);
            if (gem && lead) {
                const g = PluginManager.parameters("PartyLeaderIndicator");
                const float = Math.sin(gem._animationCount * Number(g.floatSpeed || 0.08)) *
                    Number(g.floatDistance || 2);
                const jump = $gamePlayer.jumpHeight();
                const p = this.project(lead.x, lead.y + jump, jump / $gameMap.tileHeight(),
                    heightAt(Math.round($gamePlayer._realX), Math.round($gamePlayer._realY)));
                gem.x = p.x;
                gem.y = p.y + Number(g.offsetY || -10) * p.k + float;
                gem.scale.set(GEM, GEM);
            }
            for (const sp of s._characterSprites) this.updateActor(sp);
            for (const n of s._partyShadows || []) {
                const c = n._character;
                const p = this.project(n.x, n.y, 0,
                    heightAt(Math.round(c._realX), Math.round(c._realY)));
                n.x = p.x;
                n.y = p.y;
                this.rescale(n, p.k * SHADOW, p.k * SHADOW * Math.min(1, Math.tan(PITCH)));
            }
            if (s._summoningCircle) this.place(s._summoningCircle);
            if (s._dashSmokeContainer) {
                for (const n of s._dashSmokeContainer.children) this.place(n);
            }
            const d = s._destinationSprite;
            if (d) {
                const p = this.project(d.x, d.y);
                d.x = p.x;
                d.y = p.y;
                this.rescale(d, p.k, p.k * Math.min(1, Math.tan(PITCH)));
            }
        }

        // How far a character is raised: dy in flat map pixels, lift in tiles
        elevation(c) {
            const th = $gameMap.tileHeight();
            const ground = heightAt(Math.round(c._realX), Math.round(c._realY));
            let dy = c.jumpHeight();
            let lift = dy / th;
            // Events on a wall (ladders, pipes, doors) go on its face.
            // <3DWall> events may also hang one tile below it (splashes).
            if (c instanceof Game_Event) {
                let base = this.walls.get(c.x + "," + c.y);
                if (base === undefined && c.event().meta["3DWall"]) {
                    base = this.walls.get(c.x + "," + (c.y - 1));
                }
                if (base !== undefined) {
                    const rise = base - c._realY + c.shiftY() / th;
                    dy += rise * th;
                    lift += rise;
                }
                const top = this.map.userData.tops.get(c.x + "," + c.y);
                if (top !== undefined) {
                    dy += top * th;
                    lift += BLOCK;
                }
            }
            return { dy, lift, ground };
        }

        updateActor(sp) {
            const { dy, lift, ground } = this.elevation(sp._character);
            sp.y += dy;
            const p = this.place(sp, lift, ground);

            // Hide characters whose feet and head are both out of sight
            const feet = ground + lift;
            const onScreen = p.x > -96 && p.x < Graphics.width + 96 &&
                p.y > -96 && p.y < Graphics.height + 192;
            const hidden = onScreen && this.blocked(p.wx, feet + 0.25, p.wz) &&
                this.blocked(p.wx, feet + 0.9, p.wz);
            sp.renderable = !hidden;
        }

        tileAt(px, py) {
            const ray = new THREE.Raycaster();
            const p = new THREE.Vector2(px / Graphics.width * 2 - 1, 1 - py / Graphics.height * 2);
            ray.setFromCamera(p, this.camera);
            const hit = ray.intersectObject(this.map)[0];
            return hit ? [Math.floor(hit.point.x), Math.floor(hit.point.z)] : null;
        }

        destroy() {
            // Detach first so the scene cannot destroy the shared texture
            if (this.screen.parent) this.screen.parent.removeChild(this.screen);
            this.screen.destroy();
            for (const o of this.upright) {
                if (o.sprite.parent) o.sprite.parent.removeChild(o.sprite);
                o.sprite.destroy();
                o.sprite = null;
            }
            if (this.objectBase) this.objectBase.destroy();
            this.map.geometry.dispose();
            this.map.material.map.dispose();
            this.map.material.dispose();
            if (this.built) {
                this.built.geometry.dispose();
                this.built.material.map.dispose();
                this.built.material.dispose();
            }
        }
    }

    const _update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function () {
        _update.call(this);
        if (!active()) return;
        const tm = this._tilemap;
        if (!this._view3d && tm._bitmaps.length && tm._bitmaps.every(b => b.isReady())) {
            this._view3d = new View(this);
        }
        if (this._view3d) this._view3d.update();
    };

    const _destroy = Spriteset_Map.prototype.destroy;
    Spriteset_Map.prototype.destroy = function (options) {
        if (this._view3d) this._view3d.destroy();
        _destroy.call(this, options);
    };

    const _onMapTouch = Scene_Map.prototype.onMapTouch;
    Scene_Map.prototype.onMapTouch = function () {
        const view = this._spriteset._view3d;
        if (!view) return _onMapTouch.call(this);
        const t = view.tileAt(TouchInput.x, TouchInput.y);
        if (t) $gameTemp.setDestination(t[0], t[1]);
    };
})();