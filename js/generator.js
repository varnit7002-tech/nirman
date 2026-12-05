const MIN_SIZE = { living: 8, bedroom: 7, kitchen: 5, bathroom: 4, passage: 3 };

const half = value => Math.round(value * 2) / 2;

function carpetArea(house) {
    return Math.round(house.rooms.reduce((total, room) => total + room.width * room.length, 0));
}

function makeCustomDesign(width, length, bedrooms) {
    const house = generateHouse(width, length, bedrooms);
    return {
        id: `custom-${width}x${length}-${bedrooms}`,
        name: "✨ Designed for you",
        plotWidth: width,
        plotLength: length,
        bedrooms,
        carpet: house ? carpetArea(house) : null,
        about: "Designed by Nirman for this plot size and number of bedrooms"
    };
}

function roomsAreBigEnough(house) {
    const smallest = { living: [102, 8], bedroom: [81, 7], kitchen: [54, 6], bathroom: [19.5, 4] };
    return house.rooms.every(room => !smallest[room.type] ||
        (room.width * room.length >= smallest[room.type][0] && Math.min(room.width, room.length) >= smallest[room.type][1]));
}

function designForArea(target, bedrooms) {
    const wanted = bedrooms || (target < 650 ? 1 : target < 1050 ? 2 : target < 1700 ? 3 : 4);
    let best = null;

    for (let width = 20; width <= 60; width += 5) {
        for (let length = width; length <= Math.min(width * 2, 100); length += 5) {
            const house = generateHouse(width, length, wanted);
            if (!house || !roomsAreBigEnough(house)) continue;

            const carpet = carpetArea(house);
            if (!best || Math.abs(carpet - target) < Math.abs(best.carpet - target)) best = { width, length, carpet };
        }
    }

    return best && makeCustomDesign(best.width, best.length, wanted);
}

function loadDesignHouse(design) {
    if (design.file) return fetch(design.file).then(response => response.json()).then(data => data.house);
    return Promise.resolve(generateHouse(design.plotWidth, design.plotLength, design.bedrooms));
}

function generateHouse(width, length, bedrooms, hallLength) {
    if (!(width >= 15 && length >= 25 && width <= 100 && length <= 150 && bedrooms >= 1 && bedrooms <= 4)) return null;

    const side = width >= 30 ? 2 : width >= 20 ? 1.5 : 1;
    const front = length >= 30 ? 5 : 4;
    let rear = length >= 30 ? 3 : 2;

    while ((width - 2 * side) * (length - front - rear) > 0.7 * width * length) rear += 0.5;

    const x0 = side;
    const x1 = width - side;
    const y0 = front;
    const y1 = length - rear;

    if (hallLength === undefined) {
        for (let hall = half(Math.min(14, Math.max(10, (y1 - y0) * 0.32))); hall >= 8; hall -= 0.5) {
            const house = generateHouse(width, length, bedrooms, hall);
            if (house) return house;
        }
        return null;
    }

    const backY = y0 + hallLength;
    const back = y1 - backY;

    const hasPassage = bedrooms >= 2;
    const passageWidth = !hasPassage ? 0 : x1 - x0 >= 22 ? 3.5 : 3;
    const leftBeds = Math.min(bedrooms, 2);
    const rightBeds = bedrooms - leftBeds;
    const inner = x1 - x0 - passageWidth;
    const rightWidth = rightBeds ? half(inner / 2) : Math.max(inner - 6 >= 8.5 ? 6 : 5, half(inner * 0.4));
    const rightX = x1 - rightWidth;
    const passageX = rightX - passageWidth;

    let bathLength = Math.max(4, Math.min(8, half((back - 2) * 0.25)));
    let kitchenTarget = Math.max(6, Math.min(12, half(back * 0.3)));

    if (rightBeds && (back - 2 - bathLength - kitchenTarget) / rightBeds < 7) {
        bathLength = Math.min(bathLength, 5);
        kitchenTarget = 6;
    }

    const rightBedLength = rightBeds ? half((back - 2 - bathLength - kitchenTarget) / rightBeds) : 0;
    const kitchenLength = back - 2 - bathLength - rightBedLength * rightBeds;
    const leftBedLength = half(back / leftBeds);

    const rooms = [{ id: "hall", name: "Hall", type: "living", x: x0, y: y0, width: x1 - x0, length: hallLength }];

    for (let i = 0; i < leftBeds; i++) {
        const y = backY + i * leftBedLength;
        rooms.push({ id: `bed${i + 1}`, name: `Bedroom ${i + 1}`, type: "bedroom", x: x0, y, width: passageX - x0, length: i === leftBeds - 1 ? y1 - y : leftBedLength });
    }

    if (hasPassage) rooms.push({ id: "pass1", name: "Passage", type: "passage", x: passageX, y: backY, width: passageWidth, length: back });

    for (let i = 0; i < rightBeds; i++) {
        rooms.push({ id: `bed${i + 3}`, name: `Bedroom ${i + 3}`, type: "bedroom", x: rightX, y: backY + i * rightBedLength, width: rightWidth, length: rightBedLength });
    }

    const kitchenY = backY + rightBeds * rightBedLength;
    const kitchenEndY = kitchenY + kitchenLength;

    rooms.push(
        { id: "kitchen", name: "Kitchen", type: "kitchen", x: rightX, y: kitchenY, width: rightWidth, length: kitchenLength, wet: true },
        { id: "bath1", name: "Bathroom", type: "bathroom", x: rightX, y: kitchenEndY + 2, width: rightWidth, length: y1 - kitchenEndY - 2, wet: true, locked: true }
    );

    if (rooms.some(room => Math.min(room.width, room.length) < (MIN_SIZE[room.type] || 3))) return null;

    const sideOfPassage = room => room.x < passageX ? "right" : "left";
    const outerWall = room => room.x < passageX ? "left" : "right";
    const bedroomsList = rooms.filter(room => room.type === "bedroom");

    const doors = [{ id: "mainDoor", roomId: "hall", wall: "bottom", offset: half((x1 - x0) / 2 - 1.5), width: 3, hinge: "start", isOpen: false, color: "#D69E36" }];

    for (const room of bedroomsList) {
        doors.push(hasPassage
            ? { id: `${room.id}Door`, roomId: room.id, wall: sideOfPassage(room), offset: 3, width: 3, hinge: "start", isOpen: true, color: "#2878D0" }
            : { id: `${room.id}Door`, roomId: room.id, wall: "bottom", offset: 2, width: 3, hinge: "start", isOpen: true, color: "#2878D0" });
    }

    doors.push(
        { id: "kitchenDoor", roomId: "kitchen", wall: hasPassage ? "left" : "bottom", offset: 1, width: hasPassage ? 3 : Math.min(3, rightWidth - 1), hinge: "start", isOpen: true, color: "#9B59B6" },
        { id: "bath1Door", roomId: "bath1", wall: "left", offset: 1.5, width: 2.5, hinge: "start", isOpen: true, color: "#E67E22" }
    );

    const windows = [{ id: "bathWindow", roomId: "bath1", wall: "right", offset: 1.5, width: 2, height: 3, sillHeight: 4 }];
    const outerWalls = room => room.id === "hall"
        ? ["left", "right", "bottom"]
        : [room.x < passageX ? "left" : "right", ...(Math.abs(room.y + room.length - y1) < 0.01 ? ["top"] : [])];

    for (const room of rooms.filter(item => ["living", "bedroom", "kitchen"].includes(item.type))) {
        const needed = room.width * room.length / 10;
        let glass = 0;

        for (const wall of outerWalls(room)) {
            const wallLength = wall === "top" || wall === "bottom" ? room.width : room.length;
            const doorsHere = doors.filter(door => door.roomId === room.id && door.wall === wall);

            for (let offset = 1; glass < needed; ) {
                const width = Math.min(8, Math.max(2, Math.ceil((needed - glass) / 4 * 2) / 2), wallLength - offset - 0.5);
                if (width < 2) break;

                if (doorsHere.some(door => offset < door.offset + door.width + 0.5 && door.offset < offset + width + 0.5)) {
                    offset += 0.5;
                    continue;
                }

                windows.push({ id: `${room.id}Window${windows.length}`, roomId: room.id, wall, offset, width, height: 4, sillHeight: 3 });
                glass += width * 4;
                offset += width + 1.5;
            }
        }

    }

    return {
        plot: { width, length, unit: "ft", roadSide: "front", setbacks: { left: side, right: side, front, rear }, coveragePercent: 70 },
        rooms: rooms.map(room => ({ wet: false, locked: false, ...room })),
        doors,
        wallOpenings: hasPassage ? [{ id: "hallPassageOpening", roomId: "hall", wall: "top", offset: passageX - x0, width: passageWidth, height: 10 }] : [],
        windows
    };
}
