const HISTORY_STORAGE_KEY = `${openHouse.storageKey}_history`;

let designHistory = loadHistory();

function loadHistory() {
    try {
        return JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY)) || [];
    } catch (error) {
        return [];
    }
}

function addHistoryEntry(action, changes = [], by = describeUser(user)) {
    designHistory = [{ time: new Date().toISOString(), by, action, changes }, ...designHistory].slice(0, 100);
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(designHistory));
}

function describeSize(width, length) {
    return `${formatNumber(width)} × ${formatNumber(length)}`;
}

function describeRoomChanges(before) {
    const changes = [];

    for (const [roomId, old] of before) {
        const room = house.rooms.find(item => item.id === roomId);

        if (room && (old.width !== room.width || old.length !== room.length)) {
            changes.push(`${room.name}: ${describeSize(old.width, old.length)} → ${describeSize(room.width, room.length)} ft`);
        }
    }

    return changes;
}
