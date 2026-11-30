// ==========================================
// DESIGN HISTORY
// Keeps a simple list of every change made to the house, newest first:
//   "Resized rooms · Ravi (Dreamer) · 3:42 pm · Bedroom 1: 9 × 9.5 → 8 × 9.5 ft"
// The list is saved in the browser, so it survives a page reload.
// Nirman reads it to answer "what changed?" in the chat.
// ==========================================

// Each house (project or design) has its own history.
const HISTORY_STORAGE_KEY = `${openHouse.storageKey}_history`;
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
// by:      who made the change, e.g. "Ravi (Dreamer)"
function addHistoryEntry(action, changes = [], by = describeUser(user)) {
    const entry = {
        time: new Date().toISOString(),
        by,
        action,
        changes
    };

    // Newest entry goes to the top of the list.
    designHistory.unshift(entry);

    // Keep the list from growing forever.
    designHistory = designHistory.slice(0, MAX_HISTORY_ENTRIES);

    saveHistory();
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
