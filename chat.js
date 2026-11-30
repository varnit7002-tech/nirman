const project = openHouse.project;
const messageList = document.getElementById("messageList");
const chatInput = document.getElementById("chatInput");
const SOLO_CHAT_KEY = `${openHouse.storageKey}_chat`;
const NIRMAN_HELP = "I can:\n" +
    "• make a room bigger or smaller: \"make bedroom 1 bigger\", \"make the kitchen 2 ft wider\"\n" +
    "• open or close a door: \"close the main door\"\n" +
    "• check the rules: \"check the rules\"\n" +
    "• tell you what changed: \"what changed?\"";

function showTopBar() {
    const modeBadge = document.getElementById("modeBadge");
    document.getElementById("homeLink").href = homePageFor(user);
    document.getElementById("userLabel").textContent = describeUser(user);

    if (project) {
        const partner = user.role === "architect"
            ? `dreamer ${project.dreamerName}`
            : `architect ${project.architectName}`;

        document.body.classList.add("shared-mode");
        document.getElementById("projectName").textContent = `${project.name} · ${project.location}`;
        modeBadge.textContent = `🤝 Shared project with ${partner}: everyone in this project sees every change`;
        chatInput.placeholder = "Message (say \"Nirman\" to ask it)";
    } else {
        document.body.classList.add("solo-mode");
        document.getElementById("projectName").textContent = openHouse.design.name;
        modeBadge.textContent = "🧪 Just exploring on your own: only you see these changes";
        chatInput.placeholder = "Ask Nirman";
    }
}

function getChatMessages() {
    return project
        ? findProject(project.id).messages
        : readJSON(localStorage, SOLO_CHAT_KEY, []);
}

function sendChatMessage(from, name, text) {
    if (project) {
        addMessage(project.id, from, name, text);
    } else {
        const messages = [...getChatMessages(), { from, name, text, time: new Date().toISOString() }];
        localStorage.setItem(SOLO_CHAT_KEY, JSON.stringify(messages));
    }

    refreshChat();
}

const nirmanSays = text => sendChatMessage("nirman", "Nirman", text);

function refreshChat() {
    showMessages(messageList, getChatMessages(), user.role);
    if (project) markProjectSeen(project.id, user.role);
}

function answer(text) {
    const words = text.toLowerCase();

    if (!house) return nirmanSays("There is no plan in this project yet. The architect can pick one on the left.");

    const room = findRoomInText(words);
    const grow = /(bigger|larger|wider|longer|increase|expand)/.test(words);
    const shrink = /(smaller|narrower|shorter|reduce|decrease)/.test(words);

    if (words.includes("door")) return changeDoor(words, room);

    if (grow || shrink) {
        if (!room) return nirmanSays("Which room? For example: \"make bedroom 1 bigger\".");

        const amount = Number((words.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)/) || [])[1] || 1);
        let walls = ["right", "left", "top", "bottom"];
        if (/(wider|narrower)/.test(words)) walls = ["right", "left"];
        if (/(longer|shorter)/.test(words)) walls = ["top", "bottom"];

        return resizeRoom(room, grow ? amount : -amount, walls);
    }

    if (/(rule|check)/.test(words)) {
        return nirmanSays(getRulesResults().map(result => `${result.ok ? "✅" : "⚠️"} ${result.text}`).join("\n"));
    }

    if (/(changed|history|remember)/.test(words)) {
        const latest = designHistory.slice(0, 3).map(entry =>
            `• ${entry.action} by ${entry.by}${entry.changes.length ? `: ${entry.changes.join("; ")}` : ""}`);
        return nirmanSays(latest.length ? `The latest changes:\n${latest.join("\n")}` : "Nothing has changed yet.");
    }

    if (room && /(size|big|area)/.test(words)) {
        return nirmanSays(`${room.name} is ${describeSize(room.width, room.length)} ft = ${formatNumber(room.width * room.length)} sq ft.`);
    }

    if (/\b(hi|hello|hey|help|namaste)\b/.test(words)) return nirmanSays(`Hi ${user.name}! ${NIRMAN_HELP}`);

    nirmanSays(`Sorry, I am still learning. ${NIRMAN_HELP}`);
}

function findRoomInText(words) {
    const text = words.replace(/\bone\b/g, "1").replace(/\btwo\b/g, "2").replace(/\bthree\b/g, "3");
    let best = null;
    let bestLength = 0;

    for (const room of house.rooms) {
        const fullName = room.name.toLowerCase();
        const names = [fullName.replace(/\(.*\)/, "").trim(), (fullName.match(/\((.*)\)/) || [])[1]];

        for (const name of names) {
            if (name && text.includes(name) && name.length > bestLength) {
                best = room;
                bestLength = name.length;
            }
        }
    }

    return best;
}

function resizeRoom(room, amount, walls) {
    if (room.locked) return nirmanSays(`🔒 ${room.name} is locked by the architect, so I can't change it.`);

    let best = null;

    for (const wall of walls) {
        dragging = startDrag(room, wall);
        if (!dragging) continue;

        const movement = findValidMovement(amount);
        if (!best || Math.abs(movement) > Math.abs(best.movement)) best = { drag: dragging, movement };
    }

    dragging = null;

    if (!best || Math.abs(best.movement) < EPSILON) {
        return nirmanSays(`I can't make ${room.name} ${amount > 0 ? "bigger" : "smaller"}: it would break the setbacks, ` +
            "a minimum room size, a locked room, or the plumbing shaft.");
    }

    dragging = best.drag;
    moveWall(best.movement);
    const changes = describeRoomChanges(dragging.originals);
    dragging = null;

    addHistoryEntry("Resized rooms", changes, `Nirman (asked by ${user.name})`);
    selectionID = room.id;
    render();
    saveHouse();

    const partly = Math.abs(best.movement) < Math.abs(amount) - EPSILON ? " That is as far as the rules allow." : "";
    const warnings = getRulesResults().filter(result => !result.ok).map(result => `\n⚠️ ${result.text}`).join("");

    nirmanSays(`Done! ${changes.join("; ")}.${partly} The 2D plan and the 3D house are updated.${warnings}`);
}

function changeDoor(words, room) {
    const doors = house.doors || [];
    const door = words.includes("main")
        ? doors.find(item => item.id === "mainDoor")
        : room && doors.find(item => item.roomId === room.id);

    if (!door) return nirmanSays("Which door? For example: \"close the main door\" or \"open the kitchen door\".");

    const doorRoom = house.rooms.find(item => item.id === door.roomId);
    const open = !words.includes("close");

    if (door.isOpen === open) return nirmanSays(`The ${doorRoom.name} door is already ${open ? "open" : "closed"}.`);

    door.isOpen = open;
    addHistoryEntry(open ? "Opened a door" : "Closed a door", [`${doorRoom.name} door`], `Nirman (asked by ${user.name})`);
    render();
    saveHouse();
    nirmanSays(`Done! The ${doorRoom.name} door is ${open ? "open" : "closed"} now.`);
}

function showNoPlan() {
    document.getElementById("twoDPanel").hidden = true;
    document.getElementById("threeDPanel").hidden = true;
    document.getElementById("noPlanPanel").hidden = false;

    const noPlanText = document.getElementById("noPlanText");

    if (user.role !== "architect") {
        noPlanText.textContent = `${project.architectName} has not added a plan yet. You can already chat here.`;
        return;
    }

    noPlanText.textContent = "Pick a starting plan for this project:";

    for (const design of DESIGNS) {
        document.getElementById("planChoices").appendChild(makeDesignCard(design, "Use this plan", () => {
            updateProject(project.id, item => item.designId = design.id);
            addMessage(project.id, "nirman", "Nirman", `${user.name} added the plan "${design.name}".`);
            location.reload();
        }));
    }
}

document.getElementById("chatForm").addEventListener("submit", event => {
    event.preventDefault();

    const text = chatInput.value.trim();
    if (!text) return;

    chatInput.value = "";
    sendChatMessage(user.role, user.name, text);

    if (!project || /\bnirman\b/i.test(text)) answer(text);
});

document.getElementById("nirmanLogo").addEventListener("click", () => {
    if (project && !chatInput.value.toLowerCase().startsWith("nirman")) {
        chatInput.value = "Nirman, " + chatInput.value;
    }

    chatInput.focus();
});

window.addEventListener("storage", event => {
    if (event.key === PROJECTS_KEY) {
        if (project && !openHouse.design && findProject(project.id).designId) return location.reload();
        refreshChat();
    }

    if (event.key === STORAGE_KEY && event.newValue && house) {
        house = JSON.parse(event.newValue);
        window.nirmanHouse = house;
        render();
        clearTimeout(saveTimer);
    }

    if (event.key === HISTORY_STORAGE_KEY) designHistory = loadHistory();
});

showTopBar();

if (project && !openHouse.design) showNoPlan();

if (!project && getChatMessages().length === 0) {
    nirmanSays(`This is the ${openHouse.design.name}. Drag a wall in the 2D plan, walk inside with "Inside View", or ask me. ${NIRMAN_HELP}`);
}

refreshChat();
