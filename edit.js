const ITEM_LISTS = ["doors", "windows", "wallOpenings"];
const NEW_ITEM = {
    door: { width: 3, hinge: "start", isOpen: true, color: "#2878D0" },
    window: { width: 4, height: 4, sillHeight: 3 }
};
const TOOL_HINTS = {
    select: "Drag a wall to resize rooms. Drag a door or window to move it. Click a room to select it.",
    door: "Click on the wall of a room where the new door should go.",
    window: "Click on the wall of a room where the new window should go.",
    remove: "Click on a door or window to remove it."
};

let tool = "select";
let undoStack = [];
let itemDrag = null;

const wallLength = (room, wall) => wall === "top" || wall === "bottom" ? room.width : room.length;
const findRoom = id => house.rooms.find(room => room.id === id);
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

    house = JSON.parse(undoStack.pop());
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

function splitRoom(room, by) {
    if (room.locked) return lockedMessage(room);

    const alongX = room.width >= room.length;
    const size = alongX ? "width" : "length";
    const position = alongX ? "x" : "y";
    const firstPart = snap(room[size] / 2);
    const min = getMinSize(room);

    if (firstPart < min || room[size] - firstPart < min) {
        return `${room.name} is too small to split: both parts must be at least ${min} ft.`;
    }

    rememberForUndo();
    house.doors = house.doors || [];
    const saved = rememberItems([room.id]);
    const part = {
        ...room,
        id: `room${Date.now()}`,
        name: `New ${room.type === "living" ? "room" : room.type}`,
        [position]: room[position] + firstPart,
        [size]: room[size] - firstPart
    };

    room[size] = firstPart;
    house.rooms.push(part);
    moveItemsTo(saved, [room, part]);

    const doorWall = alongX ? "left" : "bottom";
    house.doors.push({ id: `door${Date.now()}`, roomId: part.id, wall: doorWall, offset: 1, ...NEW_ITEM.door, width: Math.min(3, wallLength(part, doorWall) - 1) });

    selectionID = part.id;
    finishChange("Split a room", [`${room.name} → ${room.name} + ${part.name}`], by);
    return `Done! I split ${room.name} into two rooms with a door between them. The new one is called "${part.name}": you can rename it.`;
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

    selectionID = room.id;
    finishChange("Merged rooms", [`${room.name} + ${other.name}`], by);
    return `Done! ${other.name} is now part of ${room.name} (${describeSize(room.width, room.length)} ft).`;
}

function deleteRoom(room, by) {
    if (room.locked) return lockedMessage(room);

    rememberForUndo();
    house.rooms = house.rooms.filter(item => item !== room);
    ITEM_LISTS.forEach(list => house[list] = (house[list] || []).filter(item => item.roomId !== room.id));

    selectionID = null;
    finishChange("Deleted a room", [room.name], by);
    return `Done! I removed ${room.name}. Its space is open now.`;
}

function renameRoom(room, name, by) {
    if (!name || !name.trim()) return "What should the new name be?";

    rememberForUndo();
    const oldName = room.name;
    room.name = name.trim();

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

    if (tool === "remove") return showToast("Click on a door or window to remove it.");
    if (!wall) return showToast(`Click on a wall (the edge) of ${room.name}, not the middle.`);

    const alongX = wall === "top" || wall === "bottom";
    const along = alongX ? point.x - room.x : point.y - svgTop(room);
    const message = addItem(tool, room, wall, along - NEW_ITEM[tool].width / 2);

    if (!message.startsWith("Done")) showToast(message);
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

function updateEditTools() {
    document.getElementById("undoButton").disabled = undoStack.length === 0;

    const room = house && findRoom(selectionID);
    const mergeSelect = document.getElementById("mergeSelect");

    mergeSelect.replaceChildren(new Option("⧉ Merge with…", ""), ...(room ? mergeableNeighbours(room) : []).map(other => new Option(other.name, other.id)));
    document.getElementById("roomToolsName").textContent = !room ? "Select a room:" : room.locked ? `🔒 ${room.name}` : room.name;
    document.getElementById("renameButton").disabled = !room;
    ["splitButton", "deleteRoomButton", "mergeSelect"].forEach(id => document.getElementById(id).disabled = !room || room.locked);
}

function runRoomTool(action) {
    const room = findRoom(selectionID);
    if (!room) return;

    const message = action(room);
    if (message && !message.startsWith("Done")) showToast(message);
}

document.querySelectorAll("[data-tool]").forEach(button => button.addEventListener("click", () => setTool(button.dataset.tool)));

document.getElementById("undoButton").addEventListener("click", undo);
document.getElementById("splitButton").addEventListener("click", () => runRoomTool(room => splitRoom(room)));
document.getElementById("renameButton").addEventListener("click", () => runRoomTool(room => renameRoom(room, prompt("New name for this room:", room.name))));

document.getElementById("deleteRoomButton").addEventListener("click", () => runRoomTool(room =>
    confirm(`Delete ${room.name}? Its doors and windows go too. You can undo this.`) && deleteRoom(room)));

document.getElementById("mergeSelect").addEventListener("change", event => {
    const other = findRoom(event.target.value);
    if (other) runRoomTool(room => mergeRooms(room, other));
});
