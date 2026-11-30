const svg = document.getElementById("plan");
const roomRows = document.getElementById("roomRows");
const totalRoomArea = document.getElementById("totalRoomArea");

let selectionID = null;
let dragging = null;
let windowDragging = null;
let selectedWindow = null;

const MIN_ROOM_SIZE = 3;

// Smallest width/length allowed for each room type, in feet.
// Illustrative numbers for the demo: replace them with the real rules
// our architects give us for Bengaluru and Vadodara.
const MIN_SIZE_BY_TYPE = {
    living: 8,
    bedroom: 7,
    kitchen: 5,
    bathroom: 4,
    passage: 3
};

// Walls snap to half a foot (6 inches) so sizes stay clean, like 9.5 ft.
const SNAP_STEP = 0.5;

const MIN_WINDOW_WIDTH = 1;
const MIN_WINDOW_HEIGHT = 0.3;
const MAX_WALL_HEIGHT = 10;
const WALL_TOLERANCE = 0.6;
const EPSILON = 0.001;

// ==========================================
// AUTO SAVE VARIABLES
// ==========================================

// Every project and design saves its own copy (see getOpenHouse in common.js).
const STORAGE_KEY = openHouse.storageKey;

let originalHouse = null;
let autosaveTimer = null;
let autosaveEnabled = false;

// ==========================================
// AUTO SAVE FUNCTIONS
// ==========================================

function cloneHouse(data) {
    return JSON.parse(JSON.stringify(data));
}

function snapToGrid(value) {
    return Math.round(value / SNAP_STEP) * SNAP_STEP;
}

// Snap the EDGES (not x and width separately), so two rooms that
// touch before snapping still touch after it.
function snapRoomsToGrid(rooms) {
    for (const room of rooms) {
        const left = snapToGrid(room.x);
        const right = snapToGrid(room.x + room.width);
        const front = snapToGrid(room.y);
        const rear = snapToGrid(room.y + room.length);

        room.x = left;
        room.width = right - left;
        room.y = front;
        room.length = rear - front;
    }
}

function getMinSize(room) {
    return MIN_SIZE_BY_TYPE[room.type] || MIN_ROOM_SIZE;
}

// Fixtures with a real area (the plumbing shaft) are fixed obstacles.
function getSolidFixtures() {
    return (house.fixtures || []).filter(
        fixture => fixture.width > 0 && fixture.length > 0
    );
}

function rectanglesOverlap(a, b) {
    const overlapX =
        Math.min(a.x + a.width, b.x + b.width) -
        Math.max(a.x, b.x);

    const overlapY =
        Math.min(a.y + a.length, b.y + b.length) -
        Math.max(a.y, b.y);

    return overlapX > EPSILON && overlapY > EPSILON;
}

// Message under the 2D plan, e.g. "Bathroom is locked by the architect".
function showPlanMessage(message, color = "#666") {
    planMessage.textContent = message;
    planMessage.style.color = color;
}

function updateSaveStatus(message, color = "#666") {
    saveStatus.textContent = message;
    saveStatus.style.color = color;
}

function saveHouse() {
    if (!house || !autosaveEnabled) return;

    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(house)
        );

        updateSaveStatus(
            "All changes saved",
            "green"
        );
    } catch (error) {
        console.error("Unable to save house:", error);

        updateSaveStatus(
            "Unable to save changes",
            "red"
        );
    }
}

function scheduleAutoSave() {
    if (!autosaveEnabled) return;

    updateSaveStatus(
        "Saving changes...",
        "#b7791f"
    );

    clearTimeout(autosaveTimer);

    autosaveTimer = setTimeout(() => {
        saveHouse();
    }, 400);
}

function loadSavedHouse(originalData) {
    try {
        const savedData = localStorage.getItem(STORAGE_KEY);

        if (!savedData) {
            return cloneHouse(originalData);
        }

        const parsedData = JSON.parse(savedData);

        if (
            !parsedData ||
            !parsedData.plot ||
            !Array.isArray(parsedData.rooms)
        ) {
            throw new Error("Invalid saved house data");
        }

        // Migrate older browser-saved designs so new passage data
        // from the original model is not lost when localStorage is restored.
        parsedData.wallOpenings = Array.isArray(parsedData.wallOpenings)
            ? parsedData.wallOpenings
            : cloneHouse(originalData.wallOpenings || []);

        parsedData.doors = Array.isArray(parsedData.doors)
            ? parsedData.doors
            : [];

        for (const defaultDoor of originalData.doors || []) {
            const savedDoor = parsedData.doors.find(
                door => door.id === defaultDoor.id
            );

            if (!savedDoor) {
                parsedData.doors.push(cloneHouse(defaultDoor));
            }
        }

        const oldBedroomDoor = parsedData.doors.find(
            door => door.id === "bed1Door"
        );

        if (oldBedroomDoor && oldBedroomDoor.wall === "top") {
            oldBedroomDoor.wall = "bottom";
            oldBedroomDoor.offset = 3;
        }

        for (const doorId of [
            "bed1Door",
            "bed1PassageDoor",
            "bed2Door",
            "kitchenDoor",
            "bath1Door"
        ]) {
            const door = parsedData.doors.find(
                item => item.id === doorId
            );
            if (door) door.isOpen = true;
        }

        // Older saves have no fixtures (plumbing shaft); take them from
        // the original model, because only the architect places them.
        parsedData.fixtures = Array.isArray(parsedData.fixtures)
            ? parsedData.fixtures
            : cloneHouse(originalData.fixtures || []);

        // Locked rooms come from the architect's original model.
        for (const room of parsedData.rooms) {
            const originalRoom = (originalData.rooms || []).find(
                item => item.id === room.id
            );

            if (originalRoom) {
                room.locked = Boolean(originalRoom.locked);
            }
        }

        snapRoomsToGrid(parsedData.rooms);

        updateSaveStatus(
            "Previous design restored",
            "green"
        );

        return parsedData;

    } catch (error) {
        console.error("Unable to load saved house:", error);

        localStorage.removeItem(STORAGE_KEY);

        updateSaveStatus(
            "Starting with original plan",
            "#666"
        );

        return cloneHouse(originalData);
    }
}

// ==========================================
// RESET BUTTON
// ==========================================

const planControls = document.createElement("div");

planControls.style.cssText = `
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 12px;
    font-family: Arial, sans-serif;
`;

const saveStatus = document.createElement("span");

saveStatus.textContent = "Loading design...";

saveStatus.style.cssText = `
    font-size: 13px;
    color: #666;
`;

const resetButton = document.createElement("button");

resetButton.textContent = "Reset to Original Plan";

resetButton.style.cssText = `
    padding: 9px 14px;
    border: none;
    border-radius: 6px;
    background: #dc3545;
    color: white;
    font-size: 13px;
    cursor: pointer;
`;

resetButton.addEventListener("click", () => {
    if (!originalHouse) return;

    const confirmed = confirm(
        "Are you sure you want to reset your design? All saved changes will be lost."
    );

    if (!confirmed) return;

    clearTimeout(autosaveTimer);

    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
        console.error("Unable to clear saved design:", error);
    }

    // Temporarily disable auto-save during reset.
    autosaveEnabled = false;

    house = cloneHouse(originalHouse);

    window.nirmanHouse = house;
    refreshOpeningRoomOptions();

    selectionID = null;
    selectedWindow = null;
    dragging = null;
    windowDragging = null;

    render();

    // Re-enable auto-save for future edits.
    autosaveEnabled = true;

    addHistoryEntry("Reset to the original plan");

    updateSaveStatus(
        "Original plan restored",
        "green"
    );
});

planControls.append(saveStatus, resetButton);

const planMessage = document.createElement("p");

planMessage.style.cssText = `
    min-height: 18px;
    margin: 8px 0 0;
    font-size: 13px;
    font-family: Arial, sans-serif;
`;

planMessage.textContent =
    "Drag a wall to resize rooms. Click inside a room to select it.";


const roomEditor = document.createElement("div");
roomEditor.style.cssText = `
    margin-top:12px; padding:12px; border:1px solid #ccc;
    border-radius:8px; font-family:Arial,sans-serif;
`;
const roomEditorTitle = document.createElement("strong");
roomEditorTitle.textContent = "Room Properties (2D / 3D)";
const roomEditorDescription = document.createElement("p");
roomEditorDescription.textContent =
    "Click a room in the 2D plan (or its floor in 3D) to edit its dimensions.";
roomEditorDescription.style.cssText =
    "font-size:13px; color:#666; margin:6px 0 12px;";
const roomEditorFields = document.createElement("div");
roomEditorFields.style.cssText =
    "display:flex; flex-wrap:wrap; gap:12px;";
function makeRoomDimensionInput(labelText) {
    const label = document.createElement("label");
    label.style.cssText =
        "display:flex; flex-direction:column; gap:5px; font-size:13px;";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const input = document.createElement("input");
    input.type = "number";
    input.step = String(SNAP_STEP);
    input.min = String(MIN_ROOM_SIZE);
    input.disabled = true;
    input.style.cssText =
        "width:110px; padding:7px; border:1px solid #aaa; border-radius:5px;";
    label.append(caption, input);
    return input;
}
const roomWidthInput = makeRoomDimensionInput("Width (ft)");
const roomLengthInput = makeRoomDimensionInput("Length (ft)");
roomEditorFields.append(
    roomWidthInput.parentElement,
    roomLengthInput.parentElement
);
const roomEditorMessage = document.createElement("p");
roomEditorMessage.style.cssText =
    "font-size:12px; color:#666; margin:10px 0 0;";
roomEditor.append(
    roomEditorTitle,
    roomEditorDescription,
    roomEditorFields,
    roomEditorMessage
);

let selectedRoomForEditing = null;

function updateRoomEditor() {
    if (!selectedRoomForEditing) {
        roomEditorDescription.textContent =
            "Click a room in the 2D plan (or its floor in 3D) to edit its dimensions.";
        roomWidthInput.disabled = true;
        roomLengthInput.disabled = true;
        roomEditorMessage.textContent = "";
        return;
    }

    const room = house.rooms.find(
        item => item.id === selectedRoomForEditing
    );
    if (!room) {
        selectedRoomForEditing = null;
        updateRoomEditor();
        return;
    }

    roomEditorDescription.textContent =
        `${room.name} — ${formatNumber(room.width * room.length)} sq ft` +
        (room.locked ? " (locked by the architect)" : "");
    roomWidthInput.disabled = Boolean(room.locked);
    roomLengthInput.disabled = Boolean(room.locked);
    roomWidthInput.min = String(getMinSize(room));
    roomLengthInput.min = String(getMinSize(room));
    roomWidthInput.value = Number(room.width).toFixed(2);
    roomLengthInput.value = Number(room.length).toFixed(2);
}

function applyRoomDimensions() {
    if (!selectedRoomForEditing) return;

    const room = house.rooms.find(
        item => item.id === selectedRoomForEditing
    );
    if (!room) return;

    if (room.locked) {
        roomEditorMessage.textContent =
            `${room.name} is locked by the architect.`;
        roomEditorMessage.style.color = "#b91c1c";
        updateRoomEditor();
        return;
    }

    const width = snapToGrid(Number(roomWidthInput.value));
    const length = snapToGrid(Number(roomLengthInput.value));
    const setbacks = house.plot.setbacks;
    const minSize = getMinSize(room);

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(length) ||
        width < minSize ||
        length < minSize ||
        room.x < setbacks.left - EPSILON ||
        room.y < setbacks.front - EPSILON ||
        room.x + width > house.plot.width - setbacks.right + EPSILON ||
        room.y + length > house.plot.length - setbacks.rear + EPSILON
    ) {
        roomEditorMessage.textContent =
            `Invalid dimensions. The room must stay inside the setbacks and be at least ${minSize} ft in each direction.`;
        roomEditorMessage.style.color = "#b91c1c";
        updateRoomEditor();
        return;
    }

    const candidate = { ...room, width, length };
    const overlaps =
        house.rooms.some(
            other => other.id !== room.id && rectanglesOverlap(candidate, other)
        ) ||
        getSolidFixtures().some(
            fixture => rectanglesOverlap(candidate, fixture)
        );

    if (overlaps) {
        roomEditorMessage.textContent =
            "These dimensions overlap another room or the plumbing shaft. Tip: drag the shared wall in the 2D plan to resize both rooms together.";
        roomEditorMessage.style.color = "#b91c1c";
        updateRoomEditor();
        return;
    }

    addHistoryEntry("Changed room size", [
        `${room.name}: ${describeSize(room.width, room.length)} → ` +
        `${describeSize(width, length)} ft`
    ]);

    room.width = width;
    room.length = length;
    roomEditorMessage.textContent = "Room dimensions updated.";
    roomEditorMessage.style.color = "#166534";
    render();
}

roomWidthInput.addEventListener("change", applyRoomDimensions);
roomLengthInput.addEventListener("change", applyRoomDimensions);

window.addEventListener("nirman:3d-select", event => {
    const selection = event.detail;
    if (!selection || selection.type !== "room" || !house) return;
    selectedRoomForEditing = selection.id;
    selectionID = selection.id;
    updateRoomEditor();
    render();
});

// ==========================================
// WINDOW EDITOR
// ==========================================

const windowEditor = document.createElement("div");

windowEditor.style.cssText = `
    margin-top: 12px;
    padding: 12px;
    border: 1px solid #cccccc;
    border-radius: 8px;
    font-family: Arial, sans-serif;
`;

const windowEditorTitle = document.createElement("strong");

windowEditorTitle.textContent = "Window Properties";

const windowEditorDescription = document.createElement("p");

windowEditorDescription.textContent =
    "Select a window in the 2D plan to edit its dimensions.";

windowEditorDescription.style.cssText =
    "font-size: 13px; color: #666; margin: 6px 0 12px;";

const windowEditorFields = document.createElement("div");

windowEditorFields.style.cssText = `
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
`;

function createWindowInput(labelText) {
    const wrapper = document.createElement("label");

    wrapper.style.cssText = `
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 13px;
    `;

    const label = document.createElement("span");
    label.textContent = labelText;

    const input = document.createElement("input");

    input.type = "number";
    input.step = "0.1";

    input.style.cssText = `
        width: 110px;
        padding: 7px;
        border: 1px solid #aaa;
        border-radius: 5px;
    `;

    input.disabled = true;

    wrapper.append(label, input);

    return input;
}

const windowHeightInput = createWindowInput("Window height (ft)");
const sillHeightInput = createWindowInput("Sill height (ft)");

windowEditorFields.append(
    windowHeightInput.parentElement,
    sillHeightInput.parentElement
);

const windowEditorMessage = document.createElement("p");

windowEditorMessage.style.cssText = `
    font-size: 12px;
    color: #666;
    margin: 10px 0 0;
`;

windowEditor.append(
    windowEditorTitle,
    windowEditorDescription,
    windowEditorFields,
    windowEditorMessage
);


const wallOpeningEditor = document.createElement("div");
wallOpeningEditor.style.cssText = `
    margin-top: 12px;
    padding: 12px;
    border: 1px solid #cccccc;
    border-radius: 8px;
    font-family: Arial, sans-serif;
`;

const wallOpeningTitle = document.createElement("strong");
wallOpeningTitle.textContent = "Open Wall / Create Passage";

const wallOpeningDescription = document.createElement("p");
wallOpeningDescription.textContent =
    "Choose a room wall and define how much wall to open. Opening area is width × height.";
wallOpeningDescription.style.cssText =
    "font-size: 13px; color: #666; margin: 6px 0 12px;";

const wallOpeningFields = document.createElement("div");
wallOpeningFields.style.cssText =
    "display:flex; flex-wrap:wrap; gap:12px; align-items:end;";

function makeOpeningField(labelText, type = "number") {
    const label = document.createElement("label");
    label.style.cssText =
        "display:flex; flex-direction:column; gap:5px; font-size:13px;";
    const caption = document.createElement("span");
    caption.textContent = labelText;
    const input = document.createElement(type === "select" ? "select" : "input");
    if (type !== "select") {
        input.type = "number";
        input.step = "0.1";
        input.min = "0";
    }
    input.style.cssText =
        "width:110px; padding:7px; border:1px solid #aaa; border-radius:5px;";
    label.append(caption, input);
    return input;
}

const openingRoomSelect = makeOpeningField("Room", "select");
const openingWallSelect = makeOpeningField("Wall", "select");
const openingWidthInput = makeOpeningField("Opening width (ft)");
const openingHeightInput = makeOpeningField("Opening height (ft)");
const openingOffsetInput = makeOpeningField("Offset from wall start (ft)");
openingWidthInput.value = "3";
openingHeightInput.value = "7";
openingOffsetInput.value = "0";

for (const [value, label] of [
    ["top", "Top"], ["bottom", "Bottom"],
    ["left", "Left"], ["right", "Right"]
]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    openingWallSelect.appendChild(option);
}

const addOpeningButton = document.createElement("button");
addOpeningButton.textContent = "Add Open Passage";
addOpeningButton.style.cssText =
    "padding:8px 12px; border:0; border-radius:5px; background:#2563eb; color:white; cursor:pointer;";

const openingAreaText = document.createElement("p");
openingAreaText.style.cssText =
    "font-size:13px; margin:10px 0 0; font-weight:600;";
openingAreaText.textContent = "Wall area removed: 0 sq ft";

const openingMessage = document.createElement("p");
openingMessage.style.cssText =
    "font-size:12px; color:#666; margin:6px 0 0;";

wallOpeningFields.append(
    openingRoomSelect,
    openingWallSelect,
    openingWidthInput,
    openingHeightInput,
    openingOffsetInput,
    addOpeningButton
);

wallOpeningEditor.append(
    wallOpeningTitle,
    wallOpeningDescription,
    wallOpeningFields,
    openingAreaText,
    openingMessage
);

function updateOpeningAreaPreview() {
    const width = Number(openingWidthInput.value) || 0;
    const height = Number(openingHeightInput.value) || 0;
    openingAreaText.textContent =
        `Wall area removed: ${formatNumber(width * height)} sq ft`;
}

openingWidthInput.addEventListener("input", updateOpeningAreaPreview);
openingHeightInput.addEventListener("input", updateOpeningAreaPreview);

function refreshOpeningRoomOptions() {
    const previous = openingRoomSelect.value;
    openingRoomSelect.replaceChildren();

    for (const room of house.rooms || []) {
        const option = document.createElement("option");
        option.value = room.id;
        option.textContent = room.name;
        openingRoomSelect.appendChild(option);
    }

    if ([...openingRoomSelect.options].some(option => option.value === previous)) {
        openingRoomSelect.value = previous;
    }
}

function getOpeningWallLength(room, wall) {
    return wall === "top" || wall === "bottom"
        ? room.width
        : room.length;
}

addOpeningButton.addEventListener("click", () => {
    if (!house) return;

    const room = house.rooms.find(
        item => item.id === openingRoomSelect.value
    );

    if (!room) return;

    const wall = openingWallSelect.value;
    const wallLength = getOpeningWallLength(room, wall);
    const width = Number(openingWidthInput.value);
    const height = Number(openingHeightInput.value);
    const offset = Number(openingOffsetInput.value);

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        !Number.isFinite(offset) ||
        width <= 0 ||
        height <= 0 ||
        offset < 0 ||
        offset + width > wallLength + EPSILON ||
        height > MAX_WALL_HEIGHT
    ) {
        openingMessage.textContent =
            `Invalid opening. Keep it within the ${formatNumber(wallLength)} ft wall and below ${MAX_WALL_HEIGHT} ft high.`;
        openingMessage.style.color = "#b91c1c";
        return;
    }

    house.wallOpenings = house.wallOpenings || [];

    const newOpening = {
        id: `opening_${Date.now()}`,
        roomId: room.id,
        wall,
        offset,
        width,
        height
    };

    const overlapsExisting = [
        ...(house.wallOpenings || []),
        ...(house.doors || []),
        ...(house.windows || [])
    ].some(existing => {
        if (existing.roomId !== room.id || existing.wall !== wall) return false;
        const a1 = offset;
        const a2 = offset + width;
        const b1 = Number(existing.offset);
        const b2 = b1 + Number(existing.width);
        return a1 < b2 - EPSILON && b1 < a2 - EPSILON;
    });

    if (overlapsExisting) {
        openingMessage.textContent =
            "This opening overlaps an existing door, window, or wall opening.";
        openingMessage.style.color = "#b91c1c";
        return;
    }

    house.wallOpenings.push(newOpening);

    addHistoryEntry("Opened a wall", [
        `${room.name} (${wall} wall): ${formatNumber(width)} × ` +
        `${formatNumber(height)} ft opening`
    ]);
    openingMessage.textContent =
        `Added opening in ${room.name}. Removed area: ${formatNumber(width * height)} sq ft. This is a design preview; get structural approval before real construction.`;
    openingMessage.style.color = "#166534";
    render();
});


if (svg.parentElement) {
    svg.insertAdjacentElement("afterend", planMessage);
    planMessage.insertAdjacentElement("afterend", roomEditor);
    roomEditor.insertAdjacentElement("afterend", windowEditor);
    windowEditor.insertAdjacentElement("afterend", wallOpeningEditor);
    wallOpeningEditor.insertAdjacentElement("afterend", planControls);
}

// ==========================================
// WINDOW EDITOR UPDATE
// ==========================================

function updateWindowEditor() {
    if (!selectedWindow) {
        windowEditorDescription.textContent =
            "Select a window in the 2D plan to edit its dimensions.";

        windowHeightInput.disabled = true;
        sillHeightInput.disabled = true;

        windowEditorMessage.textContent = "";

        return;
    }

    const room = house.rooms.find(
        room => room.id === selectedWindow.roomId
    );

    if (!room) return;

    windowEditorDescription.textContent =
        `${room.name} — ${selectedWindow.wall} wall`;

    windowHeightInput.disabled = false;
    sillHeightInput.disabled = false;

    windowHeightInput.value = Number(
        selectedWindow.height
    ).toFixed(2);

    sillHeightInput.value = Number(
        selectedWindow.sillHeight
    ).toFixed(2);

    windowHeightInput.min = MIN_WINDOW_HEIGHT;

    windowHeightInput.max = Math.max(
        MIN_WINDOW_HEIGHT,
        MAX_WALL_HEIGHT - Number(selectedWindow.sillHeight)
    );

    sillHeightInput.min = 0;

    sillHeightInput.max = Math.max(
        0,
        MAX_WALL_HEIGHT - Number(selectedWindow.height)
    );

    windowEditorMessage.textContent =
        `Maximum wall height: ${MAX_WALL_HEIGHT} ft`;
}

// ==========================================
// WINDOW HEIGHT EDITING
// ==========================================

windowHeightInput.addEventListener("change", () => {
    if (!selectedWindow) return;

    const newHeight = Number(windowHeightInput.value);
    const sillHeight = Number(selectedWindow.sillHeight);

    if (
        !Number.isFinite(newHeight) ||
        newHeight < MIN_WINDOW_HEIGHT ||
        newHeight + sillHeight > MAX_WALL_HEIGHT
    ) {
        windowEditorMessage.textContent =
            "Invalid height. The window must fit within the 10 ft wall.";

        updateWindowEditor();
        return;
    }

    addHistoryEntry("Changed window height", [
        `${formatNumber(selectedWindow.height)} → ${formatNumber(newHeight)} ft`
    ]);

    selectedWindow.height = newHeight;

    render();
});

// ==========================================
// SILL HEIGHT EDITING
// ==========================================

sillHeightInput.addEventListener("change", () => {
    if (!selectedWindow) return;

    const newSillHeight = Number(sillHeightInput.value);
    const windowHeight = Number(selectedWindow.height);

    if (
        !Number.isFinite(newSillHeight) ||
        newSillHeight < 0 ||
        newSillHeight + windowHeight > MAX_WALL_HEIGHT
    ) {
        windowEditorMessage.textContent =
            "Invalid sill height. The window must fit within the 10 ft wall.";

        updateWindowEditor();
        return;
    }

    addHistoryEntry("Changed window sill height", [
        `${formatNumber(selectedWindow.sillHeight)} → ${formatNumber(newSillHeight)} ft`
    ]);

    selectedWindow.sillHeight = newSillHeight;

    render();
});

// ==========================================
// DRAWING FUNCTIONS
// ==========================================

function drawRect(x, y, width, height, fill) {
    const rect = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "rect"
    );

    rect.setAttribute("x", x);
    rect.setAttribute("y", y);
    rect.setAttribute("width", width);
    rect.setAttribute("height", height);
    rect.setAttribute("fill", fill);
    rect.setAttribute("stroke", "black");
    rect.setAttribute("stroke-width", 0.1);

    svg.appendChild(rect);

    return rect;
}

function drawText(x, y, words, fontSize = 0.8) {
    const text = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "text"
    );

    text.setAttribute("x", x);
    text.setAttribute("y", y);
    text.setAttribute("font-size", fontSize);
    text.setAttribute("text-anchor", "middle");

    text.style.pointerEvents = "none";

    text.textContent = words;

    svg.appendChild(text);
}

function formatNumber(value) {
    return Number(value.toFixed(2)).toString();
}

function getSVGPoint(event) {
    const point = svg.createSVGPoint();

    point.x = event.clientX;
    point.y = event.clientY;

    return point.matrixTransform(
        svg.getScreenCTM().inverse()
    );
}

// ==========================================
// ROOM WALL FUNCTIONS
// ==========================================

function getWallAtPoint(room, point) {
    const y = house.plot.length - room.y - room.length;

    const walls = [
        {
            name: "left",
            distance: Math.abs(point.x - room.x),
            valid: point.y >= y && point.y <= y + room.length
        },
        {
            name: "right",
            distance: Math.abs(point.x - room.x - room.width),
            valid: point.y >= y && point.y <= y + room.length
        },
        {
            name: "top",
            distance: Math.abs(point.y - y),
            valid: point.x >= room.x && point.x <= room.x + room.width
        },
        {
            name: "bottom",
            distance: Math.abs(point.y - y - room.length),
            valid: point.x >= room.x && point.x <= room.x + room.width
        }
    ];

    const closestWall = walls
        .filter(wall => wall.valid)
        .sort((a, b) => a.distance - b.distance)[0];

    return closestWall &&
        closestWall.distance <= WALL_TOLERANCE
        ? closestWall.name
        : null;
}

// A wall in the plan is a straight line shared by several rooms.
// Example: the wall between the passage and the two bedrooms touches
// Bedroom 1, Bedroom 2 AND the passage. If we moved it for Bedroom 1
// only, a gap would open next to Bedroom 2. So we collect EVERY room
// along that line: rooms on the dragged side and rooms on the other side.
function getEdge(room, side) {
    if (side === "left") return room.x;
    if (side === "right") return room.x + room.width;
    if (side === "bottom") return room.y;
    return room.y + room.length;
}

function getSpan(room, verticalWall) {
    return verticalWall
        ? [room.y, room.y + room.length]
        : [room.x, room.x + room.width];
}

function spansOverlap(a, b) {
    return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > EPSILON;
}

const OPPOSITE_WALL = {
    left: "right",
    right: "left",
    top: "bottom",
    bottom: "top"
};

function getWallGroup(room, wall) {
    const verticalWall = wall === "left" || wall === "right";
    const line = getEdge(room, wall);
    const otherWall = OPPOSITE_WALL[wall];

    const onLine = (other, side) =>
        Math.abs(getEdge(other, side) - line) < EPSILON;

    const sameSide = [room];
    const otherSide = [];

    // Keep adding rooms that touch the group across the line,
    // until no new room is found.
    let changed = true;

    while (changed) {
        changed = false;

        for (const other of house.rooms) {
            if (sameSide.includes(other) || otherSide.includes(other)) {
                continue;
            }

            const span = getSpan(other, verticalWall);

            if (
                onLine(other, otherWall) &&
                sameSide.some(item =>
                    spansOverlap(span, getSpan(item, verticalWall))
                )
            ) {
                otherSide.push(other);
                changed = true;
            } else if (
                onLine(other, wall) &&
                otherSide.some(item =>
                    spansOverlap(span, getSpan(item, verticalWall))
                )
            ) {
                sameSide.push(other);
                changed = true;
            }
        }
    }

    return { line, sameSide, otherSide };
}

// ==========================================
// ROOM SELECTION AND RESIZING
// ==========================================

function selectRoom(roomId) {
    selectionID = roomId;
    selectedRoomForEditing = roomId;
    roomEditorMessage.textContent = "";
    render();
}

function copyGeometry(room) {
    return {
        x: room.x,
        y: room.y,
        width: room.width,
        length: room.length
    };
}

function startResize(event, room) {
    const point = getSVGPoint(event);
    const wall = getWallAtPoint(room, point);

    // Clicked inside the room, not on a wall: just select it.
    if (!wall) {
        selectRoom(room.id);
        return;
    }

    event.preventDefault();

    const group = getWallGroup(room, wall);

    const lockedRoom = [...group.sameSide, ...group.otherSide].find(
        item => item.locked
    );

    if (lockedRoom) {
        showPlanMessage(
            `🔒 ${lockedRoom.name} is locked by the architect, so this wall cannot move.`,
            "#b91c1c"
        );
        selectRoom(room.id);
        return;
    }

    selectionID = room.id;
    selectedRoomForEditing = room.id;

    dragging = {
        room,
        wall,
        line: group.line,
        startX: point.x,
        startY: point.y,
        sameSide: group.sameSide,
        otherSide: group.otherSide,
        originals: new Map(
            [...group.sameSide, ...group.otherSide].map(item => [
                item.id,
                copyGeometry(item)
            ])
        )
    };

    showPlanMessage(
        `Moving the ${wall} wall of ${room.name}` +
        (group.otherSide.length
            ? ` (also resizes ${group.otherSide.map(item => item.name).join(", ")})`
            : ""),
        "#1d4ed8"
    );

    svg.setPointerCapture(event.pointerId);

    render();
}

// Work out the new size of every room on the wall line if the wall
// moves by "movement" feet. Nothing is changed yet: this is a proposal.
function getCandidateLayout(movement) {
    const d = dragging;
    const changes = new Map();

    for (const item of d.sameSide) {
        const updated = { ...d.originals.get(item.id) };

        if (d.wall === "right") {
            updated.width += movement;
        }

        if (d.wall === "left") {
            updated.x -= movement;
            updated.width += movement;
        }

        if (d.wall === "top") {
            updated.length += movement;
        }

        if (d.wall === "bottom") {
            updated.y -= movement;
            updated.length += movement;
        }

        changes.set(item.id, updated);
    }

    for (const item of d.otherSide) {
        const updated = { ...d.originals.get(item.id) };

        if (d.wall === "right") {
            updated.x += movement;
            updated.width -= movement;
        }

        if (d.wall === "left") {
            updated.width -= movement;
        }

        if (d.wall === "top") {
            updated.y += movement;
            updated.length -= movement;
        }

        if (d.wall === "bottom") {
            updated.length -= movement;
        }

        changes.set(item.id, updated);
    }

    return { changes };
}

// Check a proposal against the rules: inside the setbacks, minimum
// room sizes, no overlapping rooms, no building over the plumbing shaft.
function isValidCandidate(layout) {
    const setbacks = house.plot.setbacks;

    const minX = setbacks.left;
    const maxX = house.plot.width - setbacks.right;
    const minY = setbacks.front;
    const maxY = house.plot.length - setbacks.rear;

    const rooms = house.rooms.map(room => {
        const changes = layout.changes.get(room.id);

        return changes
            ? { ...room, ...changes }
            : room;
    });

    for (const room of rooms) {
        const minSize = getMinSize(room);

        if (
            room.x < minX - EPSILON ||
            room.y < minY - EPSILON ||
            room.x + room.width > maxX + EPSILON ||
            room.y + room.length > maxY + EPSILON ||
            room.width < minSize - EPSILON ||
            room.length < minSize - EPSILON
        ) {
            return false;
        }
    }

    for (let i = 0; i < rooms.length; i++) {
        for (let j = i + 1; j < rooms.length; j++) {
            if (rectanglesOverlap(rooms[i], rooms[j])) {
                return false;
            }
        }
    }

    for (const room of rooms) {
        for (const fixture of getSolidFixtures()) {
            if (rectanglesOverlap(room, fixture)) {
                return false;
            }
        }
    }

    return true;
}

// Snap the wall to the 6-inch grid. If that position breaks a rule,
// step back towards where the wall started until it is valid.
function findValidMovement(requestedMovement) {
    const d = dragging;

    // "right" and "top" walls move in the + direction of the plan.
    const direction =
        d.wall === "right" || d.wall === "top" ? 1 : -1;

    const snappedLine = snapToGrid(
        d.line + requestedMovement * direction
    );

    let movement = (snappedLine - d.line) * direction;

    while (
        Math.abs(movement) > EPSILON &&
        !isValidCandidate(getCandidateLayout(movement))
    ) {
        const step = Math.sign(movement) * SNAP_STEP;

        movement = Math.abs(movement) <= SNAP_STEP + EPSILON
            ? 0
            : movement - step;
    }

    return movement;
}

function resizeRooms(event) {
    if (!dragging) return;

    const point = getSVGPoint(event);
    const d = dragging;

    let movement = 0;

    if (d.wall === "right") {
        movement = point.x - d.startX;
    }

    if (d.wall === "left") {
        movement = d.startX - point.x;
    }

    if (d.wall === "top") {
        movement = d.startY - point.y;
    }

    if (d.wall === "bottom") {
        movement = point.y - d.startY;
    }

    // Used later to explain why a wall did not move.
    if (Math.abs(movement) >= SNAP_STEP) {
        d.triedToMove = true;
    }

    const layout = getCandidateLayout(
        findValidMovement(movement)
    );

    for (const item of [...d.sameSide, ...d.otherSide]) {
        Object.assign(item, layout.changes.get(item.id));
    }

    render();
}

// ==========================================
// DOOR FUNCTIONS
// ==========================================

function getDoorPosition(door, room) {
    const top = house.plot.length - room.y - room.length;

    let wallLength;
    let startX;
    let startY;
    let inwardX;
    let inwardY;

    if (door.wall === "top") {
        wallLength = room.width;
        startX = room.x;
        startY = top;
        inwardX = 0;
        inwardY = 1;
    } else if (door.wall === "bottom") {
        wallLength = room.width;
        startX = room.x;
        startY = top + room.length;
        inwardX = 0;
        inwardY = -1;
    } else if (door.wall === "left") {
        wallLength = room.length;
        startX = room.x;
        startY = top;
        inwardX = 1;
        inwardY = 0;
    } else if (door.wall === "right") {
        wallLength = room.length;
        startX = room.x + room.width;
        startY = top;
        inwardX = -1;
        inwardY = 0;
    } else {
        return null;
    }

    const doorWidth = Math.min(
        door.width,
        wallLength
    );

    const offset = Math.max(
        0,
        Math.min(
            door.offset,
            wallLength - doorWidth
        )
    );

    if (door.wall === "top" || door.wall === "bottom") {
        startX += offset;
    } else {
        startY += offset;
    }

    return {
        x: startX,
        y: startY,
        width: doorWidth,
        inwardX,
        inwardY
    };
}

function drawDoor(door) {
    const room = house.rooms.find(
        room => room.id === door.roomId
    );

    if (!room) return;

    const position = getDoorPosition(door, room);

    if (!position) return;

    const x1 = position.x;
    const y1 = position.y;

    let x2;
    let y2;

    if (door.wall === "top" || door.wall === "bottom") {
        x2 = x1 + position.width;
        y2 = y1;
    } else {
        x2 = x1;
        y2 = y1 + position.width;
    }

    let hingeX;
    let hingeY;
    let endX;
    let endY;

    if (door.hinge === "end") {
        hingeX = x2;
        hingeY = y2;
    } else {
        hingeX = x1;
        hingeY = y1;
    }

    if (door.isOpen) {
        const direction = door.hinge === "end" ? -1 : 1;

        endX = hingeX +
            position.inwardX * position.width * direction;

        endY = hingeY +
            position.inwardY * position.width * direction;
    } else {
        endX = door.hinge === "end" ? x1 : x2;
        endY = door.hinge === "end" ? y1 : y2;
    }

    const line = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line"
    );

    line.setAttribute("x1", hingeX);
    line.setAttribute("y1", hingeY);
    line.setAttribute("x2", endX);
    line.setAttribute("y2", endY);
    line.setAttribute("stroke", door.color || "#D69E36");
    line.setAttribute("stroke-width", 0.3);
    line.setAttribute("stroke-linecap", "round");

    line.style.cursor = "pointer";
    line.style.pointerEvents = "stroke";

    line.addEventListener("pointerdown", event => {
        event.stopPropagation();
    });

    line.addEventListener("click", event => {
        event.stopPropagation();

        door.isOpen = !door.isOpen;

        addHistoryEntry(door.isOpen ? "Opened a door" : "Closed a door", [
            `${room.name} door (${door.wall} wall)`
        ]);

        render();
    });

    svg.appendChild(line);
}

// ==========================================
// WINDOW EDITING
// ==========================================

function startWindowEdit(event, windowData, mode) {
    event.preventDefault();
    event.stopPropagation();

    const room = house.rooms.find(
        room => room.id === windowData.roomId
    );

    if (!room) return;

    selectedWindow = windowData;

    updateWindowEditor();

    const point = getSVGPoint(event);

    const horizontal =
        windowData.wall === "top" ||
        windowData.wall === "bottom";

    windowDragging = {
        windowData,
        room,
        mode,
        startPosition: horizontal ? point.x : point.y,
        originalOffset: windowData.offset,
        originalWidth: windowData.width
    };

    svg.setPointerCapture(event.pointerId);
}

function editWindow(event) {
    if (!windowDragging) return;

    const point = getSVGPoint(event);
    const d = windowDragging;

    const horizontal =
        d.windowData.wall === "top" ||
        d.windowData.wall === "bottom";

    const currentPosition = horizontal ? point.x : point.y;

    const movement = currentPosition - d.startPosition;

    const wallLength = horizontal
        ? d.room.width
        : d.room.length;

    if (d.mode === "move") {
        d.windowData.offset = Math.max(
            0,
            Math.min(
                wallLength - d.originalWidth,
                d.originalOffset + movement
            )
        );
    }

    if (d.mode === "start") {
        const change = Math.max(
            -d.originalOffset,
            Math.min(
                d.originalWidth - MIN_WINDOW_WIDTH,
                movement
            )
        );

        d.windowData.offset = d.originalOffset + change;
        d.windowData.width = d.originalWidth - change;
    }

    if (d.mode === "end") {
        d.windowData.width = Math.max(
            MIN_WINDOW_WIDTH,
            Math.min(
                wallLength - d.originalOffset,
                d.originalWidth + movement
            )
        );
    }

    render();
}

function drawWindow(windowData) {
    const room = house.rooms.find(
        room => room.id === windowData.roomId
    );

    if (!room) return;

    const position = getDoorPosition(windowData, room);

    if (!position) return;

    const isHorizontal =
        windowData.wall === "top" ||
        windowData.wall === "bottom";

    const line1 = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line"
    );

    const line2 = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line"
    );

    if (isHorizontal) {
        line1.setAttribute("x1", position.x);
        line1.setAttribute("y1", position.y);
        line1.setAttribute("x2", position.x + position.width);
        line1.setAttribute("y2", position.y);

        line2.setAttribute("x1", position.x);
        line2.setAttribute("y1", position.y + position.inwardY * 0.3);
        line2.setAttribute("x2", position.x + position.width);
        line2.setAttribute("y2", position.y + position.inwardY * 0.3);
    } else {
        line1.setAttribute("x1", position.x);
        line1.setAttribute("y1", position.y);
        line1.setAttribute("x2", position.x);
        line1.setAttribute("y2", position.y + position.width);

        line2.setAttribute("x1", position.x + position.inwardX * 0.3);
        line2.setAttribute("y1", position.y);
        line2.setAttribute("x2", position.x + position.inwardX * 0.3);
        line2.setAttribute("y2", position.y + position.width);
    }

    const isSelected = selectedWindow === windowData;

    const windowColor = isSelected
        ? "#0755a5"
        : "#2878D0";

    for (const line of [line1, line2]) {
        line.setAttribute("stroke", windowColor);
        line.setAttribute("stroke-width", isSelected ? 0.35 : 0.25);

        line.style.pointerEvents = "stroke";
        line.style.cursor = "move";

        line.addEventListener("pointerdown", event => {
            startWindowEdit(event, windowData, "move");
        });

        svg.appendChild(line);
    }

    const startHandle = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "circle"
    );

    const endHandle = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "circle"
    );

    const handleOffset = isHorizontal
        ? { x: 0, y: position.inwardY * 0.15 }
        : { x: position.inwardX * 0.15, y: 0 };

    const handlePositions = [
        {
            element: startHandle,
            x: position.x + handleOffset.x,
            y: position.y + handleOffset.y,
            mode: "start"
        },
        {
            element: endHandle,
            x: position.x + (isHorizontal ? position.width : 0) + handleOffset.x,
            y: position.y + (isHorizontal ? 0 : position.width) + handleOffset.y,
            mode: "end"
        }
    ];

    for (const handle of handlePositions) {
        handle.element.setAttribute("cx", handle.x);
        handle.element.setAttribute("cy", handle.y);
        handle.element.setAttribute("r", 0.2);
        handle.element.setAttribute("fill", windowColor);
        handle.element.setAttribute("stroke", "white");
        handle.element.setAttribute("stroke-width", 0.08);

        handle.element.style.cursor = "ew-resize";
        handle.element.style.pointerEvents = "all";

        handle.element.addEventListener("pointerdown", event => {
            startWindowEdit(event, windowData, handle.mode);
        });

        svg.appendChild(handle.element);
    }
}

function drawWallOpening(opening) {
    const room = house.rooms.find(
        room => room.id === opening.roomId
    );
    if (!room) return;

    const position = getDoorPosition(opening, room);
    if (!position) return;

    const line = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line"
    );

    const horizontal =
        opening.wall === "top" || opening.wall === "bottom";

    line.setAttribute("x1", position.x);
    line.setAttribute("y1", position.y);
    line.setAttribute("x2", position.x + (horizontal ? position.width : 0));
    line.setAttribute("y2", position.y + (horizontal ? 0 : position.width));
    line.setAttribute("stroke", "white");
    line.setAttribute("stroke-width", 0.55);
    line.setAttribute("stroke-linecap", "butt");
    line.style.pointerEvents = "none";
    svg.appendChild(line);

    const marker = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line"
    );
    marker.setAttribute("x1", position.x);
    marker.setAttribute("y1", position.y);
    marker.setAttribute("x2", position.x + (horizontal ? position.width : 0));
    marker.setAttribute("y2", position.y + (horizontal ? 0 : position.width));
    marker.setAttribute("stroke", "#2563eb");
    marker.setAttribute("stroke-width", 0.08);
    marker.setAttribute("stroke-dasharray", "0.25 0.2");
    marker.style.pointerEvents = "none";
    svg.appendChild(marker);
}

// ==========================================
// ROOM INFORMATION
// ==========================================

function updateRoomInfo() {
    roomRows.replaceChildren();

    for (const room of house.rooms) {
        const row = document.createElement("tr");

        const values = [
            room.name,
            `${formatNumber(room.width)} ft`,
            `${formatNumber(room.length)} ft`,
            `${formatNumber(room.width * room.length)} sq ft`
        ];

        for (const value of values) {
            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);
        }

        roomRows.appendChild(row);
    }

    totalRoomArea.textContent = formatNumber(
        getTotalRoomArea(house)
    );

    updateRulesCheck();
}

// ==========================================
// RULES CHECK (live, recalculated on every render)
// ==========================================

function roomsTouch(a, b) {
    const touchX =
        Math.abs(a.x + a.width - b.x) < EPSILON ||
        Math.abs(b.x + b.width - a.x) < EPSILON;

    const touchY =
        Math.abs(a.y + a.length - b.y) < EPSILON ||
        Math.abs(b.y + b.length - a.y) < EPSILON;

    return (
        (touchX && spansOverlap([a.y, a.y + a.length], [b.y, b.y + b.length])) ||
        (touchY && spansOverlap([a.x, a.x + a.width], [b.x, b.x + b.width]))
    );
}

function getRulesResults() {
    const results = [];

    const plotArea = house.plot.width * house.plot.length;
    const buildable = getPlayableArea(house);
    const coverageLimit = getCoverageLimit(house);
    const roomArea = getTotalRoomArea(house);

    results.push({
        ok: true,
        text: `Plot ${formatNumber(house.plot.width)} × ${formatNumber(house.plot.length)} ft = ${formatNumber(plotArea)} sq ft`
    });

    results.push({
        ok: true,
        text: `Buildable area inside setbacks: ${formatNumber(buildable)} sq ft`
    });

    results.push({
        ok: roomArea <= coverageLimit + EPSILON,
        text: `Room area ${formatNumber(roomArea)} sq ft of ${formatNumber(coverageLimit)} sq ft allowed (${house.plot.coveragePercent}% ground coverage)`
    });

    const tooSmall = house.rooms.filter(room =>
        room.width < getMinSize(room) - EPSILON ||
        room.length < getMinSize(room) - EPSILON
    );

    results.push({
        ok: tooSmall.length === 0,
        text: tooSmall.length === 0
            ? "All rooms meet the minimum size"
            : `Too small: ${tooSmall.map(room => room.name).join(", ")}`
    });

    const shafts = (house.fixtures || []).filter(
        fixture => fixture.type === "shaft"
    );

    if (shafts.length > 0) {
        for (const room of house.rooms.filter(item => item.wet)) {
            const touchesShaft = shafts.some(shaft =>
                roomsTouch(room, shaft)
            );

            results.push({
                ok: touchesShaft,
                text: touchesShaft
                    ? `${room.name} touches the plumbing shaft`
                    : `${room.name} no longer touches the plumbing shaft (pipes would need a long run)`
            });
        }
    }

    return results;
}

function updateRulesCheck() {
    const rulesList = document.getElementById("rulesCheck");

    if (!rulesList) return;

    rulesList.replaceChildren();

    for (const result of getRulesResults()) {
        const item = document.createElement("li");

        item.textContent = `${result.ok ? "✅" : "⚠️"} ${result.text}`;
        item.style.color = result.ok ? "#166534" : "#b45309";

        rulesList.appendChild(item);
    }
}

// ==========================================
// MAIN RENDER FUNCTION
// ==========================================

function render() {
    svg.replaceChildren();

    // Plots have different sizes, so the drawing area follows the plot.
    svg.setAttribute(
        "viewBox",
        `0 0 ${house.plot.width} ${house.plot.length}`
    );

    drawRect(
        0,
        0,
        house.plot.width,
        house.plot.length,
        "none"
    );

    const s = house.plot.setbacks;

    // Buildable area inside the setbacks (light green, dashed edge).
    const buildableArea = drawRect(
        s.left,
        s.rear,
        house.plot.width - s.left - s.right,
        house.plot.length - s.front - s.rear,
        "#e8f5e9"
    );

    buildableArea.setAttribute("stroke", "#2e7d32");
    buildableArea.setAttribute("stroke-dasharray", "0.4 0.3");
    buildableArea.style.pointerEvents = "none";

    // The road is at the front of the plot (bottom of the drawing).
    drawText(
        house.plot.width / 2,
        house.plot.length - 0.6,
        `ROAD SIDE (front setback ${formatNumber(s.front)} ft)`,
        0.6
    );

    for (const room of house.rooms) {
        const y =
            house.plot.length - room.y - room.length;

        const fill =
            selectionID === room.id
                ? "orange"
                : room.wet
                    ? "lightblue"
                    : "white";

        const roomRect = drawRect(
            room.x,
            y,
            room.width,
            room.length,
            fill
        );

        roomRect.setAttribute("id", room.id);

        roomRect.style.cursor = "crosshair";
        roomRect.style.touchAction = "none";

        roomRect.addEventListener("pointerdown", event => {
            startResize(event, room);
        });

        const centerX = room.x + room.width / 2;
        const centerY = y + room.length / 2;

        const area = room.width * room.length;

        drawText(
            centerX,
            centerY - 0.7,
            room.locked ? `🔒 ${room.name}` : room.name
        );

        drawText(
            centerX,
            centerY + 0.3,
            `${formatNumber(room.width)} x ${formatNumber(room.length)} ft`,
            0.65
        );

        drawText(
            centerX,
            centerY + 1.1,
            `${formatNumber(area)} sq ft`,
            0.7
        );
    }

    // Plumbing shaft and other fixed service zones (architect-locked).
    for (const fixture of getSolidFixtures()) {
        const y = house.plot.length - fixture.y - fixture.length;

        const block = drawRect(
            fixture.x,
            y,
            fixture.width,
            fixture.length,
            "#9e9e9e"
        );

        block.style.pointerEvents = "none";

        drawText(
            fixture.x + fixture.width / 2,
            y + fixture.length / 2 + 0.2,
            "🔒 Shaft",
            0.5
        );
    }

    for (const door of house.doors || []) {
        drawDoor(door);
    }

    for (const opening of house.wallOpenings || []) {
        drawWallOpening(opening);
    }

    for (const windowData of house.windows || []) {
        drawWindow(windowData);
    }

    updateRoomInfo();

    updateWindowEditor();
    updateRoomEditor();

    // Keep the 3D model synchronized.
    if (window.update3DHouse && house) {
        window.update3DHouse(house, selectionID);
    }

    // Automatically save every completed change.
    scheduleAutoSave();
}

// ==========================================
// POINTER EVENTS
// ==========================================

svg.style.touchAction = "none";

svg.addEventListener("pointermove", event => {
    if (windowDragging) {
        editWindow(event);
    } else {
        resizeRooms(event);
    }
});

// Called when the mouse button is released (or the drag is cancelled):
// record what changed in the design history, then save.
function finishEditing() {
    if (dragging) {
        const changes = describeRoomChanges(dragging.originals);

        if (changes.length > 0) {
            addHistoryEntry("Resized rooms", changes);

            showPlanMessage(
                "Wall moved. 2D, 3D and the rules check are updated.",
                "#166534"
            );
        } else if (dragging.triedToMove) {
            showPlanMessage(
                "That wall can't move there: it would break the setbacks, a minimum room size, or the plumbing shaft.",
                "#b45309"
            );
        }
    }

    if (windowDragging) {
        const w = windowDragging.windowData;
        const oldWidth = windowDragging.originalWidth;
        const resized = Math.abs(w.width - oldWidth) > EPSILON;
        const moved =
            Math.abs(w.offset - windowDragging.originalOffset) > EPSILON;

        if (resized) {
            addHistoryEntry("Resized a window", [
                `${windowDragging.room.name} window: width ` +
                `${formatNumber(oldWidth)} → ${formatNumber(w.width)} ft`
            ]);
        } else if (moved) {
            addHistoryEntry("Moved a window", [
                `${windowDragging.room.name} window (${w.wall} wall)`
            ]);
        }
    }

    const hadChanges = dragging || windowDragging;

    dragging = null;
    windowDragging = null;

    if (hadChanges) {
        saveHouse();
    }
}

svg.addEventListener("pointerup", finishEditing);
svg.addEventListener("pointercancel", finishEditing);


function loadHouse() {
    fetch(openHouse.design.file)
        .then(response => {
            if (!response.ok) {
                throw new Error("Unable to load JSON");
            }

            return response.json();
        })
        .then(data => {
            // Preserve the original JSON design.
            originalHouse = cloneHouse(data.house);

            // Restore saved design if one exists.
            house = loadSavedHouse(originalHouse);

            window.nirmanHouse = house;
            refreshOpeningRoomOptions();

            // Enable auto-save after loading is complete.
            autosaveEnabled = true;

            render();
            showHistory();

            updateSaveStatus(
                "Design ready",
                "green"
            );
        })
        .catch(error => {
            console.error(error);

            roomRows.textContent =
                "Unable to load the floor plan.";

            updateSaveStatus(
                "Unable to load design",
                "red"
            );
        });
}

// A project can start with no plan yet; chat.js shows that case.
if (openHouse.design) {
    loadHouse();
}
