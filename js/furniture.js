const WOOD = "#a0764a";
const DARK_WOOD = "#6b4a2b";
const WHITE = "#f8fafc";
const FABRIC = "#64748b";
const STEEL = "#9ca3af";
const GOLD = "#d4a017";

const GREEN = "#3f8f4a";
const POT = "#9a5b3c";
const RUG = "#b9845f";
const BLACK = "#111827";

const part = (u0, u1, v0, v1, h0, h1, color) => ({ u0, u1, v0, v1, h0, h1, color });
const shift = (parts, du, dv = 0) => parts.map(p => ({ ...p, u0: p.u0 + du, u1: p.u1 + du, v0: p.v0 + dv, v1: p.v1 + dv }));

function bed(w) {
    return {
        name: "bed", w, d: 6.5, parts: [
            part(0, w, 0, 0.3, 0, 3.2, DARK_WOOD),
            part(0, w, 0.3, 6.5, 0, 1.3, WOOD),
            part(0.15, w - 0.15, 0.35, 6.4, 1.3, 1.9, WHITE),
            part(0.3, w - 0.3, 0.5, 1.6, 1.9, 2.2, "#e2e8f0"),
            part(0.15, w - 0.15, 3.2, 6.4, 1.9, 2.05, "#93c5fd")
        ]
    };
}

const sideTable = (u = 0) => [part(u, u + 1.4, 0.1, 1.5, 0, 2, DARK_WOOD), part(u + 0.4, u + 1, 0.4, 1, 2, 2.9, "#fde68a")];

function bedSet(w) {
    return { ...bed(w), name: "bed", w: w + 3.2, parts: [...sideTable(0), ...shift(bed(w).parts, 1.6), ...sideTable(w + 1.8)] };
}

function wardrobe(w) {
    return { name: "wardrobe", w, d: 2, tall: true, parts: [part(0, w, 0, 2, 0, 7, WOOD), part(w / 2 - 0.05, w / 2 + 0.05, 1.95, 2.02, 0.5, 6.5, DARK_WOOD)] };
}

const dresser = { name: "dresser", w: 3.5, d: 1.5, parts: [part(0, 3.5, 0, 1.5, 0, 2.6, WOOD), part(0.6, 2.9, 0, 0.1, 2.6, 5.2, "#cbd5e1"), part(1.3, 2.2, 2, 2.9, 0, 1.4, FABRIC)] };

function sofa(w) {
    return {
        name: "sofa", w, d: 2.8, parts: [
            part(0, w, 0, 0.8, 0, 2.8, FABRIC),
            part(0, w, 0.8, 2.8, 0, 1.4, FABRIC),
            part(0, 0.5, 0.8, 2.8, 1.4, 2.1, FABRIC),
            part(w - 0.5, w, 0.8, 2.8, 1.4, 2.1, FABRIC),
            part(0.6, 1.6, 0.85, 1.3, 1.4, 2.3, "#f59e0b"),
            part(w - 1.6, w - 0.6, 0.85, 1.3, 1.4, 2.3, "#f59e0b")
        ]
    };
}

const sofaSet = { ...sofa(7), d: 5.6, parts: [...sofa(7).parts, part(1.75, 5.25, 4, 5.6, 0, 1.4, WOOD)] };
const armchair = { name: "armchair", w: 2.6, d: 2.6, parts: [part(0, 2.6, 0, 0.6, 0, 2.8, "#9a3412"), part(0, 2.6, 0.6, 2.6, 0, 1.4, "#9a3412"), part(0, 0.4, 0.6, 2.6, 1.4, 2, "#9a3412"), part(2.2, 2.6, 0.6, 2.6, 1.4, 2, "#9a3412")] };

function tvUnit(w) {
    return { name: "tv", w, d: 1.4, parts: [part(0, w, 0, 1.4, 0, 1.6, DARK_WOOD), part(0.5, w - 0.5, 0.4, 0.55, 2.2, 4.4, BLACK)] };
}

function counter(length) {
    return {
        name: "counter", w: length, d: 2, parts: [
            part(0, length, 0, 2, 0, 2.9, WHITE),
            part(0, length, 0, 2, 2.9, 3.05, "#374151"),
            part(0.5, 2.5, 0.3, 1.7, 3.05, 3.2, BLACK),
            part(length - 2.2, length - 0.6, 0.4, 1.6, 2.95, 3.1, STEEL),
            part(0, length, 0, 1.1, 5, 7, WOOD)
        ]
    };
}

const fridge = { name: "fridge", w: 2.4, d: 2.3, tall: true, parts: [part(0, 2.4, 0, 2.3, 0, 6.2, "#d1d5db"), part(1.9, 2, 2.3, 2.38, 3.3, 5.5, STEEL)] };
const toilet = { name: "toilet", w: 1.6, d: 2.4, parts: [part(0, 1.6, 0, 0.6, 0, 3, WHITE), part(0.2, 1.4, 0.6, 2.4, 0, 1.4, WHITE)] };
const basin = { name: "basin", w: 1.8, d: 1.4, parts: [part(0.6, 1.2, 0.2, 0.8, 0, 2.6, WHITE), part(0, 1.8, 0, 1.4, 2.6, 2.9, WHITE), part(0.2, 1.6, 0, 0.08, 3.4, 5.4, "#cbd5e1")] };
const shower = { name: "shower", w: 3, d: 3, parts: [part(0, 3, 0, 3, 0, 0.2, "#e5e7eb"), part(2.95, 3, 0, 3, 0.2, 6.5, "#bae6fd"), part(1.3, 1.7, 0, 0.3, 5.8, 6.4, STEEL)] };
const desk = { name: "desk", w: 4, d: 4, parts: [part(0, 4, 0, 2, 2.4, 2.55, WOOD), part(0, 0.2, 0, 2, 0, 2.4, WOOD), part(3.8, 4, 0, 2, 0, 2.4, WOOD), part(1.4, 2.6, 2.4, 3.6, 0, 1.5, FABRIC), part(1.2, 2.8, 0.2, 0.3, 2.55, 3.6, BLACK)] };
const shelves = { name: "shelves", w: 4, d: 1.5, tall: true, parts: [part(0, 4, 0, 1.5, 0, 7, STEEL)] };
const bookshelf = { name: "bookshelf", w: 3, d: 1.2, tall: true, parts: [part(0, 3, 0, 1.2, 0, 6.5, DARK_WOOD), part(0.2, 1.4, 0.2, 1, 1.5, 2.4, "#b91c1c"), part(1.5, 2.8, 0.2, 1, 3.5, 4.4, "#1d4ed8"), part(0.3, 2.6, 0.2, 1, 5.2, 6, "#15803d")] };
const shoeRack = { name: "shoe rack", w: 3, d: 1.2, parts: [part(0, 3, 0, 1.2, 0, 2.5, WOOD)] };
const plant = { name: "plant", w: 1.4, d: 1.4, parts: [part(0.25, 1.15, 0.25, 1.15, 0, 1.2, POT), part(0, 1.4, 0, 1.4, 1.2, 3.4, GREEN)] };
const lamp = { name: "lamp", w: 1, d: 1, parts: [part(0.4, 0.6, 0.4, 0.6, 0, 4.6, BLACK), part(0, 1, 0, 1, 4.6, 5.6, "#fef3c7")] };

function rug(w, d) {
    return { name: "rug", w, d, flat: true, parts: [part(0, w, 0, d, 0, 0.03, RUG), part(0.4, w - 0.4, 0.4, d - 0.4, 0.03, 0.04, "#d6b48a")] };
}

function diningSet(seats) {
    const length = seats >= 6 ? 6 : seats >= 4 ? 4 : 3;
    const chairs = [];
    const perSide = Math.max(1, seats / 2);
    for (let i = 0; i < perSide; i++) {
        const u = (length / perSide) * (i + 0.5) + 0.25;
        chairs.push(part(u, u + 1.4, 0, 1.3, 0, 1.6, WOOD), part(u, u + 1.4, 0, 0.2, 1.6, 3, WOOD));
        chairs.push(part(u, u + 1.4, 4.2, 5.5, 0, 1.6, WOOD), part(u, u + 1.4, 5.3, 5.5, 1.6, 3, WOOD));
    }
    return { name: "dining", w: length + 0.5, d: 5.5, parts: [part(0, length + 0.5, 1.3, 4.2, 2.4, 2.6, DARK_WOOD), part(0.3, 0.6, 1.6, 3.9, 0, 2.4, DARK_WOOD), part(length - 0.1, length + 0.2, 1.6, 3.9, 0, 2.4, DARK_WOOD), ...chairs] };
}

function altar(width) {
    return { name: "altar", w: width, d: 1.5, parts: [part(0, width, 0, 1.5, 0, 2.6, WOOD), part(0.2, width - 0.2, 0.1, 0.7, 2.6, 4, GOLD)] };
}

const centered = item => ({ ...item, center: true });

function furnitureFor(room) {
    const shortSide = Math.min(room.width, room.length);
    const longSide = Math.max(room.width, room.length);
    const area = room.width * room.length;
    const counters = [10, 8, 7, 6, 5, 4, 3].filter(length => length <= longSide - 1).map(counter);
    const rugFor = (wide, deep) => [centered(rug(Math.min(wide, shortSide - 3), Math.min(deep, longSide - 3)))].filter(item => item.w >= 3 && item.d >= 3);

    if (room.type === "bedroom") {
        return [
            shortSide >= 9 ? [bedSet(5), bed(5), bedSet(3.5), bed(3.5)] : [bedSet(3.5), bed(3.5)],
            [wardrobe(5), wardrobe(4), wardrobe(3)],
            [dresser],
            area >= 130 ? [desk] : [],
            [plant], [lamp], rugFor(6, 8)
        ];
    }
    if (room.type === "living") {
        return [
            [sofaSet, sofa(7), sofa(6), sofa(4.5)],
            [tvUnit(6), tvUnit(5), tvUnit(3.5)],
            area >= 220 ? [centered(diningSet(6)), centered(diningSet(4))] : [],
            [armchair], [armchair], [bookshelf], [plant], [plant], [lamp], rugFor(8, 10)
        ];
    }
    if (room.type === "kitchen") return [counters, [fridge], counters.slice(2), area >= 120 ? [centered(diningSet(2))] : [], [plant]];
    if (room.type === "bathroom") return [[toilet], [basin], area >= 30 ? [shower] : []];
    if (room.type === "study") return [[desk], [shelves], [bookshelf], [armchair], [plant], rugFor(5, 6)];
    if (room.type === "store") return /dress|wardrobe|closet/i.test(room.name) ? [[wardrobe(4), wardrobe(3)], [wardrobe(4), wardrobe(3)], [dresser]] : [[shelves], [shelves]];
    if (room.type === "pooja") return [[altar(Math.min(3, shortSide - 1))], [plant]];
    if (room.type === "passage") return [[shoeRack], [plant]];
    if (room.type === "terrace") return [[plant], [plant], [armchair], [armchair], [plant]];
    return [];
}

function wallFrame(room, wall, offset) {
    return {
        bottom: { ox: room.x + offset, oy: room.y, ux: 1, uy: 0, vx: 0, vy: 1, length: room.width },
        top: { ox: room.x + offset, oy: room.y + room.length, ux: 1, uy: 0, vx: 0, vy: -1, length: room.width },
        left: { ox: room.x, oy: room.y + offset, ux: 0, uy: 1, vx: 1, vy: 0, length: room.length },
        right: { ox: room.x + room.width, oy: room.y + offset, ux: 0, uy: 1, vx: -1, vy: 0, length: room.length }
    }[wall];
}

function footprint(frame, w, d) {
    const xs = [frame.ox, frame.ox + frame.ux * w + frame.vx * d];
    const ys = [frame.oy, frame.oy + frame.uy * w + frame.vy * d];
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.abs(xs[1] - xs[0]), length: Math.abs(ys[1] - ys[0]) };
}

function overlaps(a, b) {
    return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.01 &&
        Math.min(a.y + a.length, b.y + b.length) - Math.max(a.y, b.y) > 0.01;
}

function edgeOf(room, wall) {
    return { left: room.x, right: room.x + room.width, bottom: room.y, top: room.y + room.length }[wall];
}

function wallSegment(item, house) {
    const room = house.rooms.find(other => other.id === item.roomId);
    if (!room) return null;

    const vertical = item.wall === "left" || item.wall === "right";
    const start = vertical ? room.y + room.length - item.offset - item.width : room.x + item.offset;
    return { vertical, line: edgeOf(room, item.wall), start, end: start + item.width };
}

function keepClear(house) {
    const zones = [];
    const around = (segment, depth) => segment.vertical
        ? { x: segment.line - depth, y: segment.start - 0.3, width: depth * 2, length: segment.end - segment.start + 0.6 }
        : { x: segment.start - 0.3, y: segment.line - depth, width: segment.end - segment.start + 0.6, length: depth * 2 };

    for (const item of [...(house.doors || []), ...(house.wallOpenings || [])]) {
        const segment = wallSegment(item, house);
        if (segment) zones.push({ ...around(segment, item.hinge ? 2.4 : 2), forAll: true, door: true, vertical: segment.vertical });
    }

    for (const item of house.windows || []) {
        const segment = wallSegment(item, house);
        if (segment) zones.push({ ...around(segment, 1.5), forTall: true });
    }

    for (const block of house.areas || []) zones.push({ ...block, forAll: true });

    return zones;
}

function shrink(zone, keep) {
    if (keep === 1 || !zone.door) return zone;
    const across = zone.vertical ? "width" : "length";
    const along = zone.vertical ? "x" : "y";
    const cut = zone[across] * (1 - keep) / 2;
    return { ...zone, [along]: zone[along] + cut, [across]: zone[across] - 2 * cut };
}

function placeInRoom(room, item, zones, placed, doorClearance = 1) {
    const walls = ["top", "left", "right", "bottom"]
        .map(wall => ({ wall, length: wallFrame(room, wall, 0).length }))
        .sort((a, b) => b.length - a.length);

    for (const { wall, length } of walls) {
        const spots = [];

        for (let offset = 0.25; offset + item.w <= length - 0.25; offset += 0.5) spots.push(offset);
        spots.sort((a, b) => Math.abs(a + item.w / 2 - length / 2) - Math.abs(b + item.w / 2 - length / 2));

        for (const offset of spots) {
            const frame = wallFrame(room, wall, offset);
            const inset = { ...frame, ox: frame.ox + frame.vx * 0.25, oy: frame.oy + frame.vy * 0.25 };
            const box = footprint(inset, item.w, item.d);
            const inside = box.x >= room.x - 0.01 && box.y >= room.y - 0.01 &&
                box.x + box.width <= room.x + room.width + 0.01 && box.y + box.length <= room.y + room.length + 0.01;

            if (!inside) continue;
            if (zones.some(zone => (zone.forAll || (zone.forTall && item.tall)) && overlaps(shrink(zone, doorClearance), box))) continue;
            if (placed.some(other => !other.flat && overlaps(other.box, box))) continue;

            return { ...item, roomId: room.id, frame: inset, box };
        }
    }

    return null;
}

function placeCentered(room, item, zones, placed) {
    const alongY = room.length > room.width;
    const [w, d] = alongY ? [item.d, item.w] : [item.w, item.d];
    const margin = item.flat ? 1 : 1.5;
    const spots = [];

    for (let x = room.x + margin; x + w <= room.x + room.width - margin; x += 0.5) {
        for (let y = room.y + margin; y + d <= room.y + room.length - margin; y += 0.5) spots.push([x, y]);
    }
    spots.sort(([ax, ay], [bx, by]) =>
        Math.hypot(ax + w / 2 - room.x - room.width / 2, ay + d / 2 - room.y - room.length / 2) -
        Math.hypot(bx + w / 2 - room.x - room.width / 2, by + d / 2 - room.y - room.length / 2));

    for (const [x, y] of spots) {
        const frame = alongY ? { ox: x, oy: y, ux: 0, uy: 1, vx: 1, vy: 0 } : { ox: x, oy: y, ux: 1, uy: 0, vx: 0, vy: 1 };
        const box = { x, y, width: w, length: d };

        if (zones.some(zone => zone.forAll && overlaps(zone, box))) continue;
        if (!item.flat && placed.some(other => !other.flat && overlaps(other.box, box))) continue;

        return { ...item, roomId: room.id, frame, box };
    }

    return null;
}

const place = (room, item, zones, placed) => item.center ? placeCentered(room, item, zones, placed) : placeInRoom(room, item, zones, placed);

export function planFurniture(house) {
    const zones = keepClear(house);
    const placed = [];

    for (const room of house.rooms) {
        const [main, ...extras] = furnitureFor(room);
        if (!main) continue;

        const mainSpot = [1, 0.6, 0.3].flatMap(keep => main.map(item => [item, keep]))
            .map(([item, keep]) => placeInRoom(room, item, zones, placed, keep)).find(Boolean);

        if (!mainSpot) continue;
        placed.push(mainSpot);

        for (const choices of extras) {
            const spot = choices.map(item => place(room, item, zones, placed)).find(Boolean);
            if (spot) placed.push(spot);
        }
    }

    for (const area of house.areas || []) {
        const name = area.name.toLowerCase();
        const item = /pooja|puja|mandir|prayer/.test(name) ? altar(Math.min(3, area.width - 0.5))
            : /wardrobe|dress|closet/.test(name) ? wardrobe(Math.min(4, area.width - 0.5))
                : null;

        if (item && item.w >= 1) {
            const frame = { ox: area.x + (area.width - item.w) / 2, oy: area.y + Math.max(0, (area.length - item.d) / 2), ux: 1, uy: 0, vx: 0, vy: 1 };
            placed.push({ ...item, roomId: area.roomId, frame, box: footprint(frame, item.w, item.d) });
        }
    }

    return placed;
}

export function furnitureBoxes(item) {
    const { ox, oy, ux, uy, vx, vy } = item.frame;

    return item.parts.map(p => {
        const u = (p.u0 + p.u1) / 2;
        const v = (p.v0 + p.v1) / 2;
        const alongX = ux !== 0;

        return {
            x: ox + ux * u + vx * v,
            y: oy + uy * u + vy * v,
            width: alongX ? p.u1 - p.u0 : p.v1 - p.v0,
            length: alongX ? p.v1 - p.v0 : p.u1 - p.u0,
            bottom: p.h0,
            height: p.h1 - p.h0,
            color: p.color
        };
    });
}
