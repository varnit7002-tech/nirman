const DESIGNS = [
    { id: "family-2bhk", name: "Family home", file: "nirman_house_model.json", plotWidth: 20, plotLength: 35, bedrooms: 2, about: "2 bedrooms, one for grandma, kitchen next to the bathroom" },
    { id: "large-3bhk", name: "Big family home", file: "designs/large-3bhk.json", plotWidth: 25, plotLength: 40, bedrooms: 3, about: "3 bedrooms, a wide hall, kitchen and bathroom at the back" },
    { id: "compact-1bhk", name: "Compact home", file: "designs/compact-1bhk.json", plotWidth: 15, plotLength: 30, bedrooms: 1, about: "1 big bedroom with an attached bathroom" }
];

const cloudReady = new Promise(resolve => window.addEventListener("nirman:cloud-ready", resolve, { once: true }));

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

function makeButton(label, className, onClick) {
    const button = makeElement("button", className, label);
    button.addEventListener("click", onClick);
    return button;
}

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let spokenMessage = false;

function setupVoice(form, input) {
    if (!SpeechRecognition) return;

    const mic = makeButton("🎤", "button button-light mic-button", () => {
        const recognition = new SpeechRecognition();
        recognition.lang = "en-IN";

        recognition.onresult = event => {
            input.value = event.results[0][0].transcript;
            spokenMessage = true;
            form.requestSubmit();
        };
        recognition.onend = () => mic.classList.remove("listening");

        mic.classList.add("listening");
        recognition.start();
    });

    mic.type = "button";
    mic.title = "Speak to Nirman";
    form.insertBefore(mic, form.lastElementChild);
}

function speak(text) {
    if (!spokenMessage || !window.speechSynthesis) return;

    spokenMessage = false;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/[✅⚠️🔒•]/g, "")));
}

function describeUser(user) {
    return `${user.name} (${user.role === "architect" ? "Architect" : "Dreamer"})`;
}

async function requireUser(role) {
    await cloudReady;
    const user = cloud.user;

    if (user && user.role && (!role || user.role === role)) return user;

    location.href = user ? "role.html" : "index.html";
    throw new Error("Not logged in with the right role, leaving this page");
}

async function logOut() {
    await cloud.signOut();
    location.href = "index.html";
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

function drawMiniPlan(house) {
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

function makeDesignCard(design, buttonLabel, onClick) {
    const card = makeElement("article", "design-card");
    const details = makeElement("div");

    details.append(
        makeElement("h3", "", design.name),
        makeElement("p", "", `${design.plotWidth} × ${design.plotLength} ft plot · ${design.bedrooms} bedroom(s)`),
        makeElement("p", "", design.about),
        makeButton(buttonLabel, "button", onClick)
    );
    card.appendChild(details);

    loadDesignHouse(design).then(house => house && card.prepend(drawMiniPlan(house)));

    return card;
}
