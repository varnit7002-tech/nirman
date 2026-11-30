const DESIGNS = [
    { id: "family-2bhk", name: "Family home", file: "nirman_house_model.json", plotWidth: 20, plotLength: 35, bedrooms: 2, about: "2 bedrooms, one for grandma, kitchen next to the bathroom" },
    { id: "large-3bhk", name: "Big family home", file: "designs/large-3bhk.json", plotWidth: 25, plotLength: 40, bedrooms: 3, about: "3 bedrooms, a wide hall, kitchen and bathroom at the back" },
    { id: "compact-1bhk", name: "Compact home", file: "designs/compact-1bhk.json", plotWidth: 15, plotLength: 30, bedrooms: 1, about: "1 big bedroom with an attached bathroom" }
];

const USER_KEY = "nirman_user";
const PROJECTS_KEY = "nirman_projects";

const findDesign = id => DESIGNS.find(design => design.id === id) || null;
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const homePageFor = user => user.role === "architect" ? "architect.html" : "dreamer.html";

function readJSON(storage, key, fallback) {
    try {
        return JSON.parse(storage.getItem(key)) || fallback;
    } catch (error) {
        return fallback;
    }
}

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

const getUser = () => readJSON(sessionStorage, USER_KEY, null);
const saveUser = user => sessionStorage.setItem(USER_KEY, JSON.stringify(user));

function logOut() {
    sessionStorage.removeItem(USER_KEY);
    location.href = "index.html";
}

function describeUser(user) {
    return `${user.name} (${user.role === "architect" ? "Architect" : "Dreamer"})`;
}

function requireUser(role) {
    const user = getUser();

    if (user && user.role && (!role || user.role === role)) return user;

    location.href = user ? "role.html" : "index.html";
    throw new Error("Not logged in with the right role, leaving this page");
}

const getProjects = () => readJSON(localStorage, PROJECTS_KEY, []);
const saveProjects = projects => localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
const findProject = id => getProjects().find(project => project.id === id) || null;

function updateProject(id, change) {
    const projects = getProjects();
    const project = projects.find(item => item.id === id);

    if (project) {
        change(project);
        saveProjects(projects);
    }
}

function addMessage(projectId, from, name, text) {
    updateProject(projectId, project => {
        project.messages.push({ from, name, text, time: new Date().toISOString() });
    });
}

const getSeenCounts = role => readJSON(localStorage, `nirman_seen_${role}`, {});

function markProjectSeen(projectId, role) {
    const counts = getSeenCounts(role);
    counts[projectId] = findProject(projectId).messages.length;
    localStorage.setItem(`nirman_seen_${role}`, JSON.stringify(counts));
}

function countUnread(project, role) {
    return project.messages.length - (getSeenCounts(role)[project.id] || 0);
}

function getOpenHouse() {
    const params = new URLSearchParams(location.search);
    const project = findProject(params.get("project"));

    if (project) {
        return { project, design: findDesign(project.designId), storageKey: `nirman_house_${project.id}` };
    }

    const design = findDesign(params.get("design")) || DESIGNS[0];
    return { project: null, design, storageKey: `nirman_house_design_${design.id}` };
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

    fetch(design.file)
        .then(response => response.json())
        .then(data => card.prepend(drawMiniPlan(data.house)));

    return card;
}
