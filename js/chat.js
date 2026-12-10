const messageList = document.getElementById("messageList");
const chatInput = document.getElementById("chatInput");
const NIRMAN_HELP = "I can:\n" +
    "• make a room bigger or smaller: \"make bedroom 1 bigger\", \"make the kitchen 2 ft wider\"\n" +
    "• open or close a door: \"close the main door\"\n" +
    "• add a room: \"add a study 10 by 12\", \"add a gym 12 by 10\", \"add a room next to the kitchen\"\n" +
    "• change rooms: \"split bedroom 1\", \"merge the passage with bedroom 2\", \"delete the passage\", \"rename bedroom 2 to study\"\n" +
    "• add doors and windows: \"add a window to the kitchen\"\n" +
    "• mark small areas: \"add a pooja ghar in the hall\"\n" +
    "• add floors: \"add a floor\", \"add a terrace\", \"go to the first floor\"\n" +
    "• check the rules: \"check the rules\"\n" +
    "• tell you what changed: \"what changed?\", or take it back: \"undo\"";

let project = null;
let chatMessages = [];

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
        modeBadge.replaceChildren(icon("users"), ` Shared project with ${partner}: everyone in this project sees every change`);
        chatInput.placeholder = "Message (say \"Nirman\" to ask it)";
        document.getElementById("deleteProjectButton").hidden = user.role !== "architect";
        document.getElementById("resetBuildingButton").hidden = !openHouse.design;
    } else {
        document.getElementById("deleteProjectButton").hidden = true;
        document.body.classList.add("solo-mode");
        document.getElementById("projectName").textContent = openHouse.design.name;
        modeBadge.replaceChildren(icon("user"), " Just exploring on your own: only you see these changes");
        chatInput.placeholder = "Ask Nirman";
    }
}

function sendChatMessage(from, name, text) {
    if (project) addMessage(project.id, from, name, text);
    else cloud.pushToList(openHouse.path, "chat", newMessage(from, name, text));
}

const WALLS = { any: ["right", "left", "top", "bottom"], width: ["right", "left"], length: ["top", "bottom"] };

function nirmanSays(text) {
    sendChatMessage("nirman", "Nirman", text);
    speak(text);
    return text;
}

function showChat(messages) {
    chatMessages = messages || [];
    showMessages(messageList, chatMessages, user.role);
}

async function answer(text) {
    if (!house) return nirmanSays("There is no plan in this project yet. The architect can pick one on the left.");

    const logo = document.getElementById("nirmanLogo");
    logo.classList.add("thinking");

    let reply;
    try {
        reply = nirmanSays(runAIPlan(await cloud.askAI(projectPrompt(text))));
    } catch (error) {
        console.warn("AI not available, using fixed sentences:", error.message);
        reply = nirmanSays(answerWithFixedSentences(text));
    }

    logo.classList.remove("thinking");
    return reply;
}

function projectPrompt(text) {
    const roomName = id => house.rooms.find(room => room.id === id)?.name;
    const rooms = house.rooms.map(room =>
        `- ${room.id}: ${room.name} (${room.type}), ${describeSize(room.width, room.length)} ft${room.locked ? ", locked by the architect" : ""}`);
    const doors = (house.doors || []).map(door =>
        `- ${door.id}: ${roomName(door.roomId)} door${door.id === "mainDoor" ? " (main entrance)" : ""}, ${door.isOpen ? "open" : "closed"}`);
    const recentChat = chatMessages.slice(-12).map(message => `${message.name}: ${message.text}`);
    const place = project
        ? `They are in the shared project "${project.name}" (${project.location}) between architect ${project.architectName} and dreamer ${project.dreamerName}.`
        : `The dreamer is exploring the "${openHouse.design.name}" design alone.`;

    return `You are Nirman, a friendly assistant inside a house design app used by architects and families ("dreamers").
You are talking to ${describeUser(user)}. ${place}
Plot: ${house.plot.width} x ${house.plot.length} ft. Floors: ${house.levels.map(level => level.name).join(", ")}. Now showing the ${house.levels[activeLevel].name} (rooms below are on this floor).
Rooms:
${rooms.join("\n")}
Doors:
${doors.join("\n")}
Marked areas:
${(house.areas || []).map(area => `- ${area.name} in ${roomName(area.roomId)}`).join("\n") || "none"}
Rules check now:
${rulesText()}
Recent changes:
${historyText()}
Recent chat:
${recentChat.join("\n")}

New message: ${text}

Answer with JSON only: {"reply": "...", "actions": [...]}
Possible actions:
{"type": "resize", "roomId": "<id>", "grow": true or false, "feet": <number, default 1>, "direction": "any" or "width" or "length"}
{"type": "door", "doorId": "<id>", "open": true or false}
{"type": "split", "roomId": "<id>"} to divide a room into two
{"type": "merge", "roomId": "<id>", "otherRoomId": "<id>"} to join two rooms that share a whole wall
{"type": "delete", "roomId": "<id>"}
{"type": "rename", "roomId": "<id>", "name": "<new name>"}
{"type": "addDoor", "roomId": "<id>"} or {"type": "addWindow", "roomId": "<id>"}
{"type": "addRoom", "name": "<room name>", "width": <feet>, "length": <feet>, "nearRoomId": "<id, optional>"} to add a new room in empty space
{"type": "addArea", "roomId": "<id>", "name": "<area name>"} to mark a small area inside a room, like a pooja ghar or wardrobe
{"type": "removeArea", "name": "<area name>"}
{"type": "addFloor"} to add a floor on top (with stairs)
{"type": "addTerrace"} to add an open roof terrace on top
{"type": "showFloor", "floor": <0 for ground, 1 for first...>}
{"type": "undo"} to take back the last change
{"type": "rules"} to show the rules check
{"type": "history"} to show the recent changes
Use only ids from the lists above, and "actions": [] when no change is asked for.
The app checks every change against the setbacks, minimum room sizes and locked rooms, and shows the exact result after your reply.
So keep "reply" to one or two short, warm sentences and never invent sizes.
When "actions" is not empty, never say the change is done; say you are trying it (like "Let me try making the kitchen wider."), because the app adds whether it worked.
If something cannot be done, say so kindly and suggest talking to the architect.`;
}

function runAIPlan(plan) {
    const results = (plan.actions || []).map(action => {
        const room = house.rooms.find(item => item.id === action.roomId);
        const door = (house.doors || []).find(item => item.id === action.doorId);
        const feet = Math.min(Math.abs(Number(action.feet)) || 1, 10);

        if (action.type === "resize" && room) return resizeRoom(room, action.grow === false ? -feet : feet, WALLS[action.direction] || WALLS.any);
        const other = house.rooms.find(item => item.id === action.otherRoomId);

        if (action.type === "door" && door) return setDoor(door, action.open !== false);
        if (action.type === "split" && room) return splitRoom(room, byNirman());
        if (action.type === "merge" && room && other) return mergeRooms(room, other, byNirman());
        if (action.type === "delete" && room) return deleteRoom(room, byNirman());
        if (action.type === "rename" && room) return renameRoom(room, action.name, byNirman());
        if (action.type === "addDoor" && room) return addItemSomewhere("door", room, byNirman());
        if (action.type === "addWindow" && room) return addItemSomewhere("window", room, byNirman());
        if (action.type === "addRoom") return addRoomSomewhere(action.name, [Number(action.width) || 10, Number(action.length) || 10], house.rooms.find(item => item.id === action.nearRoomId), byNirman());
        if (action.type === "addArea" && room) return addAreaSomewhere(room, action.name, byNirman());
        if (action.type === "removeArea") return removeNamedArea(action.name);
        if (action.type === "addFloor") return addFloor(byNirman());
        if (action.type === "addTerrace") return addTerrace(byNirman());
        if (action.type === "showFloor" && house.levels[action.floor]) {
            switchLevel(action.floor);
            return `Now showing the ${house.levels[action.floor].name}.`;
        }
        if (action.type === "undo") return undo();
        if (action.type === "rules") return rulesText();
        if (action.type === "history") return historyText();
        return "";
    });

    return [plan.reply, ...results].filter(Boolean).join("\n\n");
}

function rulesText() {
    return getRuleGroups().map(([group, results]) =>
        `${group}:\n${results.map(result => `${ruleWord(result)}: ${result.text}`).join("\n")}`).join("\n\n");
}

function historyText() {
    const latest = designHistory.slice(0, 3).map(entry =>
        `• ${entry.action} by ${entry.by}${entry.changes.length ? `: ${entry.changes.join("; ")}` : ""}`);
    return latest.length ? `The latest changes:\n${latest.join("\n")}` : "Nothing has changed yet.";
}

const byNirman = () => `Nirman (asked by ${user.name})`;

function removeNamedArea(name) {
    const area = (house.areas || []).find(item => item.name.toLowerCase() === String(name).toLowerCase());
    return area ? removeArea(area, byNirman()) : `I can't find an area called ${name}.`;
}

function answerWithFixedSentences(text) {
    const words = text.toLowerCase();
    const room = findRoomInText(words);
    const added = words.match(/add (?:a |an |one )?(door|window)/);
    const rename = text.match(/rename (.+?) (?:to|as) (.+)/i);

    const floorWords = { ground: 0, first: 1, second: 2, third: 3 };
    const goTo = words.match(/\b(ground|first|second|third) floor\b/);
    if (/\b(go to|show|open) (the )?terrace\b/.test(words) && house.levels.at(-1).terrace) {
        switchLevel(house.levels.length - 1);
        return "Now showing the Terrace.";
    }

    if (/\b(add|build|make) (a |an |the )?(roof )?terrace\b/.test(words)) return addTerrace(byNirman());
    if (/\b(add|build|make) (a |another |one more |an? extra )?(floor|storey|story)\b/.test(words)) return addFloor(byNirman());
    if (goTo && /\b(go|show|open|switch|take)\b/.test(words)) {
        const index = floorWords[goTo[1]];
        if (index >= house.levels.length) return `There is no ${goTo[1]} floor yet. Say "add a floor".`;
        switchLevel(index);
        return `Now showing the ${house.levels[index].name}.`;
    }

    if (/\bundo\b/.test(words)) return undo();
    if (added) return room ? addItemSomewhere(added[1], room, byNirman()) : `Which room? For example: "add a ${added[1]} to bedroom 1".`;
    if (/\b(split|divide)\b/.test(words)) return room ? splitRoom(room, byNirman()) : "Which room should I split? For example: \"split bedroom 1\".";

    if (/\b(merge|join|combine)\b/.test(words)) {
        const rooms = findRoomsInText(words);
        return rooms.length >= 2 ? mergeRooms(rooms[0], rooms[1], byNirman()) : "Which two rooms? For example: \"merge the passage with bedroom 2\".";
    }

    if (rename) {
        const renamed = findRoomInText(rename[1].toLowerCase());
        return renamed ? renameRoom(renamed, rename[2].replace(/[."']+$/, ""), byNirman()) : "Which room? For example: \"rename bedroom 2 to study\".";
    }

    const namedArea = (house.areas || []).find(area => words.includes(area.name.toLowerCase()));
    if (/\b(delete|remove)\b/.test(words) && namedArea) return removeArea(namedArea, byNirman());

    const newRoom = words.match(/\b(?:add|build|make|create) (?:a |an |one )?(?:new |more |another |extra )?((?:guest |store |pooja |puja |study |gaming |game |dining |utility )?room|bedroom|study|store|bathroom|toilet|kitchen|office|gym|balcony)\b(?:.*?(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?))?/);
    if (newRoom && !/\b(in|inside) (the )?\w/.test(words) && !/(bigger|larger|wider|longer|smaller|narrower|shorter)/.test(words)) {
        const size = newRoom[2] ? [Number(newRoom[2]), Number(newRoom[3])] : undefined;
        const name = newRoom[1] === "room" ? "New room" : newRoom[1];
        return addRoomSomewhere(name, size, room, byNirman());
    }

    const newArea = !added && !/(bigger|larger|wider|longer|smaller|narrower|shorter)/.test(words) && text.match(/(?:add|make|mark|create) (?:a |an )?(.+?) (?:in|inside|to) (?:the )?(.+)/i);
    if (newArea) {
        const areaRoom = findRoomInText(newArea[2].toLowerCase());
        return areaRoom ? addAreaSomewhere(areaRoom, newArea[1], byNirman()) : "Which room? For example: \"add a pooja ghar in the hall\".";
    }

    if (/\b(delete|remove)\b/.test(words) && room && !/door|window/.test(words)) return deleteRoom(room, byNirman());
    const grow = /(bigger|larger|wider|longer|increase|expand)/.test(words);
    const shrink = /(smaller|narrower|shorter|reduce|decrease)/.test(words);

    if (words.includes("door")) {
        const doors = house.doors || [];
        const door = words.includes("main") ? doors.find(item => item.id === "mainDoor") : room && doors.find(item => item.roomId === room.id);
        return door ? setDoor(door, !words.includes("close")) : "Which door? For example: \"close the main door\" or \"open the kitchen door\".";
    }

    if (grow || shrink) {
        if (!room) return "Which room? For example: \"make bedroom 1 bigger\".";

        const amount = Number((words.match(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)/) || [])[1] || 1);
        const direction = /(wider|narrower)/.test(words) ? "width" : /(longer|shorter)/.test(words) ? "length" : "any";
        return resizeRoom(room, grow ? amount : -amount, WALLS[direction]);
    }

    if (/(rule|check)/.test(words)) return rulesText();
    if (/(changed|history|remember)/.test(words)) return historyText();
    if (room && /(size|big|area)/.test(words)) return `${room.name} is ${describeSize(room.width, room.length)} ft = ${formatNumber(room.width * room.length)} sq ft.`;
    if (/\b(hi|hello|hey|help|namaste)\b/.test(words)) return `Hi ${user.name}! ${NIRMAN_HELP}`;

    return `Sorry, I am still learning. ${NIRMAN_HELP}`;
}

function findRoomsInText(words) {
    const text = words.replace(/\bone\b/g, "1").replace(/\btwo\b/g, "2").replace(/\bthree\b/g, "3");
    const found = [];

    for (const room of house.rooms) {
        const fullName = room.name.toLowerCase();

        for (const name of [fullName.replace(/\(.*\)/, "").trim(), (fullName.match(/\((.*)\)/) || [])[1]]) {
            const index = name ? text.indexOf(name) : -1;
            if (index >= 0) found.push({ room, index, length: name.length });
        }
    }

    const chosen = [];

    for (const match of found.sort((a, b) => b.length - a.length)) {
        const clashes = chosen.some(other => other.room === match.room ||
            (match.index < other.index + other.length && other.index < match.index + match.length));
        if (!clashes) chosen.push(match);
    }

    if (chosen.length === 0) {
        const TYPE_WORDS = { living: /\b(hall|living)\b/, bedroom: /\bbedroom\b/, kitchen: /\bkitchen\b/, bathroom: /\b(bathroom|toilet)\b/, passage: /\bpassage\b/ };

        for (const [type, words] of Object.entries(TYPE_WORDS)) {
            const ofType = house.rooms.filter(room => room.type === type);
            if (ofType.length === 1 && words.test(text)) chosen.push({ room: ofType[0], index: text.search(words), length: 0 });
        }
    }

    return chosen.sort((a, b) => a.index - b.index).map(match => match.room);
}

function findRoomInText(words) {
    const rooms = findRoomsInText(words);
    return rooms.sort((a, b) => b.name.length - a.name.length)[0] || null;
}

function resizeRoom(room, amount, walls) {
    if (room.locked) return `${room.name} is locked by the architect, so I can't change it.`;

    let best = null;

    for (const wall of walls) {
        dragging = startDrag(room, wall);
        if (!dragging) continue;

        const movement = findValidMovement(amount);
        if (!best || Math.abs(movement) > Math.abs(best.movement)) best = { drag: dragging, movement };
    }

    dragging = null;

    if (!best || Math.abs(best.movement) < EPSILON) {
        return `I can't make ${room.name} ${amount > 0 ? "bigger" : "smaller"}: it would break the setbacks, ` +
            "a minimum room size or a locked room.";
    }

    rememberForUndo();
    dragging = best.drag;
    moveWall(best.movement);
    const changes = describeRoomChanges(dragging.originals);
    dragging = null;

    addHistoryEntry("Resized rooms", changes, `Nirman (asked by ${user.name})`);
    selectionID = room.id;
    render();
    saveHouse();

    const partly = Math.abs(best.movement) < Math.abs(amount) - EPSILON ? " That is as far as the rules allow." : "";
    const warnings = getRulesResults().filter(result => !result.ok).map(result => `\nNote: ${result.text}`).join("");

    return `Done! ${changes.join("; ")}.${partly} The 2D plan and the 3D house are updated.${warnings}`;
}

function setDoor(door, open) {
    const doorRoom = house.rooms.find(item => item.id === door.roomId);

    if (door.isOpen === open) return `The ${doorRoom.name} door is already ${open ? "open" : "closed"}.`;

    rememberForUndo();
    door.isOpen = open;
    addHistoryEntry(open ? "Opened a door" : "Closed a door", [`${doorRoom.name} door`], `Nirman (asked by ${user.name})`);
    render();
    saveHouse();

    return `Done! The ${doorRoom.name} door is ${open ? "open" : "closed"} now.`;
}

function showNoPlan() {
    document.getElementById("twoDPanel").hidden = true;
    document.getElementById("threeDPanel").hidden = true;
    document.getElementById("noPlanPanel").hidden = false;

    const noPlanText = document.getElementById("noPlanText");

    noPlanText.textContent = "Pick a starting plan for this project:";

    const custom = makeCustomDesign(Number(project.plotWidth), Number(project.plotLength), Number(project.bedrooms));
    const fitting = DESIGNS.filter(design => design.plotWidth <= custom.plotWidth && design.plotLength <= custom.plotLength)
        .sort((a, b) => Math.abs(a.bedrooms - custom.bedrooms) - Math.abs(b.bedrooms - custom.bedrooms) || b.carpet - a.carpet)
        .slice(0, 6);
    const ready = fitting.length ? fitting : DESIGNS.slice(0, 3);
    const choices = generateHouse(custom.plotWidth, custom.plotLength, custom.bedrooms) ? [custom, ...ready] : ready;

    for (const design of choices) {
        document.getElementById("planChoices").appendChild(makeDesignCard(design, "Use this plan", async () => {
            await Promise.all([
                cloud.saveDoc(`projects/${project.id}`, { designId: design.id }),
                addMessage(project.id, "nirman", "Nirman", `${user.name} added the plan "${design.name}".`)
            ]);
            location.reload();
        }));
    }
}

function startChat() {
    project = openHouse.project;
    showTopBar();
    setupVoice(document.getElementById("chatForm"), chatInput);

    if (project) {
        if (!openHouse.design) showNoPlan();

        cloud.watchDoc(`projects/${project.id}`, data => {
            if (!data) return leaveDeletedProject();
            if (Boolean(openHouse.design) !== Boolean(data.designId)) return location.reload();
            showChat(data.messages);
            markProjectSeen({ id: project.id, ...data });
        }, leaveDeletedProject);
    } else {
        cloud.watchDoc(openHouse.path, data => showChat(data?.chat));

        cloud.getDoc(openHouse.path).then(data => {
            if (!data?.chat?.length) {
                nirmanSays(`This is the ${openHouse.design.name}. Drag a wall in the 2D plan, walk inside with "Inside View", or ask me. ${NIRMAN_HELP}`);
            }
        });
    }
}

function leaveDeletedProject() {
    showToast(`${project.architectName} deleted this project.`);
    setTimeout(() => location.href = homePageFor(user), 2500);
}

async function resetBuilding() {
    document.getElementById("projectMenu").open = false;
    const confirmed = await confirmDialog(project ? {
        title: "Reset the building?",
        text: "This removes the whole house from this project: every floor, room, door, window and piece of furniture, and its change history. " +
            "The project, its members and the chat stay, and you can pick a new starting plan. This can't be undone.",
        confirmLabel: "Reset building",
        danger: true
    } : {
        title: "Start this house again?",
        text: `This throws away all your changes and puts the house back to the ready-made "${openHouse.design.name}". This can't be undone.`,
        confirmLabel: "Start again",
        danger: true
    });
    if (!confirmed) return;

    clearTimeout(saveTimer);
    try {
        if (project) {
            await cloud.resetProjectPlan(project.id, newMessage("nirman", "Nirman", `${user.name} reset the building. Pick a new starting plan to design the house again.`));
        } else {
            await cloud.replaceFields(openHouse.path, { house: null, history: [] });
        }
        location.reload();
    } catch (error) {
        showToast(`The building could not be reset: ${error.message}`);
    }
}

async function deleteProject() {
    document.getElementById("projectMenu").open = false;
    const confirmed = await confirmDialog({
        title: `Delete "${project.name}"?`,
        text: `This permanently deletes the project for you and ${project.dreamerName}: the house, its change history and the whole chat. This can't be undone.`,
        confirmLabel: "Delete project",
        danger: true
    });
    if (!confirmed) return;

    clearTimeout(saveTimer);
    try {
        await cloud.deleteProject(project.id);
        location.href = homePageFor(user);
    } catch (error) {
        showToast(`The project could not be deleted: ${error.message}`);
    }
}

document.getElementById("resetBuildingButton").addEventListener("click", resetBuilding);
document.getElementById("deleteProjectButton").addEventListener("click", deleteProject);

document.getElementById("chatForm").addEventListener("submit", event => {
    event.preventDefault();

    const text = chatInput.value.trim();
    if (!text) return;

    chatInput.value = "";
    sendChatMessage(user.role, user.name, text);

    if (!project || /\bnirman\b/i.test(text)) answer(text);
});

document.body.classList.add("show-plan");

for (const tab of document.querySelectorAll("#panelTabs button")) {
    tab.addEventListener("click", () => {
        document.body.classList.remove("show-plan", "show-chat", "show-3d");
        document.body.classList.add(`show-${tab.dataset.show}`);
        document.querySelectorAll("#panelTabs button").forEach(other => other.classList.toggle("active", other === tab));
        window.dispatchEvent(new Event("resize"));
    });
}

const voiceDialog = document.getElementById("voiceDialog");
const voiceMainButton = document.getElementById("voiceMainButton");
let voiceRecognition = null;
let stopVoiceLevels = null;

function showVoiceState(state, { status, heard = "", reply = "", button = "" }) {
    voiceDialog.dataset.state = state;
    document.getElementById("voiceStatus").textContent = status;
    document.getElementById("voiceHeard").textContent = heard && `“${heard}”`;
    document.getElementById("voiceReply").textContent = reply;
    voiceMainButton.textContent = button;
    voiceMainButton.hidden = !button;
}

function stopVoiceListening() {
    if (voiceRecognition) {
        voiceRecognition.onend = null;
        voiceRecognition.onresult = null;
        voiceRecognition.onerror = null;
        voiceRecognition.abort();
        voiceRecognition = null;
    }
    stopVoiceLevels?.();
    stopVoiceLevels = null;
}

async function askNirmanByVoice(text) {
    stopVoiceListening();
    showVoiceState("thinking", { status: "Nirman is thinking…", heard: text });

    const question = project && !/\bnirman\b/i.test(text) ? `Nirman, ${text}` : text;
    sendChatMessage(user.role, user.name, question);
    const reply = await answer(question);

    if (voiceDialog.open) showVoiceState("reply", { status: "Nirman says", heard: text, reply, button: "Ask again" });
}

function startVoiceListening() {
    stopVoiceListening();

    if (!SpeechRecognition) {
        showVoiceState("error", {
            status: "Voice isn't available in this browser",
            reply: "Talking to Nirman works in Chrome, Edge and Safari. You can still type to Nirman in the chat."
        });
        return;
    }

    const recognition = new SpeechRecognition();
    let spoken = "";
    recognition.lang = "en-IN";
    recognition.interimResults = true;

    recognition.onresult = event => {
        spoken = [...event.results].map(result => result[0].transcript).join("");
        showVoiceState("listening", { status: "Listening…", heard: spoken, button: "Done" });
    };
    recognition.onerror = event => {
        stopVoiceListening();
        showVoiceState("error", {
            status: event.error === "no-speech" ? "I didn't hear anything" : "Voice isn't working",
            reply: VOICE_ERRORS[event.error] || `Voice stopped because of an error (${event.error}). You can type to Nirman in the chat.`,
            button: "Try again"
        });
    };
    recognition.onend = () => {
        voiceRecognition = null;
        if (spoken.trim()) askNirmanByVoice(spoken.trim());
        else showNothingHeard();
    };

    voiceRecognition = recognition;
    recognition.start();
    showVoiceState("listening", { status: "Listening…", reply: "Ask anything, like “make the kitchen bigger”.", button: "Done" });
    showMicLevels(document.querySelectorAll("#voiceBars span")).then(stop => {
        if (voiceRecognition === recognition) stopVoiceLevels = stop;
        else stop?.();
    });
}

function showNothingHeard() {
    stopVoiceListening();
    showVoiceState("error", { status: "I didn't hear anything", reply: VOICE_ERRORS["no-speech"], button: "Try again" });
}

function closeVoice() {
    stopVoiceListening();
    window.speechSynthesis?.cancel();
    voiceDialog.close();
}

document.getElementById("nirmanLogo").addEventListener("click", () => {
    voiceDialog.showModal();
    startVoiceListening();
});

voiceMainButton.addEventListener("click", () => {
    if (voiceDialog.dataset.state === "listening") voiceRecognition?.stop();
    else startVoiceListening();
});

document.getElementById("voiceTypeButton").addEventListener("click", () => {
    closeVoice();
    document.querySelector("#panelTabs [data-show=chat]")?.click();
    if (project && !/^nirman/i.test(chatInput.value)) chatInput.value = `Nirman, ${chatInput.value}`;
    chatInput.focus();
});

document.getElementById("voiceClose").addEventListener("click", closeVoice);
voiceDialog.addEventListener("cancel", stopVoiceListening);
