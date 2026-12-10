const ITEM_LISTS = ["doors", "windows", "wallOpenings"];
const NEW_ITEM = {
    door: { width: 3, hinge: "start", isOpen: true, color: "#2878D0" },
    window: { width: 4, height: 4, sillHeight: 3 }
};
const ON_PHONE = matchMedia("(pointer: coarse)").matches;
const TAP = ON_PHONE ? "Tap" : "Click";
const TOOL_HINTS = {
    select: ON_PHONE
        ? "Drag a wall or a corner with your finger to resize. Drag a door or window to move it. Use Room to add a room."
        : "Drag a wall or a corner to resize. Drag a door or window to move it. Hold X and drag a box to make a new room.",
    room: "Drag a box on the empty green part of the plan to add a room.",
    cut: "Drag a box over the part of the room that should become a new room.",
    area: "Drag a box inside a room to mark an area, like a pooja ghar or a wardrobe.",
    door: `${TAP} on the wall of a room where the new door should go.`,
    window: `${TAP} on the wall of a room where the new window should go.`,
    remove: `${TAP} on a door, window or marked area to remove it.`
};
const TYPE_WORDS = [
    [/gym|fitness|workout/, "gym"], [/gaming|game room|games room|play ?station/, "gaming"], [/dining/, "dining"],
    [/balcony|sit ?out/, "balcony"], [/utility|laundry|wash ?area/, "utility"],
    [/bed|guest/, "bedroom"], [/kitchen/, "kitchen"], [/bath|toilet|wash|wc/, "bathroom"], [/passage|corridor/, "passage"],
    [/stair/, "stairs"], [/terrace/, "terrace"], [/hall|living|drawing|lounge/, "living"], [/pooja|puja|mandir|prayer/, "pooja"], [/store|wardrobe|dress|closet/, "store"], [/study|office/, "study"]
];

const FLOOR_NAMES = ["Ground floor", "First floor", "Second floor", "Third floor"];
const STICK_DISTANCE = 1;

let tool = "select";
let holdingX = false;
let undoStack = [];
let itemDrag = null;
let toolDrag = null;

const wallLength = (room, wall) => wall === "top" || wall === "bottom" ? room.width : room.length;
const findRoom = id => house.rooms.find(room => room.id === id);
const typeFromName = name => (TYPE_WORDS.find(([words]) => words.test(name.toLowerCase())) || [null, "other"])[1];
const titleCase = text => text.trim().replace(/^\w/, letter => letter.toUpperCase());
const currentTool = () => holdingX ? "cut" : tool;
const allItems = () => ITEM_LISTS.flatMap(list => (house[list] || []).map(item => ({ item, list })));

function pushUndo(snapshot) {
    undoStack = [...undoStack, snapshot].slice(-30);
    updateEditTools();
}

const rememberForUndo = () => pushUndo(JSON.stringify(house));

function finishChange(action, changes, by) {
    addHistoryEntry(action, changes, by);
    render();
    saveHouse();
}

function undo() {
    if (undoStack.length === 0) return "There is nothing to undo.";

    house = prepareHouse(JSON.parse(undoStack.pop()));
    activeLevel = Math.min(activeLevel, house.levels.length - 1);
    window.nirmanHouse = house;
    if (!findRoom(selectionID)) selectionID = null;
    finishChange("Undid the last change");
    return "Done! I undid the last change.";
}

function itemSegment(item) {
    const room = findRoom(item.roomId);
    const alongX = item.wall === "top" || item.wall === "bottom";
    const start = alongX ? room.x + item.offset : room.y + room.length - item.offset - item.width;
    return { alongX, line: getEdge(room, item.wall), start, end: start + item.width };
}

function placeItem(item, segment, rooms) {
    for (const room of rooms) {
        for (const wall of ["top", "bottom", "left", "right"]) {
            const alongX = wall === "top" || wall === "bottom";
            if (alongX !== segment.alongX || Math.abs(getEdge(room, wall) - segment.line) > EPSILON) continue;

            const [from, to] = getSpan(room, !alongX);
            const middle = (segment.start + segment.end) / 2;
            if (middle < from || middle > to) continue;

            item.width = Math.min(item.width, to - from);
            const start = Math.max(from, Math.min(segment.start, to - item.width));

            Object.assign(item, {
                roomId: room.id,
                wall,
                offset: alongX ? start - room.x : room.y + room.length - start - item.width
            });
            return true;
        }
    }

    return false;
}

function rememberItems(roomIds) {
    return allItems()
        .filter(({ item }) => roomIds.includes(item.roomId))
        .map(entry => ({ ...entry, segment: itemSegment(entry.item) }));
}

function moveItemsTo(saved, rooms) {
    for (const { item, list, segment } of saved) {
        if (!placeItem(item, segment, rooms)) house[list] = house[list].filter(other => other !== item);
    }
}

function lockedMessage(room) {
    return `${room.name} is locked by the architect, so I can't change it.`;
}

function cutRoom(room, axis, at, name, by, newSide) {
    if (room.locked) return lockedMessage(room);

    const size = axis === "x" ? "width" : "length";
    const firstPart = snap(at) - room[axis];
    const secondPart = room[size] - firstPart;
    const newFirst = newSide ? newSide === "first" : firstPart < secondPart;
    const newSize = newFirst ? firstPart : secondPart;
    const keptSize = room[size] - newSize;
    const newName = titleCase(name || "New room");
    const newType = typeFromName(newName);

    if (newSize < (MIN_SIZE[newType] || 3)) return `The new part would be only ${formatNumber(newSize)} ft: it must be at least ${MIN_SIZE[newType] || 3} ft for a ${newType === "other" ? "room" : newType}.`;
    if (keptSize < getMinSize(room)) return `${room.name} would be only ${formatNumber(keptSize)} ft: a ${room.type} must be at least ${getMinSize(room)} ft.`;

    rememberForUndo();
    house.doors = house.doors || [];
    const saved = rememberItems([room.id]);
    const part = { ...room, id: `room${Date.now()}`, name: newName, type: newType, wet: ["kitchen", "bathroom"].includes(newType), locked: false, [size]: newSize };

    if (newFirst) room[axis] += newSize;
    else part[axis] = room[axis] + keptSize;

    room[size] = keptSize;
    house.rooms.push(part);
    moveItemsTo(saved, [room, part]);
    moveAreasTo([room, part]);

    const doorWall = axis === "x" ? (newFirst ? "right" : "left") : (newFirst ? "top" : "bottom");
    house.doors.push({ id: `door${Date.now()}`, roomId: part.id, wall: doorWall, offset: 1, ...NEW_ITEM.door, width: Math.min(3, wallLength(part, doorWall) - 1) });

    selectionID = part.id;
    finishChange("Cut a room", [`${room.name} → ${room.name} + ${part.name} (${describeSize(part.width, part.length)} ft)`], by);
    return `Done! I cut ${room.name} and made ${part.name} (${describeSize(part.width, part.length)} ft) with a door into it.`;
}

function cutRegion(room, region, name, by) {
    if (room.locked) return lockedMessage(room);

    const [alongX, alongY] = ["x", "y"].map(axis => {
        const size = axis === "x" ? "width" : "length";
        const [start, end, roomStart, roomEnd] = [region[axis], region[axis] + region[size], room[axis], room[axis] + room[size]];
        if (start <= roomStart + 1 && end >= roomEnd - 1) return null;
        return start - roomStart <= roomEnd - end ? { axis, at: snap(end), side: "first" } : { axis, at: snap(start), side: "second" };
    });

    if (!alongX && !alongY) return "That box covers the whole room. Drag a smaller box.";
    if (!alongX || !alongY) {
        const cut = alongX || alongY;
        return cutRoom(room, cut.axis, cut.at, name, by, cut.side);
    }

    return cutCorner(room, alongX, alongY, name, by);
}

function cutCorner(room, alongX, alongY, name, by) {
    const newName = titleCase(name || "New room");
    const newType = typeFromName(newName);
    const left = alongX.side === "first";
    const bottom = alongY.side === "first";
    const width = left ? alongX.at - room.x : room.x + room.width - alongX.at;
    const length = bottom ? alongY.at - room.y : room.y + room.length - alongY.at;
    const part = { x: left ? room.x : alongX.at, y: bottom ? room.y : alongY.at, width, length };

    const options = [
        {
            kept: { y: bottom ? room.y + length : room.y, length: room.length - length },
            rest: { x: left ? room.x + width : room.x, y: part.y, width: room.width - width, length },
            opening: bottom ? "top" : "bottom",
            door: left ? "right" : "left",
            keptSize: room.length - length
        },
        {
            kept: { x: left ? room.x + width : room.x, width: room.width - width },
            rest: { x: part.x, y: bottom ? room.y + length : room.y, width, length: room.length - length },
            opening: left ? "right" : "left",
            door: bottom ? "top" : "bottom",
            keptSize: room.width - width
        }
    ];

    const fits = option => option.keptSize >= getMinSize(room) && Math.min(option.rest.width, option.rest.length) >= 3;
    const option = options.filter(fits).sort((a, b) => b.keptSize - a.keptSize)[0];

    if (Math.min(width, length) < (MIN_SIZE[newType] || 3)) return `${newName} would be only ${formatNumber(Math.min(width, length))} ft wide: it must be at least ${MIN_SIZE[newType] || 3} ft.`;
    if (!option) return `There is not enough of ${room.name} left around that box. Drag a smaller box or start it from a wall.`;

    rememberForUndo();
    const saved = rememberItems([room.id]);
    const id = Date.now();
    const rest = { ...room, ...option.rest, id: `room${id}`, name: `${room.name} 2`, locked: false };
    const newRoom = { ...room, ...part, id: `room${id + 1}`, name: newName, type: newType, wet: ["kitchen", "bathroom"].includes(newType), locked: false };

    Object.assign(room, option.kept);
    house.rooms.push(rest, newRoom);
    moveItemsTo(saved, [room, rest, newRoom]);
    moveAreasTo([room, rest, newRoom]);

    house.wallOpenings = house.wallOpenings || [];
    house.wallOpenings.push({ id: `opening${id}`, roomId: rest.id, wall: option.opening, offset: 0, width: wallLength(rest, option.opening), height: 10 });
    house.doors = house.doors || [];
    house.doors.push({ id: `door${id}`, roomId: newRoom.id, wall: option.door, offset: 1, ...NEW_ITEM.door, width: Math.min(3, wallLength(newRoom, option.door) - 1) });

    selectionID = newRoom.id;
    finishChange("Cut a room", [`${room.name} → ${room.name} + ${newRoom.name} (${describeSize(newRoom.width, newRoom.length)} ft)`], by);
    return `Done! I made ${newRoom.name} (${describeSize(newRoom.width, newRoom.length)} ft) in ${room.name} with a door into it.`;
}

function splitRoom(room, by) {
    const axis = room.width >= room.length ? "x" : "y";
    const size = axis === "x" ? "width" : "length";
    return cutRoom(room, axis, room[axis] + room[size] / 2, "New room", by);
}

function moveAreasTo(rooms) {
    for (const area of house.areas || []) {
        const centerX = area.x + area.width / 2;
        const centerY = area.y + area.length / 2;
        const room = rooms.find(item => centerX >= item.x && centerX <= item.x + item.width && centerY >= item.y && centerY <= item.y + item.length);
        if (room) area.roomId = room.id;
    }
}

function addArea(room, rect, name, by) {
    const x = Math.max(room.x, snap(rect.x));
    const y = Math.max(room.y, snap(rect.y));
    const width = Math.min(room.x + room.width, snap(rect.x + rect.width)) - x;
    const length = Math.min(room.y + room.length, snap(rect.y + rect.length)) - y;

    if (width < 2 || length < 2) return "An area must be at least 2 × 2 ft.";

    rememberForUndo();
    house.areas = house.areas || [];
    house.areas.push({ id: `area${Date.now()}`, roomId: room.id, name: titleCase(name || "Area"), x, y, width, length });

    finishChange("Marked an area", [`${titleCase(name || "Area")} in ${room.name} (${describeSize(width, length)} ft)`], by);
    return `Done! I marked a ${titleCase(name || "area")} (${describeSize(width, length)} ft) in ${room.name}.`;
}

function addAreaSomewhere(room, name, by) {
    const width = Math.min(4, room.width);
    const length = Math.min(4, room.length);
    return addArea(room, { x: room.x + room.width - width, y: room.y + room.length - length, width, length }, name, by);
}

function removeArea(area, by) {
    rememberForUndo();
    house.areas = house.areas.filter(item => item !== area);
    finishChange("Removed an area", [area.name], by);
    return `Done! I removed ${area.name}.`;
}

function mergeableNeighbours(room) {
    const same = (a, b) => Math.abs(a - b) < EPSILON;

    return house.rooms.filter(other => other !== room && (
        (same(other.x, room.x) && same(other.width, room.width) &&
            (same(other.y, room.y + room.length) || same(room.y, other.y + other.length))) ||
        (same(other.y, room.y) && same(other.length, room.length) &&
            (same(other.x, room.x + room.width) || same(room.x, other.x + other.width)))
    ));
}

function mergeRooms(room, other, by) {
    if (room.locked) return lockedMessage(room);
    if (other.locked) return lockedMessage(other);
    if (!mergeableNeighbours(room).includes(other)) return `${room.name} and ${other.name} must share one whole wall to be merged.`;

    rememberForUndo();
    const saved = rememberItems([room.id, other.id]);
    const x = Math.min(room.x, other.x);
    const y = Math.min(room.y, other.y);

    Object.assign(room, {
        x,
        y,
        width: Math.max(room.x + room.width, other.x + other.width) - x,
        length: Math.max(room.y + room.length, other.y + other.length) - y,
        wet: room.wet || other.wet
    });

    house.rooms = house.rooms.filter(item => item !== other);
    moveItemsTo(saved, [room]);
    moveAreasTo([room]);

    selectionID = room.id;
    finishChange("Merged rooms", [`${room.name} + ${other.name}`], by);
    return `Done! ${other.name} is now part of ${room.name} (${describeSize(room.width, room.length)} ft).`;
}

function touchingWalls(room) {
    const near = (a, b) => Math.abs(a - b) < EPSILON;

    return house.rooms.filter(other => other !== room).flatMap(other => {
        const alongX = [Math.max(room.x, other.x), Math.min(room.x + room.width, other.x + other.width)];
        const alongY = [Math.max(room.y, other.y), Math.min(room.y + room.length, other.y + other.length)];
        return [
            near(other.x + other.width, room.x) && ["left", alongY],
            near(other.x, room.x + room.width) && ["right", alongY],
            near(other.y + other.length, room.y) && ["bottom", alongX],
            near(other.y, room.y + room.length) && ["top", alongX]
        ].filter(Boolean).map(([wall, [from, to]]) => ({ other, wall, from, to }));
    }).filter(touch => touch.to - touch.from >= NEW_ITEM.door.width - EPSILON);
}

function doorInto(room) {
    const touch = touchingWalls(room).sort((a, b) => !!a.other.wet - !!b.other.wet || (b.to - b.from) - (a.to - a.from))[0];
    if (!touch) return null;

    const start = touch.from + (touch.to - touch.from - NEW_ITEM.door.width) / 2;
    const offset = touch.wall === "top" || touch.wall === "bottom" ? start - room.x : room.y + room.length - start - NEW_ITEM.door.width;
    return { door: { id: `door${Date.now()}`, roomId: room.id, wall: touch.wall, offset: snap(offset), ...NEW_ITEM.door }, into: touch.other };
}

function stickToWalls(room) {
    const box = getBuildableBox();
    const beside = (item, start, size) => item === box || Math.min(item[start] + item[size], room[start] + room[size] + STICK_DISTANCE) - Math.max(item[start], room[start] - STICK_DISTANCE) > EPSILON;
    const lines = (start, size) => [box, ...house.rooms]
        .filter(item => start === "x" ? beside(item, "y", "length") : beside(item, "x", "width"))
        .flatMap(item => [item[start], item[start] + item[size]]);
    const closest = (value, start, size) => lines(start, size)
        .filter(line => Math.abs(line - value) <= STICK_DISTANCE + EPSILON)
        .sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0] ?? value;

    const left = closest(room.x, "x", "width");
    const right = closest(room.x + room.width, "x", "width");
    const front = closest(room.y, "y", "length");
    const back = closest(room.y + room.length, "y", "length");
    const stuck = { ...room, x: left, width: right - left, y: front, length: back - front };

    return house.rooms.some(other => overlaps(other, stuck)) ? room : stuck;
}

function addRoom(rect, name, by) {
    const newName = titleCase(name || "New room");
    const type = typeFromName(newName);
    const room = stickToWalls({ id: `room${Date.now()}`, name: newName, type, wet: ["kitchen", "bathroom"].includes(type), locked: false, x: snap(rect.x), y: snap(rect.y), width: snap(rect.width), length: snap(rect.length) });
    const clash = house.rooms.find(other => overlaps(other, room));

    if (clash) return `That space is taken by ${clash.name}. Drag on the empty green part of the plan.`;
    if (!fitsOnPlot(room)) return `${newName} must be inside the green area and at least ${getMinSize(room)} × ${getMinSize(room)} ft.`;

    rememberForUndo();
    house.rooms.push(room);
    const entry = doorInto(room);
    if (entry) house.doors = [...(house.doors || []), entry.door];

    selectionID = room.id;
    finishChange("Added a room", [`${newName} (${describeSize(room.width, room.length)} ft)`], by);
    return entry
        ? `Done! I added ${newName} (${describeSize(room.width, room.length)} ft) with a door into ${entry.into.name}.`
        : `Done! I added ${newName} (${describeSize(room.width, room.length)} ft). It doesn't touch another room, so add a door with the Door tool.`;
}

function findRoomSpot(width, length, near) {
    const box = getBuildableBox();
    let best = null;

    for (let x = box.x; x + width <= box.x + box.width + EPSILON; x += SNAP) {
        for (let y = box.y; y + length <= box.y + box.length + EPSILON; y += SNAP) {
            const spot = { x, y, width, length };
            if (house.rooms.some(room => overlaps(room, spot))) continue;

            const touches = touchingWalls(spot);
            const score = touches.some(touch => !near || touch.other === near) ? 0 : touches.length ? 1 : 2;
            if (!best || score < best.score) best = { spot, score };
        }
    }

    return best?.spot;
}

function addRoomSomewhere(name, [width, length] = [10, 10], near, by) {
    const spot = findRoomSpot(width, length, near) || findRoomSpot(length, width, near);
    if (!spot) return `There is no free space for a ${describeSize(width, length)} ft room on this floor. Make a room smaller first, or use Cut to split one.`;
    return addRoom(spot, name, by);
}

function deleteRoom(room, by) {
    if (room.locked) return lockedMessage(room);

    rememberForUndo();
    house.rooms = house.rooms.filter(item => item !== room);
    [...ITEM_LISTS, "areas"].forEach(list => house[list] = (house[list] || []).filter(item => item.roomId !== room.id));

    selectionID = null;
    finishChange("Deleted a room", [room.name], by);
    return `Done! I removed ${room.name}. Its space is open now.`;
}

function renameRoom(room, name, by) {
    if (!name || !name.trim()) return "What should the new name be?";

    rememberForUndo();
    const oldName = room.name;
    const type = typeFromName(name);

    room.name = titleCase(name);
    if (type !== "other") Object.assign(room, { type, wet: ["kitchen", "bathroom"].includes(type) });

    finishChange("Renamed a room", [`${oldName} → ${room.name}`], by);
    return `Done! ${oldName} is now called ${room.name}.`;
}

function findFreeSpot(room, wall, width, near) {
    const length = wallLength(room, wall);
    const taken = allItems()
        .filter(({ item }) => item.roomId === room.id && item.wall === wall)
        .map(({ item }) => [item.offset, item.offset + item.width]);

    let best = null;

    for (let spot = 0; spot <= length - width + EPSILON; spot += SNAP) {
        const free = taken.every(([from, to]) => spot + width <= from + EPSILON || spot >= to - EPSILON);
        if (free && (best === null || Math.abs(spot - near) < Math.abs(best - near))) best = spot;
    }

    return best;
}

function addItem(kind, room, wall, near, by) {
    const width = Math.min(NEW_ITEM[kind].width, wallLength(room, wall) - 0.5);
    const spot = width >= 1.5 ? findFreeSpot(room, wall, width, near ?? (wallLength(room, wall) - width) / 2) : null;

    if (spot === null) return `There is no free space for a ${kind} on that wall of ${room.name}.`;

    rememberForUndo();
    const list = kind === "door" ? "doors" : "windows";
    house[list] = house[list] || [];
    house[list].push({ id: `${kind}${Date.now()}`, roomId: room.id, wall, offset: spot, ...NEW_ITEM[kind], width });

    finishChange(kind === "door" ? "Added a door" : "Added a window", [`${room.name} (${wall} wall)`], by);
    return `Done! I added a ${kind} to ${room.name}.`;
}

function addItemSomewhere(kind, room, by) {
    const vertical = wall => wall === "left" || wall === "right";
    const hasNeighbour = wall => house.rooms.some(other => other !== room &&
        Math.abs(getEdge(other, OPPOSITE_WALL[wall]) - getEdge(room, wall)) < EPSILON &&
        spansOverlap(getSpan(other, vertical(wall)), getSpan(room, vertical(wall))));

    const walls = ["left", "right", "top", "bottom"]
        .sort((a, b) => (kind === "window" ? hasNeighbour(a) - hasNeighbour(b) : hasNeighbour(b) - hasNeighbour(a)));

    const wall = walls.find(item => findFreeSpot(room, item, Math.min(NEW_ITEM[kind].width, wallLength(room, item) - 0.5), 0) !== null);
    return wall ? addItem(kind, room, wall, null, by) : `There is no free wall left in ${room.name} for a ${kind}.`;
}

function removeItem(item, list, by) {
    rememberForUndo();
    house[list] = house[list].filter(other => other !== item);
    finishChange(list === "doors" ? "Removed a door" : "Removed a window", [findRoom(item.roomId)?.name || ""], by);
}

function useToolOnRoom(event, room) {
    const point = getSVGPoint(event);
    const wall = getWallAtPoint(room, point);
    const using = currentTool();

    if (using === "remove") return showToast("Click on a door, window or marked area to remove it.");
    if (using === "room") return showToast(`${room.name} is already there. Drag on the empty green part, or make a room smaller first.`);

    if (using === "cut" || using === "area") {
        if (room.locked && using === "cut") return showToast(lockedMessage(room));
        event.preventDefault();
        toolDrag = { tool: using, room, startX: point.x, startY: point.y, preview: null };
        svg.setPointerCapture(event.pointerId);
        return;
    }

    if (!wall) return showToast(`Click on a wall (the edge) of ${room.name}, not the middle.`);

    const alongX = wall === "top" || wall === "bottom";
    const along = alongX ? point.x - room.x : point.y - svgTop(room);
    const message = addItem(using, room, wall, along - NEW_ITEM[using].width / 2);

    if (!message.startsWith("Done")) return showToast(message);
    setTool("select");
}

function startNewRoomDrag(event) {
    if (currentTool() !== "room") return;

    const point = getSVGPoint(event);
    event.preventDefault();
    toolDrag = { tool: "room", room: getBuildableBox(), startX: point.x, startY: point.y, preview: null };
    svg.setPointerCapture(event.pointerId);
}

function getToolShape(point) {
    const { room, startX, startY } = toolDrag;
    const top = svgTop(room);
    const clampX = x => Math.max(room.x, Math.min(room.x + room.width, x));
    const clampY = y => Math.max(top, Math.min(top + room.length, y));
    const [x1, x2] = [clampX(startX), clampX(point.x)].sort((a, b) => a - b);
    const [y1, y2] = [clampY(startY), clampY(point.y)].sort((a, b) => a - b);

    return { x: snap(x1), y: snap(y1), width: snap(x2) - snap(x1), height: snap(y2) - snap(y1) };
}

function updateToolDrag(event) {
    const shape = getToolShape(getSVGPoint(event));
    const free = !house.rooms.some(room => overlaps(room, { x: shape.x, y: house.plot.length - shape.y - shape.height, width: shape.width, length: shape.height }));
    const color = toolDrag.tool === "area" ? ["rgba(168, 85, 247, 0.2)", "#a855f7"]
        : toolDrag.tool === "room" && free ? ["rgba(22, 163, 74, 0.2)", "#16a34a"] : ["rgba(220, 38, 38, 0.15)", "#dc2626"];
    toolDrag.preview?.remove();
    toolDrag.preview = svgElement("rect", { ...shape, fill: color[0], stroke: color[1], "stroke-width": 0.12, "stroke-dasharray": "0.3 0.2" });
    toolDrag.preview.style.pointerEvents = "none";
}

function finishToolDrag(event) {
    if (!toolDrag) return false;

    const point = getSVGPoint(event);
    const { room, startX, startY, preview, tool: using } = toolDrag;
    const shape = getToolShape(point);
    const region = { x: shape.x, y: house.plot.length - shape.y - shape.height, width: shape.width, length: shape.height };
    toolDrag = null;
    preview?.remove();

    if (Math.hypot(point.x - startX, point.y - startY) < 1 || shape.width < 1 || shape.height < 1) {
        showToast(TOOL_HINTS[using]);
        return true;
    }

    const name = using === "area"
        ? prompt("Name this area (for example: Pooja ghar, Wardrobe, Study corner):", "Pooja ghar")
        : prompt("Name the new room (for example: Study, Store, Pooja room, Bedroom 3):", "New room");
    if (name === null) return true;

    const message = using === "cut" ? cutRegion(room, region, name) : using === "room" ? addRoom(region, name) : addArea(room, region, name);

    if (!message.startsWith("Done")) showToast(message);
    else setTool("select");
    return true;
}

function startItemDrag(event, item, list) {
    event.stopPropagation();
    event.preventDefault();

    if (currentTool() === "remove") {
        removeItem(item, list);
        return setTool("select");
    }
    if (currentTool() !== "select") return useToolOnRoom(event, findRoom(item.roomId));
    if (list === "wallOpenings") return;

    const point = getSVGPoint(event);
    itemDrag = { item, list, startX: point.x, startY: point.y, offset: item.offset, moved: false, before: JSON.stringify(house) };
    svg.setPointerCapture(event.pointerId);
}

function moveItem(event) {
    const point = getSVGPoint(event);
    const { item } = itemDrag;
    const alongX = item.wall === "top" || item.wall === "bottom";
    const shift = alongX ? point.x - itemDrag.startX : point.y - itemDrag.startY;

    if (!itemDrag.moved && Math.abs(shift) < 0.3) return;

    itemDrag.moved = true;
    item.offset = Math.max(0, Math.min(snap(itemDrag.offset + shift), wallLength(findRoom(item.roomId), item.wall) - item.width));
    render();
}

function finishItemDrag() {
    if (!itemDrag) return false;

    const { item, list, moved, before } = itemDrag;
    const roomName = findRoom(item.roomId).name;
    itemDrag = null;

    if (!moved && list !== "doors") return true;

    pushUndo(before);

    if (moved) {
        finishChange(list === "doors" ? "Moved a door" : "Moved a window", [roomName]);
    } else {
        item.isOpen = !item.isOpen;
        finishChange(item.isOpen ? "Opened a door" : "Closed a door", [`${roomName} door`]);
    }

    return true;
}

function toggleDoor(id, by) {
    if (!findDoor(house, id)) return;

    rememberForUndo();
    const door = findDoor(house, id);
    door.isOpen = !door.isOpen;
    finishChange(door.isOpen ? "Opened a door" : "Closed a door", [door.id], by);
}

function paintSurface(detail, by) {
    const before = JSON.stringify(house);
    const painted = applyPaint(house, detail);
    if (!painted) return;

    pushUndo(before);
    finishChange("Changed a colour", [`${painted}: ${detail.color || "default"}`], by);
}

window.addEventListener("nirman:3d-door", event => house && toggleDoor(event.detail.id));
window.addEventListener("nirman:3d-paint", event => house && paintSurface(event.detail));

function setTool(name) {
    tool = tool === name && name !== "select" ? "select" : name;
    showTool();
}

function showTool() {
    svg.dataset.tool = currentTool();
    document.querySelectorAll("[data-tool]").forEach(button => button.classList.toggle("active", button.dataset.tool === currentTool()));
    document.getElementById("toolHint").textContent = TOOL_HINTS[currentTool()];
}

function holdX(event, down) {
    if (event.key.toLowerCase() !== "x" || event.target.closest("input, textarea, select") || holdingX === down) return;
    holdingX = down;
    showTool();
}

window.addEventListener("keydown", event => holdX(event, true));
window.addEventListener("keyup", event => holdX(event, false));
window.addEventListener("blur", () => holdX({ key: "x", target: document.body }, false));

function switchLevel(index) {
    activeLevel = index;
    selectionID = null;
    dragging = null;
    render();
}

function countRooms(type) {
    return house.levels.reduce((total, level) => total + level.rooms.filter(room => room.type === type).length, 0);
}

function stairsRunAlongY(room) {
    return room.length >= room.width;
}

function moveStairDoor(level, stairs, end) {
    const door = (level.doors || []).find(item => item.roomId === stairs.id);
    if (!door) return;

    const vertical = door.wall === "left" || door.wall === "right";
    const length = vertical ? stairs.length : stairs.width;
    const lowEnd = vertical ? length - door.width - 0.5 : 0.5;
    const highEnd = vertical ? 0.5 : length - door.width - 0.5;
    if (vertical === stairsRunAlongY(stairs)) door.offset = Math.max(0, end === "bottom" ? lowEnd : highEnd);
}

function offsetOffStrip(item, strip) {
    const room = findRoom(item.roomId);
    const segment = itemSegment(item);
    const [wallStart, wallEnd] = segment.alongX ? [room.x, room.x + room.width] : [room.y, room.y + room.length];
    const [stripStart, stripEnd] = segment.alongX ? [strip.x, strip.x + strip.width] : [strip.y, strip.y + strip.length];
    const gaps = [[wallStart, Math.min(wallEnd, stripStart)], [Math.max(wallStart, stripEnd), wallEnd]]
        .filter(([from, to]) => to - from >= item.width + 0.5);
    if (gaps.length === 0) return null;

    const [from, to] = gaps.sort((a, b) => Math.abs(a[0] - segment.start) - Math.abs(b[0] - segment.start))[0];
    const start = Math.min(Math.max(segment.start, from + 0.25), to - 0.25 - item.width);
    return snap(segment.alongX ? start - room.x : room.y + room.length - start - item.width);
}

function makeStairs(by) {
    const top = house.levels[activeLevel];
    const existing = top.rooms.find(room => room.type === "stairs");
    if (existing) return existing;

    const hall = top.rooms.filter(room => !room.locked && room.type === "living").sort((a, b) => b.width * b.length - a.width * a.length)[0];
    if (!hall) return "I need a hall to put the stairs in. Cut a 4 ft strip from a room and name it \"Stairs\".";

    const axis = hall.width >= hall.length ? "x" : "y";
    const size = axis === "x" ? "width" : "length";
    const width = hall[size] - 6 >= MIN_SIZE.living ? 6 : 4;
    const ends = [
        { at: hall[axis] + hall[size] - width, side: "second", strip: { ...hall, [axis]: hall[axis] + hall[size] - width, [size]: width } },
        { at: hall[axis] + width, side: "first", strip: { ...hall, [size]: width } }
    ];
    const doorsOnStrip = strip => allItems().filter(({ item, list }) => list !== "windows" && findRoom(item.roomId)).filter(({ item }) => {
        const segment = itemSegment(item);
        const edges = segment.alongX ? [strip.y, strip.y + strip.length] : [strip.x, strip.x + strip.width];
        const span = segment.alongX ? [strip.x, strip.x + strip.width] : [strip.y, strip.y + strip.length];
        return edges.some(edge => Math.abs(edge - segment.line) < EPSILON) && spansOverlap(span, [segment.start, segment.end]);
    }).map(({ item }) => ({ item, offset: offsetOffStrip(item, strip) }));
    const stuck = strip => doorsOnStrip(strip).filter(door => door.offset === null).length;
    const end = ends.sort((a, b) => stuck(a.strip) - stuck(b.strip))[0];
    doorsOnStrip(end.strip).forEach(door => door.offset !== null && (door.item.offset = door.offset));
    const message = cutRoom(hall, axis, end.at, "Stairs", by, end.side);
    if (!message.startsWith("Done")) return `There is no room for stairs yet: ${message}`;

    const stairs = top.rooms.find(room => room.type === "stairs");
    moveStairDoor(top, stairs, "bottom");

    const glass = () => top.windows.filter(item => item.roomId === hall.id).reduce((total, item) => total + item.width * item.height, 0);
    for (let tries = 0; tries < 2 && glass() < hall.width * hall.length / 10; tries++) addItemSomewhere("window", hall, by);
    return stairs;
}

const hasTerrace = () => !!house.levels[house.levels.length - 1].terrace;

function addFloor(by) {
    const floors = house.levels.length - (hasTerrace() ? 1 : 0);
    if (floors >= FLOOR_NAMES.length) return `Nirman can draw up to ${FLOOR_NAMES.length} floors for now.`;

    const terrace = hasTerrace();
    activeLevel = house.levels.length - (terrace ? 2 : 1);

    const stairs = makeStairs(by);
    if (typeof stairs === "string") return stairs;

    rememberForUndo();
    if (terrace) house.levels.pop();

    const lower = house.levels[activeLevel];
    const suffix = `_f${activeLevel + 1}`;
    let bedrooms = countRooms("bedroom");
    let bathrooms = countRooms("bathroom");

    const rooms = lower.rooms.map(room => {
        const copy = { ...room, id: room.id + suffix };
        if (room.type === "living") copy.name = activeLevel === 0 ? "Family lounge" : `Lounge ${activeLevel + 1}`;
        if (room.type === "kitchen" || room.type === "bedroom") Object.assign(copy, { name: `Bedroom ${++bedrooms}`, type: "bedroom", wet: false, locked: false });
        if (room.type === "bathroom") copy.name = `Bathroom ${++bathrooms}`;
        delete copy.floorColor;
        return copy;
    });

    const copyItems = list => (lower[list] || [])
        .filter(item => item.id !== "mainDoor")
        .map(item => ({ ...item, id: item.id + suffix, roomId: item.roomId + suffix }));

    const level = {
        name: FLOOR_NAMES[house.levels.length],
        rooms,
        doors: copyItems("doors"),
        windows: copyItems("windows"),
        wallOpenings: copyItems("wallOpenings"),
        areas: []
    };
    moveStairDoor(level, rooms.find(room => room.type === "stairs"), activeLevel % 2 === 0 ? "top" : "bottom");
    house.levels.push(level);

    if (terrace) house.levels.push(makeTerraceLevel());

    activeLevel = house.levels.length - (terrace ? 2 : 1);
    selectionID = null;
    finishChange("Added a floor", [level.name], by);
    return `Done! I added the ${level.name} with the same outline and stairs in the same place. Change the rooms with Cut, Merge and Rename.`;
}

function makeTerraceLevel() {
    const lower = house.levels[house.levels.length - 1];
    const stairs = lower.rooms.find(room => room.type === "stairs");
    const left = Math.min(...lower.rooms.map(room => room.x));
    const front = Math.min(...lower.rooms.map(room => room.y));
    const right = Math.max(...lower.rooms.map(room => room.x + room.width));
    const back = Math.max(...lower.rooms.map(room => room.y + room.length));
    const suffix = `_t`;

    const pieces = [
        { x: left, y: front, width: stairs.x - left, length: back - front },
        { x: stairs.x + stairs.width, y: front, width: right - stairs.x - stairs.width, length: back - front },
        { x: stairs.x, y: front, width: stairs.width, length: stairs.y - front },
        { x: stairs.x, y: stairs.y + stairs.length, width: stairs.width, length: back - stairs.y - stairs.length }
    ].filter(piece => piece.width >= 1 && piece.length >= 1)
        .sort((a, b) => b.width * b.length - a.width * a.length)
        .map((piece, index) => ({ ...piece, id: `terrace${index + 1}${suffix}`, name: index === 0 ? "Terrace" : `Terrace ${index + 1}`, type: "terrace", wet: false, locked: false }));

    const { wallColor, floorColor, ...stairsShape } = stairs;
    const stairRoom = { ...stairsShape, id: stairs.id + suffix, name: "Stair room" };
    const rooms = [stairRoom, ...pieces];
    const wallOpenings = [];

    for (const piece of pieces) {
        for (const other of pieces) {
            if (piece === other) continue;
            for (const wall of ["right", "top"]) {
                const touching = Math.abs(getEdge(other, OPPOSITE_WALL[wall]) - getEdge(piece, wall)) < EPSILON;
                const vertical = wall === "right";
                const [a, b] = [getSpan(piece, vertical), getSpan(other, vertical)];
                const start = Math.max(a[0], b[0]);
                const end = Math.min(a[1], b[1]);
                if (!touching || end - start < 1) continue;

                const offset = vertical ? piece.y + piece.length - end : start - piece.x;
                wallOpenings.push({ id: `open_${piece.id}_${other.id}`, roomId: piece.id, wall, offset, width: end - start, height: 10 });
            }
        }
    }

    const doorWall = ["left", "right", "top", "bottom"].find(wall => pieces.some(piece =>
        Math.abs(getEdge(piece, OPPOSITE_WALL[wall]) - getEdge(stairRoom, wall)) < EPSILON &&
        spansOverlap(getSpan(piece, wall === "left" || wall === "right"), getSpan(stairRoom, wall === "left" || wall === "right"))));
    const level = { name: "Terrace", terrace: true, rooms, doors: [], windows: [], wallOpenings, areas: [] };

    if (doorWall) {
        level.doors.push({ id: `door${suffix}`, roomId: stairRoom.id, wall: doorWall, offset: 0.5, ...NEW_ITEM.door, width: Math.min(3, wallLength(stairRoom, doorWall) - 1) });
        moveStairDoor(level, stairRoom, (house.levels.length - 1) % 2 === 0 ? "top" : "bottom");
    }

    return level;
}

function addTerrace(by) {
    if (hasTerrace()) return "This house already has a terrace.";

    activeLevel = house.levels.length - 1;
    const stairs = makeStairs(by);
    if (typeof stairs === "string") return stairs;

    rememberForUndo();
    house.levels.push(makeTerraceLevel());
    activeLevel = house.levels.length - 1;
    selectionID = null;
    finishChange("Added a terrace", ["Terrace"], by);
    return "Done! I added an open terrace on the roof with a stair room and parapet walls.";
}

function removeFloor(by) {
    if (house.levels.length <= 1) return "The ground floor can't be removed.";

    rememberForUndo();
    const removed = house.levels.pop();
    activeLevel = house.levels.length - 1;
    selectionID = null;
    finishChange(removed.terrace ? "Removed the terrace" : "Removed a floor", [removed.name], by);
    return `Done! I removed the ${removed.name}.`;
}

function showFloorTabs() {
    const tabs = house.levels.map((level, index) =>
        makeButton(level.name, index === activeLevel ? "tool-button active" : "tool-button", () => switchLevel(index)));

    const run = action => () => {
        const message = action();
        if (!message.startsWith("Done")) showToast(message);
    };

    tabs.push(withIcon(makeButton("Add floor", "tool-button", run(addFloor)), "plus"));
    if (!hasTerrace()) tabs.push(withIcon(makeButton("Add terrace", "tool-button", run(addTerrace)), "plus"));

    if (activeLevel > 0 && activeLevel === house.levels.length - 1) {
        tabs.push(withIcon(makeButton(hasTerrace() ? "Remove terrace" : "Remove floor", "tool-button", () =>
            confirm(`Remove the ${house.levels[activeLevel].name}? You can undo this.`) && removeFloor()), "trash-2"));
    }

    document.getElementById("floorTabs").replaceChildren(...tabs);
}

function updateEditTools() {
    if (house) showFloorTabs();
    document.getElementById("undoButton").disabled = undoStack.length === 0;

    const room = house && findRoom(selectionID);
    const mergeSelect = document.getElementById("mergeSelect");

    mergeSelect.replaceChildren(new Option("Merge with…", ""), ...(room ? mergeableNeighbours(room) : []).map(other => new Option(other.name, other.id)));
    const roomToolsName = document.getElementById("roomToolsName");
    roomToolsName.textContent = !room ? "Select a room:" : room.name;
    if (room?.locked) withIcon(roomToolsName, "lock");
    document.getElementById("renameButton").disabled = !room;
    ["deleteRoomButton", "mergeSelect"].forEach(id => document.getElementById(id).disabled = !room || room.locked);
}

function runRoomTool(action) {
    const room = findRoom(selectionID);
    if (!room) return;

    const message = action(room);
    if (message && !message.startsWith("Done")) showToast(message);
}

document.querySelectorAll("[data-tool]").forEach(button => button.addEventListener("click", () => setTool(button.dataset.tool)));
showTool();

document.getElementById("undoButton").addEventListener("click", undo);
document.getElementById("renameButton").addEventListener("click", () => runRoomTool(room => renameRoom(room, prompt("New name for this room:", room.name))));

document.getElementById("deleteRoomButton").addEventListener("click", () => runRoomTool(room =>
    confirm(`Delete ${room.name}? Its doors and windows go too. You can undo this.`) && deleteRoom(room)));

document.getElementById("mergeSelect").addEventListener("change", event => {
    const other = findRoom(event.target.value);
    if (other) runRoomTool(room => mergeRooms(room, other));
});
