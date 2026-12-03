let house = null;

function getPlayableArea(house) {
    const { width, length, setbacks } = house.plot;
    return (width - setbacks.left - setbacks.right) * (length - setbacks.front - setbacks.rear);
}

function getCoverageLimit(house) {
    return house.plot.width * house.plot.length * house.plot.coveragePercent / 100;
}

function getTotalRoomArea(house) {
    return house.rooms.reduce((total, room) => total + room.width * room.length, 0);
}
