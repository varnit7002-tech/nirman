// ==========================================
// PROJECT PAGE: TOP BAR, CHAT AND NIRMAN
// In a shared project, the dreamer and the architect chat here, and
// Nirman answers when someone writes its name or taps the N.
// When a dreamer explores a design alone, every message goes to Nirman.
// Nirman can change the plan: it uses the same wall-moving rules as
// dragging a wall in draw.js, so it can never break a rule.
// ==========================================

const project = openHouse.project;
const chatMessageList = document.getElementById("messageList");
const chatInput = document.getElementById("chatInput");

// ------------------------------------------
// TOP BAR
// ------------------------------------------

document.getElementById("homeLink").href = homePageFor(user);
document.getElementById("userLabel").textContent = describeUser(user);
document.getElementById("projectName").textContent = project
    ? `${project.name} · ${project.location}`
    : `${openHouse.design.name} (exploring)`;

// ------------------------------------------
// THE MESSAGES
// A project keeps its messages in the project (common.js).
// A design explored alone keeps them next to its saved house.
// ------------------------------------------

const SOLO_CHAT_KEY = `${openHouse.storageKey}_chat`;

function getChatMessages() {
    if (project) {
        return findProject(project.id).messages;
    }

    try {
        return JSON.parse(localStorage.getItem(SOLO_CHAT_KEY)) || [];
    } catch (error) {
        return [];
    }
}

function sendChatMessage(from, name, text) {
    if (project) {
        addMessage(project.id, from, name, text);
    } else {
        const messages = getChatMessages();
        messages.push({ from, name, text, time: new Date().toISOString() });
        localStorage.setItem(SOLO_CHAT_KEY, JSON.stringify(messages));
    }

    refreshChat();
}

function nirmanSays(text) {
    sendChatMessage("nirman", "Nirman", text);
}

function refreshChat() {
    showMessages(chatMessageList, getChatMessages(), user.role);

    if (project) {
        markProjectSeen(project.id, user.role);
    }
}

document.getElementById("chatForm").addEventListener("submit", event => {
    event.preventDefault();

    const text = chatInput.value.trim();

    if (!text) return;

    chatInput.value = "";
    sendChatMessage(user.role, user.name, text);

    // Alone, Nirman answers everything. In a project, only when called.
    if (!project || /\bnirman\b/i.test(text)) {
        answerInProject(text);
    }
});

// Tap the N to ask Nirman something.
document.getElementById("nirmanLogo").addEventListener("click", () => {
    if (project && !chatInput.value.toLowerCase().startsWith("nirman")) {
        chatInput.value = "Nirman, " + chatInput.value;
    }

    chatInput.focus();
});

const NIRMAN_HELP =
    "I can:\n" +
    "• make a room bigger or smaller: \"make bedroom 1 bigger\", " +
    "\"make the kitchen 2 ft wider\"\n" +
    "• open or close a door: \"close the main door\"\n" +
    "• check the rules: \"check the rules\"\n" +
    "• tell you what changed: \"what changed?\"";

// ------------------------------------------
// NIRMAN'S ANSWERS (fixed sentences, no real AI yet)
// ------------------------------------------

function answerInProject(text) {
    const words = text.toLowerCase();

    if (!house) {
        nirmanSays("There is no plan in this project yet. " +
            "The architect can pick one on the left.");
        return;
    }

    const room = findRoomInText(words);

    if (words.includes("door")) {
        changeDoor(words, room);
        return;
    }

    const growWords = /(bigger|larger|wider|longer|increase|expand)/;
    const shrinkWords = /(smaller|narrower|shorter|reduce|decrease)/;

    if (growWords.test(words) || shrinkWords.test(words)) {
        if (!room) {
            nirmanSays("Which room? For example: \"make bedroom 1 bigger\".");
            return;
        }

        // "2 ft", "1.5 feet"; 1 ft when no number is given.
        const amountMatch = words.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)/);
        const amount = amountMatch ? Number(amountMatch[1]) : 1;

        let walls = ["right", "left", "top", "bottom"];

        if (/(wider|narrower)/.test(words)) walls = ["right", "left"];
        if (/(longer|shorter)/.test(words)) walls = ["top", "bottom"];

        resizeRoom(room, growWords.test(words) ? amount : -amount, walls);
        return;
    }

    if (words.includes("rule") || words.includes("check")) {
        const results = getRulesResults();

        nirmanSays(results
            .map(result => `${result.ok ? "✅" : "⚠️"} ${result.text}`)
            .join("\n"));
        return;
    }

    if (/(changed|history|remember)/.test(words)) {
        const latest = designHistory.slice(0, 3);

        nirmanSays(latest.length === 0
            ? "Nothing has changed yet."
            : "The latest changes:\n" + latest.map(entry =>
                `• ${entry.action} by ${entry.by}` +
                (entry.changes.length ? `: ${entry.changes.join("; ")}` : "")
            ).join("\n"));
        return;
    }

    if (room && /(size|big|area)/.test(words)) {
        nirmanSays(`${room.name} is ${describeSize(room.width, room.length)} ft ` +
            `= ${formatNumber(room.width * room.length)} sq ft.`);
        return;
    }

    if (/\b(hi|hello|hey|help|namaste)\b/.test(words)) {
        nirmanSays(`Hi ${user.name}! ${NIRMAN_HELP}`);
        return;
    }

    nirmanSays(`Sorry, I am still learning. ${NIRMAN_HELP}`);
}

// "bedroom 2", "grandma", "kitchen" → the room. The longest match wins,
// so "bedroom 1" is not mistaken for another room called "bedroom".
function findRoomInText(words) {
    const text = words
        .replace(/\bone\b/g, "1")
        .replace(/\btwo\b/g, "2")
        .replace(/\bthree\b/g, "3");

    let bestRoom = null;
    let bestLength = 0;

    for (const room of house.rooms) {
        const fullName = room.name.toLowerCase();
        const shortName = fullName.replace(/\(.*\)/, "").trim();
        const nickname = (fullName.match(/\((.*)\)/) || [])[1];

        for (const name of [shortName, nickname]) {
            if (name && text.includes(name) && name.length > bestLength) {
                bestRoom = room;
                bestLength = name.length;
            }
        }
    }

    return bestRoom;
}

// Grow (amount > 0) or shrink (amount < 0) a room by moving one of its
// walls, exactly like dragging that wall in the 2D plan.
function resizeRoom(room, amount, walls) {
    if (room.locked) {
        nirmanSays(`🔒 ${room.name} is locked by the architect, so I can't change it.`);
        return;
    }

    let best = null;

    // Try every wall and keep the one that can move the furthest.
    for (const wall of walls) {
        const group = getWallGroup(room, wall);
        const lockedRoom = [...group.sameSide, ...group.otherSide]
            .find(item => item.locked);

        if (lockedRoom) continue;

        dragging = {
            room,
            wall,
            line: group.line,
            sameSide: group.sameSide,
            otherSide: group.otherSide,
            originals: new Map(
                [...group.sameSide, ...group.otherSide].map(item => [
                    item.id,
                    copyGeometry(item)
                ])
            )
        };

        const movement = findValidMovement(amount);

        if (!best || Math.abs(movement) > Math.abs(best.movement)) {
            best = { drag: dragging, movement };
        }
    }

    dragging = null;

    if (!best || Math.abs(best.movement) < EPSILON) {
        nirmanSays(`I can't make ${room.name} ${amount > 0 ? "bigger" : "smaller"}: ` +
            "it would break the setbacks, a minimum room size, a locked room, " +
            "or the plumbing shaft.");
        return;
    }

    // Move the wall, the same way resizeRooms() does in draw.js.
    dragging = best.drag;
    const layout = getCandidateLayout(best.movement);

    for (const item of [...dragging.sameSide, ...dragging.otherSide]) {
        Object.assign(item, layout.changes.get(item.id));
    }

    const changes = describeRoomChanges(dragging.originals);
    dragging = null;

    addHistoryEntry("Resized rooms", changes, `Nirman (asked by ${user.name})`);

    selectionID = room.id;
    selectedRoomForEditing = room.id;
    render();
    saveHouse();

    const partly = Math.abs(best.movement) < Math.abs(amount) - EPSILON
        ? " That is as far as the rules allow."
        : "";

    // Allowed, but worth knowing (e.g. the kitchen left the shaft).
    const warnings = getRulesResults()
        .filter(result => !result.ok)
        .map(result => `\n⚠️ ${result.text}`)
        .join("");

    nirmanSays(`Done! ${changes.join("; ")}.${partly} ` +
        "The 2D plan, the 3D house and the rules check are updated." +
        warnings);
}

function changeDoor(words, room) {
    const doors = house.doors || [];

    const door = words.includes("main")
        ? doors.find(item => item.id === "mainDoor")
        : room
            ? doors.find(item => item.roomId === room.id)
            : null;

    if (!door) {
        nirmanSays("Which door? For example: \"close the main door\" " +
            "or \"open the kitchen door\".");
        return;
    }

    const doorRoom = house.rooms.find(item => item.id === door.roomId);
    const open = !words.includes("close");

    if (door.isOpen === open) {
        nirmanSays(`The ${doorRoom.name} door is already ${open ? "open" : "closed"}.`);
        return;
    }

    door.isOpen = open;

    addHistoryEntry(
        open ? "Opened a door" : "Closed a door",
        [`${doorRoom.name} door (${door.wall} wall)`],
        `Nirman (asked by ${user.name})`
    );

    render();
    saveHouse();

    nirmanSays(`Done! The ${doorRoom.name} door is ${open ? "open" : "closed"} now.`);
}

// ------------------------------------------
// A PROJECT WITH NO PLAN YET
// The architect picks a starting plan; the dreamer waits.
// ------------------------------------------

function showNoPlan() {
    document.getElementById("twoDPanel").hidden = true;
    document.getElementById("threeDPanel").hidden = true;
    document.getElementById("noPlanPanel").hidden = false;

    const noPlanText = document.getElementById("noPlanText");

    if (user.role !== "architect") {
        noPlanText.textContent =
            `${project.architectName} has not added a plan yet. ` +
            "You can already chat here.";
        return;
    }

    noPlanText.textContent = "Pick a starting plan for this project:";

    const choices = document.getElementById("planChoices");

    for (const design of DESIGNS) {
        const card = document.createElement("div");
        card.className = "design-card";

        const details = document.createElement("div");

        const title = document.createElement("h3");
        title.textContent = design.name;

        const size = document.createElement("p");
        size.textContent =
            `${design.plotWidth} × ${design.plotLength} ft · ` +
            `${design.bedrooms} bedroom(s)`;

        const useButton = document.createElement("button");
        useButton.className = "button";
        useButton.textContent = "Use this plan";
        useButton.addEventListener("click", () => {
            updateProject(project.id, item => {
                item.designId = design.id;
            });

            addMessage(project.id, "nirman", "Nirman",
                `${user.name} added the plan "${design.name}".`);

            location.reload();
        });

        details.append(title, size, useButton);
        card.appendChild(details);
        choices.appendChild(card);
    }
}

// ------------------------------------------
// LIVE UPDATES FROM OTHER TABS
// The architect and the dreamer can each have this page open:
// a message or a change made in one tab shows up in the other.
// ------------------------------------------

window.addEventListener("storage", event => {
    if (event.key === PROJECTS_KEY) {
        // The architect added a plan from the other tab.
        if (project && !openHouse.design && findProject(project.id).designId) {
            location.reload();
            return;
        }

        refreshChat();
    }

    if (event.key === STORAGE_KEY && event.newValue && house) {
        house = JSON.parse(event.newValue);
        window.nirmanHouse = house;
        render();

        // render() schedules a save. This tab changed nothing, and saving
        // late could undo the other tab's next change.
        clearTimeout(autosaveTimer);
        updateSaveStatus("Updated from the other tab", "green");
    }

    if (event.key === HISTORY_STORAGE_KEY) {
        designHistory = loadHistory();
        showHistory();
    }
});

// ------------------------------------------
// START
// ------------------------------------------

if (project && !openHouse.design) {
    showNoPlan();
}

if (!project && getChatMessages().length === 0) {
    nirmanSays(`This is the ${openHouse.design.name}. Drag a wall in the 2D plan, ` +
        `walk inside with "Inside View", or ask me. ${NIRMAN_HELP}`);
}

refreshChat();
