// ==========================================
// DESIGN HISTORY
// Keeps a simple list of every change made to the house, newest first:
//   "3:42 pm · You · Resized rooms · Bedroom 1: 9 × 9.5 → 8 × 9.5 ft"
// The list is saved in the browser, so it survives a page reload.
// ==========================================

const HISTORY_STORAGE_KEY = "nirman_design_history";
const MAX_HISTORY_ENTRIES = 100;

let designHistory = loadHistory();

function loadHistory() {
    try {
        const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
        const list = saved ? JSON.parse(saved) : [];

        return Array.isArray(list) ? list : [];
    } catch (error) {
        console.error("Unable to load design history:", error);
        return [];
    }
}

function saveHistory() {
    try {
        localStorage.setItem(
            HISTORY_STORAGE_KEY,
            JSON.stringify(designHistory)
        );
    } catch (error) {
        console.error("Unable to save design history:", error);
    }
}

// action:  short title, e.g. "Resized rooms"
// changes: list of details, e.g. ["Bedroom 1: 9 × 9.5 → 8 × 9.5 ft"]
function addHistoryEntry(action, changes = []) {
    const entry = {
        time: new Date().toISOString(),
        // Roles (Architect / Dreamer) are not built yet, so every
        // change is made by "You" for now.
        by: "You",
        action,
        changes
    };

    // Newest entry goes to the top of the list.
    designHistory.unshift(entry);

    // Keep the list from growing forever.
    designHistory = designHistory.slice(0, MAX_HISTORY_ENTRIES);

    saveHistory();
    showHistory();
}

// "9 × 9.5" — a room's size in a short, readable form.
function describeSize(width, length) {
    return `${formatNumber(width)} × ${formatNumber(length)}`;
}

// Compare rooms before and after an edit and describe what changed.
// before: a Map of room id → { width, length } saved when the edit started.
function describeRoomChanges(before) {
    const changes = [];

    for (const [roomId, old] of before) {
        const room = house.rooms.find(item => item.id === roomId);

        if (!room) continue;

        const sizeChanged =
            Math.abs(old.width - room.width) > EPSILON ||
            Math.abs(old.length - room.length) > EPSILON;

        if (sizeChanged) {
            changes.push(
                `${room.name}: ${describeSize(old.width, old.length)} → ` +
                `${describeSize(room.width, room.length)} ft`
            );
        }
    }

    return changes;
}

function formatHistoryTime(isoTime) {
    return new Date(isoTime).toLocaleString([], {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit"
    });
}

// Draw the list into <ul id="historyList"> in lab.html.
function showHistory() {
    const list = document.getElementById("historyList");

    if (!list) return;

    list.replaceChildren();

    if (designHistory.length === 0) {
        const empty = document.createElement("li");
        empty.textContent = "No changes yet. Drag a wall to start.";
        empty.className = "history-empty";
        list.appendChild(empty);
        return;
    }

    for (const entry of designHistory) {
        const item = document.createElement("li");

        const title = document.createElement("strong");
        title.textContent = entry.action;

        const meta = document.createElement("span");
        meta.className = "history-meta";
        meta.textContent = ` · ${entry.by} · ${formatHistoryTime(entry.time)}`;

        item.append(title, meta);

        for (const change of entry.changes) {
            const detail = document.createElement("div");
            detail.className = "history-detail";
            detail.textContent = change;
            item.appendChild(detail);
        }

        list.appendChild(item);
    }
}
