const ITEM_LISTS = ["doors", "windows", "wallOpenings"];
const NEW_ITEM = {
    door: { width: 3, hinge: "start", isOpen: true, color: "#2878D0" },
    window: { width: 4, height: 4, sillHeight: 3 }
};
const TOOL_HINTS = {
    select: "Drag a wall to resize rooms. Drag a door or window to move it. Click a room to select it.",
    cut: "Draw a line across a room where the new wall should go.",
    area: "Drag a box inside a room to mark an area, like a pooja ghar or a wardrobe.",
    door: "Click on the wall of a room where the new door should go.",
    window: "Click on the wall of a room where the new window should go.",
    remove: "Click on a door, window or marked area to remove it."
};
const TYPE_WORDS = [
    [/bed|guest/, "bedroom"], [/kitchen/, "kitchen"], [/bath|toilet|wash|wc/, "bathroom"], [/passage|corridor/, "passage"],
    [/stair/, "stairs"], [/hall|living|drawing|lounge/, "living"], [/pooja|puja|mandir|prayer/, "pooja"], [/store|wardrobe|dress|closet/, "store"], [/study|office/, "study"]
];

const FLOOR_NAMES = ["Ground floor", "First floor", "Second floor", "Third floor"];

let tool = "select";
let undoStack = [];
let itemDrag = null;
let toolDrag = null;

const wallLength = (room, wall) => wall === "top" || wall === "bottom" ? room.width : room.length;
const findRoom = id => house.rooms.find(room => room.id === id);
const typeFromName = name => (TYPE_WORDS.find(([words]) => words.test(name.toLowerCase())) || [null, "other"])[1];
const titleCase = text => text.trim().replace(/^\w/, letter => letter.toUpperCase());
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
    return `🔒 ${room.name} is locked by the architect, so I can't change it.`;
}

function cutRoom(room, axis, at, name, by) {
    if (room.locked) return lockedMessage(room);

    const size = axis === "x" ? "width" : "length";
    const firstPart = snap(at) - room[axis];
    const secondPart = room[size] - firstPart;
    const newFirst = firstPart < secondPart;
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

    if (tool === "remove") return showToast("Click on a door, window or marked area to remove it.");

    if (tool === "cut" || tool === "area") {
        if (room.locked && tool === "cut") return showToast(lockedMessage(room));
        event.preventDefault();
        toolDrag = { room, startX: point.x, startY: point.y, preview: null };
        svg.setPointerCapture(event.pointerId);
        return;
    }

    if (!wall) return showToast(`Click on a wall (the edge) of ${room.name}, not the middle.`);

    const alongX = wall === "top" || wall === "bottom";
    const along = alongX ? point.x - room.x : point.y - svgTop(room);
    const message = addItem(tool, room, wall, along - NEW_ITEM[tool].width / 2);

    if (!message.startsWith("Done")) showToast(message);
}

function getToolShape(point) {
    const { room, startX, startY } = toolDrag;
    const top = svgTop(room);
    const clampX = x => Math.max(room.x, Math.min(room.x + room.width, x));
    const clampY = y => Math.max(top, Math.min(top + room.length, y));

    if (tool === "area") {
        const [x1, x2] = [clampX(startX), clampX(point.x)].sort((a, b) => a - b);
        const [y1, y2] = [clampY(startY), clampY(point.y)].sort((a, b) => a - b);
        return { x: snap(x1), y: snap(y1), width: snap(x2) - snap(x1), height: snap(y2) - snap(y1) };
    }

    const across = Math.abs(point.x - startX) >= Math.abs(point.y - startY);
    return across
        ? { axis: "y", svgAt: snap(clampY(startY)), x1: room.x, y1: snap(clampY(startY)), x2: room.x + room.width, y2: snap(clampY(startY)) }
        : { axis: "x", svgAt: snap(clampX(startX)), x1: snap(clampX(startX)), y1: top, x2: snap(clampX(startX)), y2: top + room.length };
}

function updateToolDrag(event) {
    const shape = getToolShape(getSVGPoint(event));
    toolDrag.preview?.remove();

    toolDrag.preview = tool === "area"
        ? svgElement("rect", { ...shape, fill: "rgba(168, 85, 247, 0.2)", stroke: "#a855f7", "stroke-width": 0.12, "stroke-dasharray": "0.3 0.2" })
        : drawLine(shape.x1, shape.y1, shape.x2, shape.y2, "#dc2626", 0.15, { "stroke-dasharray": "0.4 0.25" });
}

function finishToolDrag(event) {
    if (!toolDrag) return false;

    const point = getSVGPoint(event);
    const { room, startX, startY, preview } = toolDrag;
    const shape = getToolShape(point);
    toolDrag = null;
    preview?.remove();

    if (Math.hypot(point.x - startX, point.y - startY) < 1) {
        showToast(tool === "cut" ? "Drag a line across the room to cut it." : "Drag a box inside the room to mark an area.");
        return true;
    }

    let message;

    if (tool === "cut") {
        const at = shape.axis === "x" ? shape.svgAt : house.plot.length - shape.svgAt;
        const name = prompt("Name the new part (for example: Study, Store, Pooja ghar, Bedroom 3):", "New room");
        if (name === null) return true;
        message = cutRoom(room, shape.axis, at, name);
    } else {
        const name = prompt("Name this area (for example: Pooja ghar, Wardrobe, Study corner):", "Pooja ghar");
        if (name === null) return true;
        message = addArea(room, { x: shape.x, y: house.plot.length - shape.y - shape.height, width: shape.width, length: shape.height }, name);
    }

    if (!message.startsWith("Done")) showToast(message);
    return true;
}

function startItemDrag(event, item, list) {
    event.stopPropagation();
    event.preventDefault();

    if (tool === "remove") return removeItem(item, list);
    if (tool !== "select") return useToolOnRoom(event, findRoom(item.roomId));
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

function setTool(name) {
    tool = name;
    svg.dataset.tool = name;
    document.querySelectorAll("[data-tool]").forEach(button => button.classList.toggle("active", button.dataset.tool === name));
    document.getElementById("toolHint").textContent = TOOL_HINTS[name];
}

function switchLevel(index) {
    activeLevel = index;
    selectionID = null;
    dragging = null;
    render();
}

function countRooms(type) {
    return house.levels.reduce((total, level) => total + level.rooms.filter(room => room.type === type).length, 0);
}

function addFloor(by) {
    if (house.levels.length >= FLOOR_NAMES.length) return `Nirman can draw up to ${FLOOR_NAMES.length} floors for now.`;

    activeLevel = house.levels.length - 1;

    if (!house.rooms.some(room => room.type === "stairs")) {
        const hall = house.rooms.filter(room => !room.locked && room.type === "living").sort((a, b) => b.width * b.length - a.width * a.length)[0];
        if (!hall) return "I need a hall to put the stairs in. Cut a 4 ft strip from a room and name it \"Stairs\".";

        const axis = hall.width >= hall.length ? "x" : "y";
        const size = axis === "x" ? "width" : "length";
        const message = cutRoom(hall, axis, hall[axis] + hall[size] - 4, "Stairs", by);
        if (!message.startsWith("Done")) return `There is no room for stairs yet: ${message}`;

        const glass = () => house.windows.filter(item => item.roomId === hall.id).reduce((total, item) => total + item.width * item.height, 0);
        for (let tries = 0; tries < 2 && glass() < hall.width * hall.length / 10; tries++) addItemSomewhere("window", hall, by);
    }

    rememberForUndo();
    const lower = house.levels[activeLevel];
    const suffix = `_f${activeLevel + 1}`;
    let bedrooms = countRooms("bedroom");
    let bathrooms = countRooms("bathroom");

    const rooms = lower.rooms.map(room => {
        const copy = { ...room, id: room.id + suffix };
        if (room.type === "living") copy.name = activeLevel === 0 ? "Family lounge" : `Lounge ${activeLevel + 1}`;
        if (room.type === "kitchen" || room.type === "bedroom") Object.assign(copy, { name: `Bedroom ${++bedrooms}`, type: "bedroom", wet: false, locked: false });
        if (room.type === "bathroom") copy.name = `Bathroom ${++bathrooms}`;
        return copy;
    });

    const copyItems = list => (lower[list] || [])
        .filter(item => item.id !== "mainDoor")
        .map(item => ({ ...item, id: item.id + suffix, roomId: item.roomId + suffix }));

    house.levels.push({
        name: FLOOR_NAMES[house.levels.length],
        rooms,
        doors: copyItems("doors"),
        windows: copyItems("windows"),
        wallOpenings: copyItems("wallOpenings"),
        areas: [],
        fixtures: (lower.fixtures || []).map(fixture => ({ ...fixture, id: fixture.id + suffix }))
    });

    activeLevel = house.levels.length - 1;
    selectionID = null;
    finishChange("Added a floor", [house.levels[activeLevel].name], by);
    return `Done! I added the ${house.levels[activeLevel].name} with the same outline and stairs in the same place. Change the rooms with Cut, Merge and Rename.`;
}

function removeFloor(by) {
    if (house.levels.length <= 1) return "The ground floor can't be removed.";

    rememberForUndo();
    const removed = house.levels.pop();
    activeLevel = house.levels.length - 1;
    selectionID = null;
    finishChange("Removed a floor", [removed.name], by);
    return `Done! I removed the ${removed.name}.`;
}

function showFloorTabs() {
    const tabs = house.levels.map((level, index) =>
        makeButton(level.name, index === activeLevel ? "tool-button active" : "tool-button", () => switchLevel(index)));

    tabs.push(makeButton("＋ Add floor", "tool-button", () => {
        const message = addFloor();
        if (!message.startsWith("Done")) showToast(message);
    }));

    if (activeLevel > 0 && activeLevel === house.levels.length - 1) {
        tabs.push(makeButton("🗑 Remove floor", "tool-button", () =>
            confirm(`Remove the ${house.levels[activeLevel].name}? You can undo this.`) && removeFloor()));
    }

    document.getElementById("floorTabs").replaceChildren(...tabs);
}

function updateEditTools() {
    if (house) showFloorTabs();
    document.getElementById("undoButton").disabled = undoStack.length === 0;

    const room = house && findRoom(selectionID);
    const mergeSelect = document.getElementById("mergeSelect");

    mergeSelect.replaceChildren(new Option("⧉ Merge with…", ""), ...(room ? mergeableNeighbours(room) : []).map(other => new Option(other.name, other.id)));
    document.getElementById("roomToolsName").textContent = !room ? "Select a room:" : room.locked ? `🔒 ${room.name}` : room.name;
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

document.getElementById("undoButton").addEventListener("click", undo);
document.getElementById("renameButton").addEventListener("click", () => runRoomTool(room => renameRoom(room, prompt("New name for this room:", room.name))));

document.getElementById("deleteRoomButton").addEventListener("click", () => runRoomTool(room =>
    confirm(`Delete ${room.name}? Its doors and windows go too. You can undo this.`) && deleteRoom(room)));

document.getElementById("mergeSelect").addEventListener("change", event => {
    const other = findRoom(event.target.value);
    if (other) runRoomTool(room => mergeRooms(room, other));
});
