const WOOD = "#a0764a";
const DARK_WOOD = "#6b4a2b";
const WHITE = "#f8fafc";
const FABRIC = "#64748b";
const STEEL = "#9ca3af";
const GOLD = "#d4a017";

const part = (u0, u1, v0, v1, h0, h1, color) => ({ u0, u1, v0, v1, h0, h1, color });

function bed(w) {
    return {
        name: "bed", w, d: 6.5, parts: [
            part(0, w, 0, 0.3, 0, 3.2, DARK_WOOD),
            part(0, w, 0.3, 6.5, 0, 1.3, WOOD),
            part(0.15, w - 0.15, 0.35, 6.4, 1.3, 1.9, WHITE),
            part(0.3, w - 0.3, 0.5, 1.6, 1.9, 2.2, "#e2e8f0")
        ]
    };
}

function wardrobe(w) {
    return { name: "wardrobe", w, d: 2, tall: true, parts: [part(0, w, 0, 2, 0, 7, WOOD), part(w / 2 - 0.05, w / 2 + 0.05, 1.95, 2.02, 0.5, 6.5, DARK_WOOD)] };
}

function sofa(w) {
    return {
        name: "sofa", w, d: 2.8, parts: [
            part(0, w, 0, 0.8, 0, 2.8, FABRIC),
            part(0, w, 0.8, 2.8, 0, 1.4, FABRIC),
            part(0, 0.5, 0.8, 2.8, 1.4, 2.1, FABRIC),
            part(w - 0.5, w, 0.8, 2.8, 1.4, 2.1, FABRIC)
        ]
    };
}

const sofaSet = { ...sofa(6), d: 5.6, parts: [...sofa(6).parts, part(1.25, 4.75, 4, 5.6, 0, 1.4, WOOD)] };

function tvUnit(w) {
    return { name: "tv", w, d: 1.4, parts: [part(0, w, 0, 1.4, 0, 1.6, DARK_WOOD), part(0.5, w - 0.5, 0.4, 0.55, 2.2, 4.4, "#111827")] };
}

function counter(length) {
    return {
        name: "counter", w: length, d: 2, parts: [
            part(0, length, 0, 2, 0, 2.9, WHITE),
            part(0, length, 0, 2, 2.9, 3.05, "#374151"),
            part(0.5, 2.5, 0.3, 1.7, 3.05, 3.2, "#111827")
        ]
    };
}

const toilet = { name: "toilet", w: 1.6, d: 2.4, parts: [part(0, 1.6, 0, 0.6, 0, 3, WHITE), part(0.2, 1.4, 0.6, 2.4, 0, 1.4, WHITE)] };
const basin = { name: "basin", w: 1.8, d: 1.4, parts: [part(0.6, 1.2, 0.2, 0.8, 0, 2.6, WHITE), part(0, 1.8, 0, 1.4, 2.6, 2.9, WHITE)] };
const desk = { name: "desk", w: 4, d: 4, parts: [part(0, 4, 0, 2, 2.4, 2.55, WOOD), part(0, 0.2, 0, 2, 0, 2.4, WOOD), part(3.8, 4, 0, 2, 0, 2.4, WOOD), part(1.4, 2.6, 2.4, 3.6, 0, 1.5, FABRIC)] };
const shelves = { name: "shelves", w: 4, d: 1.5, tall: true, parts: [part(0, 4, 0, 1.5, 0, 7, STEEL)] };

function altar(width) {
    return { name: "altar", w: width, d: 1.5, parts: [part(0, width, 0, 1.5, 0, 2.6, WOOD), part(0.2, width - 0.2, 0.1, 0.7, 2.6, 4, GOLD)] };
}

function furnitureFor(room) {
    const shortSide = Math.min(room.width, room.length);
    const longSide = Math.max(room.width, room.length);
    const counters = [8, 7, 6, 5, 4, 3].filter(length => length <= longSide - 1).map(counter);

    if (room.type === "bedroom") return [shortSide >= 9 ? [bed(5), bed(3.5)] : [bed(3.5)], [wardrobe(4), wardrobe(3)]];
    if (room.type === "living") return [[sofaSet, sofa(6), sofa(4.5)], [tvUnit(5), tvUnit(3.5)]];
    if (room.type === "kitchen") return [counters];
    if (room.type === "bathroom") return [[toilet], [basin]];
    if (room.type === "study") return [[desk], [shelves]];
    if (room.type === "store") return [[shelves]];
    if (room.type === "pooja") return [[altar(Math.min(3, shortSide - 1))]];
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

    for (const block of [...(house.fixtures || []), ...(house.areas || [])]) zones.push({ ...block, forAll: true });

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
            if (placed.some(other => overlaps(other.box, box))) continue;

            return { ...item, roomId: room.id, frame: inset, box };
        }
    }

    return null;
}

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
            const spot = choices.map(item => placeInRoom(room, item, zones, placed)).find(Boolean);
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
