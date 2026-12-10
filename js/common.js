const cloudReady = new Promise(resolve => window.addEventListener("nirman:cloud-ready", resolve, { once: true }));

const LEVEL_FIELDS = ["rooms", "doors", "windows", "wallOpenings", "areas"];
let activeLevel = 0;

function prepareHouse(house) {
    if (!house.levels) {
        house.levels = [{ name: "Ground floor", ...Object.fromEntries(LEVEL_FIELDS.map(field => [field, house[field] || []])) }];
    }

    delete house.fixtures;
    house.levels.forEach(level => delete level.fixtures);

    // Bathrooms used to be locked by default, which stopped anyone from
    // editing them. Nirman has no way to lock a room by hand, so every
    // bathroom lock is that old default.
    house.levels.forEach(level => (level.rooms || []).forEach(room => {
        if (room.type === "bathroom") room.locked = false;
    }));

    for (const field of LEVEL_FIELDS) {
        delete house[field];
        Object.defineProperty(house, field, {
            get: () => house.levels[Math.min(activeLevel, house.levels.length - 1)][field] ||= [],
            set: value => house.levels[Math.min(activeLevel, house.levels.length - 1)][field] = value,
            enumerable: false,
            configurable: true
        });
    }

    return house;
}

function applyPaint(house, { target, roomId, color }) {
    if (target === "exterior") {
        if (color) house.plot.exteriorColor = color;
        else delete house.plot.exteriorColor;
        return "the outside walls";
    }

    const room = house.levels.flatMap(level => level.rooms).find(item => item.id === roomId);
    if (!room) return null;

    const field = target === "floor" ? "floorColor" : "wallColor";
    if (color) room[field] = color;
    else delete room[field];
    return `the ${room.name} ${target === "floor" ? "floor" : "walls"}`;
}

function findDoor(house, id) {
    return house.levels.flatMap(level => level.doors || []).find(door => door.id === id) || null;
}

function findDesign(id) {
    const custom = /^custom-([\d.]+)x([\d.]+)-(\d)$/.exec(id || "");
    if (custom) return makeCustomDesign(Number(custom[1]), Number(custom[2]), Number(custom[3]));
    return DESIGNS.find(design => design.id === id) || null;
}
const homePageFor = user => user.role === "architect" ? "architect.html" : "dreamer.html";
const newMessage = (from, name, text) => ({ from, name, text, time: new Date().toISOString() });

function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `images/icons.svg#${name}`);
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
}

function withIcon(element, name) {
    element.prepend(icon(name), " ");
    return element;
}

// Asks before a permanent action. Resolves to true if the person confirms.
function confirmDialog({ title, text, confirmLabel, danger = false }) {
    const dialog = makeElement("dialog", "confirm-dialog");
    const cancel = makeElement("button", "button button-light", "Cancel");
    const confirmButton = makeElement("button", danger ? "button button-danger" : "button", confirmLabel);
    const buttons = makeElement("div", "confirm-buttons");

    cancel.value = "cancel";
    confirmButton.value = "confirm";
    buttons.append(cancel, confirmButton);
    const form = makeElement("form");
    form.method = "dialog";
    form.append(makeElement("h2", "", title), makeElement("p", "", text), buttons);
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();

    return new Promise(resolve => dialog.addEventListener("close", () => {
        resolve(dialog.returnValue === "confirm");
        dialog.remove();
    }));
}

function makeButton(label, className, onClick) {
    const button = makeElement("button", className, label);
    button.addEventListener("click", onClick);
    return button;
}

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const BLOCKED_MIC = "The microphone is blocked. Click the icon at the left of the address bar, allow the microphone, and try again.";
const VOICE_ERRORS = {
    "not-allowed": BLOCKED_MIC,
    "service-not-allowed": BLOCKED_MIC,
    "audio-capture": "No microphone found. Check that your Mac allows the browser to use the microphone (System Settings → Privacy & Security → Microphone).",
    "no-speech": "I didn't hear anything. Tap the mic and try again.",
    "network": "Voice typing needs the internet. Check your connection."
};

function showToast(text) {
    const toast = makeElement("div", "toast", text);
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 6000);
}

// Moves the bars with the microphone's loudness. Resolves to a function
// that stops listening, or to null if the microphone can't be used.
async function showMicLevels(bars) {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const audio = new AudioContext();
        const analyser = audio.createAnalyser();
        analyser.fftSize = 64;
        audio.createMediaStreamSource(stream).connect(analyser);
        const levels = new Uint8Array(analyser.frequencyBinCount);
        let running = true;

        const draw = () => {
            if (!running) return;
            analyser.getByteFrequencyData(levels);
            bars.forEach((bar, i) => bar.style.height = `${4 + levels[i * 3 + 2] / 255 * 18}px`);
            requestAnimationFrame(draw);
        };
        draw();

        return () => {
            running = false;
            stream.getTracks().forEach(track => track.stop());
            audio.close();
        };
    } catch (error) {
        if (error.name === "NotAllowedError") showToast(BLOCKED_MIC);
        return null;
    }
}

function setupVoice(form, input) {
    const mic = makeElement("button", "button button-light mic-button");
    const cancel = makeButton("", "button button-light voice-cancel", () => stop(true));
    cancel.append(icon("x"));
    const bars = [1, 2, 3, 4, 5].map(() => makeElement("span"));
    const barBox = makeElement("span", "voice-bars");
    const placeholder = input.placeholder;

    barBox.append(...bars);
    mic.append(withIcon(makeElement("span", "mic-icon"), "mic"), barBox);
    mic.type = "button";
    cancel.type = "button";
    cancel.title = "Cancel";
    cancel.hidden = true;
    form.insertBefore(cancel, form.lastElementChild);
    form.insertBefore(mic, form.lastElementChild);

    if (!SpeechRecognition) {
        mic.disabled = true;
        mic.title = "Voice typing works in Chrome, Edge and Safari";
        return;
    }

    mic.title = "Speak instead of typing";

    let recognition = null;
    let stopLevels = null;
    let before = "";

    async function showLevels() {
        const listening = recognition;
        const stopMic = await showMicLevels(bars);
        if (recognition === listening) stopLevels = stopMic;
        else stopMic?.();
    }

    function start() {
        before = input.value.trim() ? `${input.value.trim()} ` : "";
        let spoken = "";

        recognition = new SpeechRecognition();
        recognition.lang = "en-IN";
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = event => {
            let guess = "";

            for (let i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) spoken += event.results[i][0].transcript;
                else guess += event.results[i][0].transcript;
            }

            input.value = before + spoken + guess;
        };
        recognition.onerror = event => VOICE_ERRORS[event.error] && showToast(VOICE_ERRORS[event.error]);
        recognition.onend = () => stop(false);
        recognition.start();

        form.classList.add("listening");
        cancel.hidden = false;
        mic.title = "Stop";
        input.placeholder = "Listening… speak now";
        showLevels();
    }

    function stop(cancelled) {
        if (!recognition) return;

        const finished = recognition;
        recognition = null;
        finished.onend = null;
        finished.onresult = null;
        finished.abort();

        if (cancelled) input.value = before.trim();

        stopLevels?.();
        stopLevels = null;

        form.classList.remove("listening");
        cancel.hidden = true;
        mic.title = "Speak instead of typing";
        input.placeholder = placeholder;
        input.focus();
    }

    mic.addEventListener("click", () => recognition ? stop(false) : start());
    form.addEventListener("submit", () => stop(false), true);
}

const MAX_SPOKEN_WORDS = 12;
const LOOSE_ENDS = ["a", "an", "the", "of", "on", "in", "to", "for", "with", "and", "or", "that", "at", "by"];

function shortSpeech(text) {
    const plain = text.replace(/\p{Extended_Pictographic}|\uFE0F/gu, "").replace(/\s+/g, " ").trim();
    const sentence = plain.split(/(?<=[.!?:])\s/)[0].replace(/:$/, ".");
    if (sentence.split(" ").length <= MAX_SPOKEN_WORDS) return sentence;

    const beforeComma = sentence.split(",")[0];
    if (beforeComma.split(" ").length <= MAX_SPOKEN_WORDS) return beforeComma;

    const words = sentence.split(" ").slice(0, MAX_SPOKEN_WORDS);
    while (LOOSE_ENDS.includes(words.at(-1).toLowerCase())) words.pop();
    return words.join(" ");
}

function speak(text) {
    if (!window.speechSynthesis) return;

    const voice = new SpeechSynthesisUtterance(shortSpeech(text));
    voice.lang = "en-IN";
    voice.rate = 1.05;
    speechSynthesis.cancel();
    speechSynthesis.speak(voice);
}

const cleanUsername = text => text.trim().toLowerCase().replace(/^@/, "");
const isValidUsername = name => /^[a-z0-9_.]{3,20}$/.test(name);

function showMyId(element, user) {
    element.textContent = `@${user.username} · ID ${user.userNumber}`;
}

function setupPeopleSearch(onFound) {
    const form = document.getElementById("peopleSearch");
    const result = document.getElementById("peopleResult");

    form.addEventListener("submit", async event => {
        event.preventDefault();
        const role = form.role.value;
        const username = cleanUsername(form.username.value);
        const label = role === "architect" ? "architect" : "dreamer";

        if (!isValidUsername(username)) return result.replaceChildren(makeElement("p", "people-miss", "Type a username: 3 to 20 letters, numbers, _ or ."));

        result.replaceChildren(makeElement("p", "hint", "Searching…"));
        const person = await cloud.findUser(username);

        if (!person || person.role !== role) {
            const other = person ? ` (@${username} is ${person.role === "architect" ? "an architect" : "a dreamer"})` : "";
            return result.replaceChildren(makeElement("p", "people-miss", `No ${label} with the username @${username}${other}.`));
        }

        const card = makeElement("div", "people-found");
        card.append(withIcon(makeElement("strong", "", person.name), "circle-check"), makeElement("span", "", ` @${person.username} · ${label} · ID ${person.userNumber}`));
        if (onFound) onFound(person, card);
        result.replaceChildren(card);
    });
}

async function switchRole() {
    await cloud.saveUser({ role: cloud.user.role === "architect" ? "dreamer" : "architect" });
    location.href = homePageFor(cloud.user);
}

function describeUser(user) {
    return `${user.name} (${user.role === "architect" ? "Architect" : "Dreamer"})`;
}

async function requireUser(role) {
    await cloudReady;
    const user = cloud.user;

    if (user && user.role && user.username && (!role || user.role === role)) return user;

    location.href = user ? "role.html" : "login.html";
    throw new Error("Not logged in with the right role, leaving this page");
}

async function logOut() {
    await cloud.signOut();
    location.href = "login.html";
}

function addMessage(projectId, from, name, text) {
    return cloud.pushToList(`projects/${projectId}`, "messages", newMessage(from, name, text));
}

function markProjectSeen(project) {
    if ((cloud.user.seen[project.id] || 0) === project.messages.length) return;
    cloud.saveUser({ seen: { ...cloud.user.seen, [project.id]: project.messages.length } });
}

function countUnread(project) {
    return project.messages.length - (cloud.user.seen[project.id] || 0);
}

async function getOpenHouse(user) {
    const params = new URLSearchParams(location.search);
    const projectId = params.get("project");
    const project = projectId && await cloud.getDoc(`projects/${projectId}`);

    if (project) {
        return { project: { id: projectId, ...project }, design: findDesign(project.designId), path: `houses/project_${projectId}` };
    }

    const design = findDesign(params.get("design")) || DESIGNS[0];
    return { project: null, design, path: `houses/solo_${user.uid}_${design.id}` };
}

function showMessages(list, messages, myRole) {
    list.replaceChildren();

    for (const message of messages) {
        const bubble = makeElement("div", `bubble from-${message.from}`);
        if (message.from === myRole) bubble.classList.add("mine");

        const time = new Date(message.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

        bubble.append(
            makeElement("div", "bubble-name", message.name),
            makeElement("div", "bubble-text", message.text),
            makeElement("div", "bubble-time", time)
        );
        list.appendChild(bubble);
    }

    list.scrollTop = list.scrollHeight;
}

function drawMiniPlan(design) {
    const house = { plot: design.plot, rooms: (design.levels ? design.levels[0] : design).rooms };
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", `0 0 ${house.plot.width} ${house.plot.length}`);
    svg.classList.add("mini-plan");

    const addRect = (x, y, width, height, fill) => {
        const rect = document.createElementNS(svgNS, "rect");
        Object.entries({ x, y, width, height, fill, stroke: "#333", "stroke-width": 0.2 })
            .forEach(([name, value]) => rect.setAttribute(name, value));
        svg.appendChild(rect);
    };

    addRect(0, 0, house.plot.width, house.plot.length, "#e8f5e9");

    for (const room of house.rooms) {
        addRect(room.x, house.plot.length - room.y - room.length, room.width, room.length, room.wet ? "lightblue" : "white");
    }

    return svg;
}

function describeDesign(design) {
    const facts = [`${design.plotWidth} × ${design.plotLength} ft plot`, `${design.bedrooms} bedroom${design.bedrooms > 1 ? "s" : ""}`];
    if (design.carpet) facts.push(`${design.carpet} sq ft`);
    if (design.floors > 1) facts.push(`${design.floors} floors`);
    return facts.join(" · ");
}

function makeDesignCard(design, buttonLabel, onClick, onPhotoClick = onClick) {
    const card = makeElement("article", design.image ? "design-card photo-card" : "design-card");
    const details = makeElement("div");

    details.append(
        makeElement("h3", "", design.name),
        makeElement("p", "", describeDesign(design)),
        makeElement("p", "", design.about),
        makeButton(buttonLabel, "button", onClick)
    );
    card.appendChild(details);

    if (design.image) {
        const photo = makeElement("img", "design-photo");
        Object.assign(photo, { src: design.image, alt: `3D view of ${design.name}`, loading: "lazy", title: "Click to walk through it in 3D" });
        photo.addEventListener("click", onPhotoClick);
        card.prepend(photo);
    } else {
        loadDesignHouse(design).then(house => house && card.prepend(drawMiniPlan(house)));
    }

    return card;
}
