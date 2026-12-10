const svg = document.getElementById("plan");
const SNAP = 0.5;
const EPSILON = 0.001;
const WALL_TOLERANCE = 0.6;
const FINGER_REACH = 20;
const OPPOSITE_WALL = { left: "right", right: "left", top: "bottom", bottom: "top" };

let selectionID = null;
let dragging = null;
let grabDistance = WALL_TOLERANCE;
let saveTimer = null;

const snap = value => Math.round(value / SNAP) * SNAP;
const getMinSize = room => MIN_SIZE[room.type] || 3;
const formatNumber = value => String(Number(value.toFixed(2)));
const svgTop = item => house.plot.length - item.y - item.length;

function saveHouse() {
    clearTimeout(saveTimer);
    cloud.replaceFields(openHouse.path, { house, history: designHistory });
}

function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveHouse, 400);
}

function overlaps(a, b) {
    return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > EPSILON &&
        Math.min(a.y + a.length, b.y + b.length) - Math.max(a.y, b.y) > EPSILON;
}

function spansOverlap(a, b) {
    return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > EPSILON;
}


function svgElement(tag, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);

    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, value);
    }

    svg.appendChild(element);
    return element;
}

function drawRect(x, y, width, height, fill) {
    return svgElement("rect", { x, y, width, height, fill, stroke: "black", "stroke-width": 0.1 });
}

function drawText(x, y, words, size = 0.8) {
    const text = svgElement("text", { x, y, "font-size": size, "text-anchor": "middle" });
    text.textContent = words;
    text.style.pointerEvents = "none";
}

function drawLine(x1, y1, x2, y2, stroke, width, extra = {}) {
    const line = svgElement("line", { x1, y1, x2, y2, stroke, "stroke-width": width, ...extra });
    line.style.pointerEvents = "none";
    return line;
}

function getSVGPoint(event) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(svg.getScreenCTM().inverse());
}

function getWallsAtPoint(room, point) {
    const top = svgTop(room);
    const insideX = point.x >= room.x - grabDistance && point.x <= room.x + room.width + grabDistance;
    const insideY = point.y >= top - grabDistance && point.y <= top + room.length + grabDistance;

    const walls = [
        ["left", Math.abs(point.x - room.x), insideY],
        ["right", Math.abs(point.x - room.x - room.width), insideY],
        ["top", Math.abs(point.y - top), insideX],
        ["bottom", Math.abs(point.y - top - room.length), insideX]
    ].filter(([, distance, inside]) => inside && distance <= grabDistance);

    walls.sort((a, b) => a[1] - b[1]);
    return walls.map(([wall]) => wall);
}

function getWallAtPoint(room, point) {
    return getWallsAtPoint(room, point)[0] || null;
}

function getCornerAtPoint(room, point) {
    const walls = getWallsAtPoint(room, point);
    const vertical = walls.find(wall => wall === "left" || wall === "right");
    const horizontal = walls.find(wall => wall === "top" || wall === "bottom");
    return vertical && horizontal ? [vertical, horizontal] : null;
}

function getEdge(room, wall) {
    return {
        left: room.x,
        right: room.x + room.width,
        bottom: room.y,
        top: room.y + room.length
    }[wall];
}

function getSpan(room, verticalWall) {
    return verticalWall ? [room.y, room.y + room.length] : [room.x, room.x + room.width];
}

function getWallGroup(room, wall) {
    const vertical = wall === "left" || wall === "right";
    const line = getEdge(room, wall);
    const onLine = (other, side) => Math.abs(getEdge(other, side) - line) < EPSILON;
    const touches = (other, group) =>
        group.some(item => spansOverlap(getSpan(other, vertical), getSpan(item, vertical)));

    const sameSide = [room];
    const otherSide = [];
    let changed = true;

    while (changed) {
        changed = false;

        for (const other of house.rooms) {
            if (sameSide.includes(other) || otherSide.includes(other)) continue;

            if (onLine(other, OPPOSITE_WALL[wall]) && touches(other, sameSide)) {
                otherSide.push(other);
                changed = true;
            } else if (onLine(other, wall) && touches(other, otherSide)) {
                sameSide.push(other);
                changed = true;
            }
        }
    }

    return { line, sameSide, otherSide };
}

function startDrag(room, wall) {
    const group = getWallGroup(room, wall);
    const rooms = [...group.sameSide, ...group.otherSide];

    if (rooms.some(item => item.locked)) return null;

    return {
        wall,
        ...group,
        originals: new Map(rooms.map(item => [
            item.id,
            { x: item.x, y: item.y, width: item.width, length: item.length }
        ]))
    };
}

function getCandidateLayout(movement, part = dragging) {
    const { wall, sameSide, otherSide, originals } = part;
    const alongX = wall === "left" || wall === "right";
    const position = alongX ? "x" : "y";
    const size = alongX ? "width" : "length";
    const outward = wall === "right" || wall === "top";
    const changes = new Map();
    const pick = id => ({ [position]: originals.get(id)[position], [size]: originals.get(id)[size] });

    for (const room of sameSide) {
        const updated = pick(room.id);
        updated[size] += movement;
        if (!outward) updated[position] -= movement;
        changes.set(room.id, updated);
    }

    for (const room of otherSide) {
        const updated = pick(room.id);
        updated[size] -= movement;
        if (outward) updated[position] += movement;
        changes.set(room.id, updated);
    }

    return changes;
}

function getBuildableBox() {
    const { width, length, setbacks } = house.plot;
    return { x: setbacks.left, y: setbacks.front, width: width - setbacks.left - setbacks.right, length: length - setbacks.front - setbacks.rear };
}

function fitsOnPlot(room) {
    const box = getBuildableBox();
    return room.x >= box.x - EPSILON &&
        room.y >= box.y - EPSILON &&
        room.x + room.width <= box.x + box.width + EPSILON &&
        room.y + room.length <= box.y + box.length + EPSILON &&
        room.width >= getMinSize(room) - EPSILON &&
        room.length >= getMinSize(room) - EPSILON;
}

function isValidLayout(changes) {
    const rooms = house.rooms.map(room => ({ ...room, ...changes.get(room.id) }));
    const clashes = rooms.some((room, i) => rooms.slice(i + 1).some(other => overlaps(room, other)));
    return rooms.every(fitsOnPlot) && !clashes;
}

function findValidMovement(requested, part = dragging) {
    const direction = part.wall === "right" || part.wall === "top" ? 1 : -1;
    let movement = (snap(part.line + requested * direction) - part.line) * direction;

    while (Math.abs(movement) > EPSILON && !isValidLayout(getCandidateLayout(movement, part))) {
        movement = Math.abs(movement) <= SNAP + EPSILON ? 0 : movement - Math.sign(movement) * SNAP;
    }

    return movement;
}

function moveWall(movement, part = dragging) {
    const changes = getCandidateLayout(movement, part);

    for (const room of [...part.sameSide, ...part.otherSide]) {
        Object.assign(room, changes.get(room.id));
    }
}

function startResize(event, room) {
    const point = getSVGPoint(event);
    const walls = getCornerAtPoint(room, point) || [getWallAtPoint(room, point)].filter(Boolean);
    const parts = walls.map(wall => startDrag(room, wall)).filter(Boolean);

    selectionID = room.id;
    dragging = parts.length ? { parts, originals: new Map(parts.flatMap(part => [...part.originals]).reverse()) } : null;

    if (dragging) {
        event.preventDefault();
        dragging.before = JSON.stringify(house);
        dragging.startX = point.x;
        dragging.startY = point.y;
        svg.setPointerCapture(event.pointerId);
    }

    render();
}

function resizeRooms(event) {
    if (!dragging) return;

    const point = getSVGPoint(event);

    for (const part of dragging.parts) {
        const movement = {
            right: point.x - dragging.startX,
            left: dragging.startX - point.x,
            top: dragging.startY - point.y,
            bottom: point.y - dragging.startY
        }[part.wall];

        moveWall(findValidMovement(movement, part), part);
    }

    render();
}

function finishEditing() {
    if (!dragging) return;

    const changes = describeRoomChanges(dragging.originals);

    if (changes.length > 0) {
        pushUndo(dragging.before);
        addHistoryEntry("Resized rooms", changes);
    }

    dragging = null;
    saveHouse();
}

function getWallPosition(item) {
    const room = house.rooms.find(other => other.id === item.roomId);
    if (!room) return null;

    const top = svgTop(room);
    const alongX = item.wall === "top" || item.wall === "bottom";
    const wallLength = alongX ? room.width : room.length;
    const width = Math.min(item.width, wallLength);
    const offset = Math.max(0, Math.min(item.offset, wallLength - width));

    const [x, y, inwardX, inwardY] = {
        top: [room.x, top, 0, 1],
        bottom: [room.x, top + room.length, 0, -1],
        left: [room.x, top, 1, 0],
        right: [room.x + room.width, top, -1, 0]
    }[item.wall];

    const startX = x + (alongX ? offset : 0);
    const startY = y + (alongX ? 0 : offset);

    return {
        room,
        width,
        inwardX,
        inwardY,
        x1: startX,
        y1: startY,
        x2: startX + (alongX ? width : 0),
        y2: startY + (alongX ? 0 : width)
    };
}

function drawDoor(door) {
    const p = getWallPosition(door);
    if (!p) return;

    const hingeAtEnd = door.hinge === "end";
    const [hingeX, hingeY] = hingeAtEnd ? [p.x2, p.y2] : [p.x1, p.y1];
    const swing = hingeAtEnd ? -1 : 1;

    const [endX, endY] = door.isOpen
        ? [hingeX + p.inwardX * p.width * swing, hingeY + p.inwardY * p.width * swing]
        : hingeAtEnd ? [p.x1, p.y1] : [p.x2, p.y2];

    drawLine(hingeX, hingeY, endX, endY, door.color || "#D69E36", 0.3, { "stroke-linecap": "round" });
    drawHandle(hingeX, hingeY, endX, endY, door, "doors");
}

function drawHandle(x1, y1, x2, y2, item, list) {
    const handle = drawLine(x1, y1, x2, y2, "transparent", 0.8);
    handle.style.pointerEvents = "stroke";
    handle.style.cursor = "pointer";
    handle.addEventListener("pointerdown", event => startItemDrag(event, item, list));
}

function drawWindow(windowData) {
    const p = getWallPosition(windowData);
    if (!p) return;

    const shiftX = p.inwardX * 0.3;
    const shiftY = p.inwardY * 0.3;

    drawLine(p.x1, p.y1, p.x2, p.y2, "#2878D0", 0.25);
    drawLine(p.x1 + shiftX, p.y1 + shiftY, p.x2 + shiftX, p.y2 + shiftY, "#2878D0", 0.25);
    drawHandle(p.x1, p.y1, p.x2, p.y2, windowData, "windows");
}

function drawArea(area) {
    const room = house.rooms.find(item => item.id === area.roomId);
    if (!room) return;

    const x = Math.max(area.x, room.x);
    const y = Math.max(area.y, room.y);
    const width = Math.min(area.x + area.width, room.x + room.width) - x;
    const length = Math.min(area.y + area.length, room.y + room.length) - y;
    if (width <= 0 || length <= 0) return;

    const rect = svgElement("rect", {
        x, y: house.plot.length - y - length, width, height: length, class: "area",
        fill: "rgba(168, 85, 247, 0.15)", stroke: "#a855f7", "stroke-width": 0.1, "stroke-dasharray": "0.3 0.2"
    });
    rect.addEventListener("pointerdown", event => {
        event.stopPropagation();
        removeArea(area);
        setTool("select");
    });

    drawText(x + width / 2, house.plot.length - y - length / 2 + 0.2, area.name, Math.min(0.6, width / Math.max(area.name.length, 1) * 1.6));
}

function drawWallOpening(opening) {
    const p = getWallPosition(opening);
    if (!p) return;

    drawLine(p.x1, p.y1, p.x2, p.y2, "white", 0.55);
    drawLine(p.x1, p.y1, p.x2, p.y2, "#2563eb", 0.08, { "stroke-dasharray": "0.25 0.2" });
}


let furniture = null;
import("./furniture.js").then(module => {
    furniture = module;
    if (house) render();
});

function drawFurniture() {
    if (!furniture) return;

    const boxes = furniture.planFurniture(house).flatMap(item => furniture.furnitureBoxes(item))
        .sort((a, b) => a.bottom + a.height - b.bottom - b.height);

    for (const box of boxes) {
        const piece = svgElement("rect", {
            x: box.x - box.width / 2, y: house.plot.length - box.y - box.length / 2, width: box.width, height: box.length,
            fill: box.color, stroke: "#334155", "stroke-width": 0.04, opacity: 0.6, class: "furniture"
        });
        piece.style.pointerEvents = "none";
    }
}

function showResizeCursor(event, rect, room) {
    if (currentTool() !== "select") return rect.style.cursor = "crosshair";

    const point = getSVGPoint(event);
    const corner = getCornerAtPoint(room, point);
    const wall = getWallAtPoint(room, point);
    const diagonal = corner && (corner.join() === "left,top" || corner.join() === "right,bottom") ? "nwse-resize" : "nesw-resize";

    rect.style.cursor = corner ? diagonal : wall === "left" || wall === "right" ? "ew-resize" : wall ? "ns-resize" : "pointer";
}

function render() {
    const { width, length, setbacks } = house.plot;

    svg.replaceChildren();
    svg.setAttribute("viewBox", `0 0 ${width} ${length}`);

    drawRect(0, 0, width, length, "none");

    const buildable = drawRect(
        setbacks.left,
        setbacks.rear,
        width - setbacks.left - setbacks.right,
        length - setbacks.front - setbacks.rear,
        "#e8f5e9"
    );
    buildable.setAttribute("stroke", "#2e7d32");
    buildable.setAttribute("stroke-dasharray", "0.4 0.3");
    buildable.addEventListener("pointerdown", startNewRoomDrag);

    drawText(width / 2, length - 0.6, `ROAD SIDE (front setback ${setbacks.front} ft)`, 0.6);

    for (const room of activeLevel > 0 ? house.levels[activeLevel - 1].rooms : []) {
        const ghost = drawRect(room.x, svgTop(room), room.width, room.length, "none");
        ghost.setAttribute("stroke", "#cbd5e1");
        ghost.setAttribute("stroke-dasharray", "0.3 0.3");
        ghost.style.pointerEvents = "none";
    }

    for (const room of house.rooms) {
        const fill = selectionID === room.id ? "orange" : room.wet ? "lightblue" : room.type === "terrace" ? "#ecfdf5" : "white";
        const rect = drawRect(room.x, svgTop(room), room.width, room.length, fill);

        rect.addEventListener("pointermove", event => showResizeCursor(event, rect, room));
        rect.addEventListener("pointerdown", event => currentTool() === "select" ? startResize(event, room) : useToolOnRoom(event, room));
    }

    drawFurniture();

    for (const room of house.rooms) {
        const top = svgTop(room);
        const centerX = room.x + room.width / 2;
        const centerY = top + room.length / 2;

        drawText(centerX, centerY - 0.7, room.name);
        if (room.locked) {
            const lock = svgElement("use", { href: "images/icons.svg#lock", x: centerX - 0.4, y: centerY - 2.1, width: 0.8, height: 0.8, class: "plan-lock" });
            lock.style.pointerEvents = "none";
        }
        drawText(centerX, centerY + 0.3, `${formatNumber(room.width)} x ${formatNumber(room.length)} ft`, 0.65);
        drawText(centerX, centerY + 1.1, `${formatNumber(room.width * room.length)} sq ft`, 0.7);
    }

    for (const area of house.areas || []) drawArea(area);

    (house.doors || []).forEach(drawDoor);
    (house.wallOpenings || []).forEach(drawWallOpening);
    (house.windows || []).forEach(drawWindow);

    updateEditTools();
    updateRulesBadge();
    if (window.update3DHouse) window.update3DHouse(house, selectionID, activeLevel);

    scheduleSave();
}

svg.style.touchAction = "none";
svg.addEventListener("pointerdown", event => {
    grabDistance = event.pointerType === "touch" ? Math.max(WALL_TOLERANCE, FINGER_REACH / svg.getScreenCTM().a) : WALL_TOLERANCE;
}, true);
svg.addEventListener("pointermove", event => itemDrag ? moveItem(event) : toolDrag ? updateToolDrag(event) : resizeRooms(event));
svg.addEventListener("pointerup", event => finishItemDrag() || finishToolDrag(event) || finishEditing());
svg.addEventListener("pointercancel", event => finishItemDrag() || finishToolDrag(event) || finishEditing());

window.addEventListener("nirman:3d-select", event => {
    if (event.detail?.type !== "room" || !house) return;

    selectionID = event.detail.id;
    render();
});

const sortedJson = value => JSON.stringify(value, (key, item) =>
    item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort()) : item);

async function offerFreshStart(saved) {
    const address = new URL(location.href);
    if (!address.searchParams.has("fresh")) return null;

    address.searchParams.delete("fresh");
    history.replaceState(null, "", address);

    const original = prepareHouse(await loadDesignHouse(openHouse.design));
    if (sortedJson(original) === sortedJson(prepareHouse(saved))) return null;

    return confirm("You changed this house before.\n\nOK: start again from the house you just saw.\nCancel: keep your earlier changes.") ? original : null;
}

function loadHouse() {
    cloud.watchDoc(openHouse.path, async (data, mine) => {
        if (mine || dragging) return;

        const fresh = data?.house && !house && await offerFreshStart(data.house);
        if (fresh) {
            house = fresh;
            designHistory = [];
            window.nirmanHouse = house;
            render();
            saveHouse();
            return;
        }

        if (data?.house) {
            house = prepareHouse(data.house);
            designHistory = data.history || [];
        } else if (!house) {
            house = prepareHouse(await loadDesignHouse(openHouse.design));
            saveHouse();
        } else {
            return;
        }

        window.nirmanHouse = house;
        render();
        clearTimeout(saveTimer);
    });
}
