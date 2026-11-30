let designHistory = [];

function addHistoryEntry(action, changes = [], by = describeUser(user)) {
    designHistory = [{ time: new Date().toISOString(), by, action, changes }, ...designHistory].slice(0, 100);
    saveHouse();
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
