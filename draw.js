const svg = document.getElementById("plan");
const SNAP = 0.5;
const EPSILON = 0.001;
const WALL_TOLERANCE = 0.6;
const OPPOSITE_WALL = { left: "right", right: "left", top: "bottom", bottom: "top" };

let selectionID = null;
let dragging = null;
let saveTimer = null;

const snap = value => Math.round(value / SNAP) * SNAP;
const getMinSize = room => MIN_SIZE[room.type] || 3;
const formatNumber = value => String(Number(value.toFixed(2)));
const svgTop = item => house.plot.length - item.y - item.length;

function saveHouse() {
    clearTimeout(saveTimer);
    cloud.saveDoc(openHouse.path, { house, history: designHistory });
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

function roomsTouch(a, b) {
    const touchX = Math.abs(a.x + a.width - b.x) < EPSILON || Math.abs(b.x + b.width - a.x) < EPSILON;
    const touchY = Math.abs(a.y + a.length - b.y) < EPSILON || Math.abs(b.y + b.length - a.y) < EPSILON;

    return (touchX && spansOverlap(getSpan(a, true), getSpan(b, true))) ||
        (touchY && spansOverlap(getSpan(a, false), getSpan(b, false)));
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

function getWallAtPoint(room, point) {
    const top = svgTop(room);
    const insideX = point.x >= room.x && point.x <= room.x + room.width;
    const insideY = point.y >= top && point.y <= top + room.length;

    const walls = [
        ["left", Math.abs(point.x - room.x), insideY],
        ["right", Math.abs(point.x - room.x - room.width), insideY],
        ["top", Math.abs(point.y - top), insideX],
        ["bottom", Math.abs(point.y - top - room.length), insideX]
    ].filter(([, distance, inside]) => inside && distance <= WALL_TOLERANCE);

    walls.sort((a, b) => a[1] - b[1]);
    return walls.length ? walls[0][0] : null;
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

function getCandidateLayout(movement) {
    const { wall, sameSide, otherSide, originals } = dragging;
    const alongX = wall === "left" || wall === "right";
    const position = alongX ? "x" : "y";
    const size = alongX ? "width" : "length";
    const outward = wall === "right" || wall === "top";
    const changes = new Map();

    for (const room of sameSide) {
        const updated = { ...originals.get(room.id) };
        updated[size] += movement;
        if (!outward) updated[position] -= movement;
        changes.set(room.id, updated);
    }

    for (const room of otherSide) {
        const updated = { ...originals.get(room.id) };
        updated[size] -= movement;
        if (outward) updated[position] += movement;
        changes.set(room.id, updated);
    }

    return changes;
}

function isValidLayout(changes) {
    const { width, length, setbacks } = house.plot;
    const rooms = house.rooms.map(room => ({ ...room, ...changes.get(room.id) }));

    const insidePlot = rooms.every(room =>
        room.x >= setbacks.left - EPSILON &&
        room.y >= setbacks.front - EPSILON &&
        room.x + room.width <= width - setbacks.right + EPSILON &&
        room.y + room.length <= length - setbacks.rear + EPSILON &&
        room.width >= getMinSize(room) - EPSILON &&
        room.length >= getMinSize(room) - EPSILON
    );

    const clashes = rooms.some((room, i) =>
        rooms.slice(i + 1).some(other => overlaps(room, other)) ||
        (house.fixtures || []).some(fixture => overlaps(room, fixture))
    );

    return insidePlot && !clashes;
}

function findValidMovement(requested) {
    const direction = dragging.wall === "right" || dragging.wall === "top" ? 1 : -1;
    let movement = (snap(dragging.line + requested * direction) - dragging.line) * direction;

    while (Math.abs(movement) > EPSILON && !isValidLayout(getCandidateLayout(movement))) {
        movement = Math.abs(movement) <= SNAP + EPSILON ? 0 : movement - Math.sign(movement) * SNAP;
    }

    return movement;
}

function moveWall(movement) {
    const changes = getCandidateLayout(movement);

    for (const room of [...dragging.sameSide, ...dragging.otherSide]) {
        Object.assign(room, changes.get(room.id));
    }
}

function startResize(event, room) {
    const point = getSVGPoint(event);
    const wall = getWallAtPoint(room, point);

    selectionID = room.id;
    dragging = wall ? startDrag(room, wall) : null;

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
    const movement = {
        right: point.x - dragging.startX,
        left: dragging.startX - point.x,
        top: dragging.startY - point.y,
        bottom: point.y - dragging.startY
    }[dragging.wall];

    moveWall(findValidMovement(movement));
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
    });

    drawText(x + width / 2, house.plot.length - y - length / 2 + 0.2, area.name, Math.min(0.6, width / Math.max(area.name.length, 1) * 1.6));
}

function drawWallOpening(opening) {
    const p = getWallPosition(opening);
    if (!p) return;

    drawLine(p.x1, p.y1, p.x2, p.y2, "white", 0.55);
    drawLine(p.x1, p.y1, p.x2, p.y2, "#2563eb", 0.08, { "stroke-dasharray": "0.25 0.2" });
}

function getRulesResults() {
    const plot = house.plot;
    const roomArea = getTotalRoomArea(house);
    const coverageLimit = getCoverageLimit(house);
    const tooSmall = house.rooms.filter(room =>
        Math.min(room.width, room.length) < getMinSize(room) - EPSILON
    );

    const results = [
        { ok: true, text: `Plot ${plot.width} × ${plot.length} ft = ${formatNumber(plot.width * plot.length)} sq ft` },
        { ok: true, text: `Buildable area inside setbacks: ${formatNumber(getPlayableArea(house))} sq ft` },
        {
            ok: roomArea <= coverageLimit + EPSILON,
            text: `Room area ${formatNumber(roomArea)} sq ft of ${formatNumber(coverageLimit)} sq ft allowed (${plot.coveragePercent}% ground coverage)`
        },
        {
            ok: tooSmall.length === 0,
            text: tooSmall.length === 0
                ? "All rooms meet the minimum size"
                : `Too small: ${tooSmall.map(room => room.name).join(", ")}`
        }
    ];

    const shafts = (house.fixtures || []).filter(fixture => fixture.type === "shaft");

    for (const room of house.rooms.filter(item => item.wet && shafts.length > 0)) {
        const ok = shafts.some(shaft => roomsTouch(room, shaft));

        results.push({
            ok,
            text: ok
                ? `${room.name} touches the plumbing shaft`
                : `${room.name} no longer touches the plumbing shaft (pipes would need a long run)`
        });
    }

    return results;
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

    drawText(width / 2, length - 0.6, `ROAD SIDE (front setback ${setbacks.front} ft)`, 0.6);

    for (const room of house.rooms) {
        const top = svgTop(room);
        const fill = selectionID === room.id ? "orange" : room.wet ? "lightblue" : "white";
        const rect = drawRect(room.x, top, room.width, room.length, fill);

        rect.style.cursor = "crosshair";
        rect.addEventListener("pointerdown", event => tool === "select" ? startResize(event, room) : useToolOnRoom(event, room));

        const centerX = room.x + room.width / 2;
        const centerY = top + room.length / 2;

        drawText(centerX, centerY - 0.7, room.locked ? `🔒 ${room.name}` : room.name);
        drawText(centerX, centerY + 0.3, `${formatNumber(room.width)} x ${formatNumber(room.length)} ft`, 0.65);
        drawText(centerX, centerY + 1.1, `${formatNumber(room.width * room.length)} sq ft`, 0.7);
    }

    for (const area of house.areas || []) drawArea(area);

    for (const fixture of house.fixtures || []) {
        const top = svgTop(fixture);
        drawRect(fixture.x, top, fixture.width, fixture.length, "#9e9e9e").style.pointerEvents = "none";
        drawText(fixture.x + fixture.width / 2, top + fixture.length / 2 + 0.2, "🔒 Shaft", 0.5);
    }

    (house.doors || []).forEach(drawDoor);
    (house.wallOpenings || []).forEach(drawWallOpening);
    (house.windows || []).forEach(drawWindow);

    updateEditTools();
    if (window.update3DHouse) window.update3DHouse(house, selectionID);

    scheduleSave();
}

svg.style.touchAction = "none";
svg.addEventListener("pointermove", event => itemDrag ? moveItem(event) : toolDrag ? updateToolDrag(event) : resizeRooms(event));
svg.addEventListener("pointerup", event => finishItemDrag() || finishToolDrag(event) || finishEditing());
svg.addEventListener("pointercancel", event => finishItemDrag() || finishToolDrag(event) || finishEditing());

window.addEventListener("nirman:3d-select", event => {
    if (event.detail?.type !== "room" || !house) return;

    selectionID = event.detail.id;
    render();
});

function loadHouse() {
    cloud.watchDoc(openHouse.path, async (data, mine) => {
        if (mine || dragging) return;

        if (data?.house) {
            house = data.house;
            designHistory = data.history || [];
        } else if (!house) {
            house = await loadDesignHouse(openHouse.design);
            saveHouse();
        } else {
            return;
        }

        window.nirmanHouse = house;
        render();
        clearTimeout(saveTimer);
    });
}
