// ==========================================
// COMMON CODE FOR EVERY PAGE
// Who is logged in, the list of projects, the ready-made house designs,
// and drawing a chat. There is no server yet, so everything is saved in
// the browser (localStorage). Open two tabs to be the architect in one
// and the dreamer in the other: they share the same projects.
// ==========================================

// The house designs Nirman can show. Each one is a JSON file.
const DESIGNS = [
    {
        id: "family-2bhk",
        name: "Family home",
        file: "nirman_house_model.json",
        plotWidth: 20,
        plotLength: 35,
        bedrooms: 2,
        about: "2 bedrooms, one for grandma, kitchen next to the bathroom"
    },
    {
        id: "large-3bhk",
        name: "Big family home",
        file: "designs/large-3bhk.json",
        plotWidth: 25,
        plotLength: 40,
        bedrooms: 3,
        about: "3 bedrooms, a wide hall, kitchen and bathroom at the back"
    },
    {
        id: "compact-1bhk",
        name: "Compact home",
        file: "designs/compact-1bhk.json",
        plotWidth: 15,
        plotLength: 30,
        bedrooms: 1,
        about: "1 big bedroom with an attached bathroom"
    }
];

function findDesign(designId) {
    return DESIGNS.find(design => design.id === designId) || null;
}

// ------------------------------------------
// THE LOGGED-IN PERSON
// Kept in sessionStorage, so every browser tab can be a different person.
// ------------------------------------------

const USER_KEY = "nirman_user";

function getUser() {
    try {
        return JSON.parse(sessionStorage.getItem(USER_KEY));
    } catch (error) {
        return null;
    }
}

function saveUser(user) {
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

function logOut() {
    sessionStorage.removeItem(USER_KEY);
    location.href = "index.html";
}

// "Ravi (Dreamer)"
function describeUser(user) {
    if (!user) return "Guest";
    if (!user.role) return user.name;

    return `${user.name} (${user.role === "architect" ? "Architect" : "Dreamer"})`;
}

// Pages that need a logged-in person (with a role) call this first.
function requireUser(role) {
    const user = getUser();

    if (!user) {
        location.href = "index.html";
    } else if (!user.role || (role && user.role !== role)) {
        location.href = "role.html";
    } else {
        return user;
    }

    // Stop the rest of the page's script; the browser is leaving anyway.
    throw new Error("Not logged in with the right role, leaving this page");
}

function homePageFor(user) {
    return user && user.role === "architect"
        ? "architect.html"
        : "dreamer.html";
}

// Names are compared without caring about capitals or extra spaces.
function sameName(a, b) {
    return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

// ------------------------------------------
// PROJECTS
// A project joins one architect and one dreamer:
// {
//   id, name, location, plotWidth, plotLength, bedrooms, notes,
//   designId,          which house it starts from ("" = no plan yet)
//   architectName, dreamerName,
//   status,            "requested", "accepted" or "declined"
//   messages: [{ from, name, text, time }]
// }
// ------------------------------------------

const PROJECTS_KEY = "nirman_projects";

function getProjects() {
    try {
        const list = JSON.parse(localStorage.getItem(PROJECTS_KEY));
        return Array.isArray(list) ? list : [];
    } catch (error) {
        return [];
    }
}

function saveProjects(projects) {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
}

function findProject(projectId) {
    return getProjects().find(project => project.id === projectId) || null;
}

// Load the newest copy of one project, change it, save it.
function updateProject(projectId, change) {
    const projects = getProjects();
    const project = projects.find(item => item.id === projectId);

    if (!project) return null;

    change(project);
    saveProjects(projects);

    return project;
}

// from: "architect", "dreamer" or "nirman"
function addMessage(projectId, from, name, text) {
    return updateProject(projectId, project => {
        project.messages.push({
            from,
            name,
            text,
            time: new Date().toISOString()
        });
    });
}

// How many messages of each project the architect (or the dreamer) has
// read. Kept apart from the projects on purpose: two tabs saving the
// whole project list at the same moment could erase a new message.
function getSeenCounts(role) {
    try {
        return JSON.parse(localStorage.getItem(`nirman_seen_${role}`)) || {};
    } catch (error) {
        return {};
    }
}

function markProjectSeen(projectId, role) {
    const counts = getSeenCounts(role);
    counts[projectId] = findProject(projectId).messages.length;
    localStorage.setItem(`nirman_seen_${role}`, JSON.stringify(counts));
}

function countUnread(project, role) {
    return project.messages.length - (getSeenCounts(role)[project.id] || 0);
}

// ------------------------------------------
// WHICH HOUSE IS OPEN in lab.html
//   lab.html?project=p123   a shared project (architect + dreamer)
//   lab.html?design=large-3bhk   a dreamer exploring a design alone
// Each one saves its own copy of the house, so changes never mix.
// ------------------------------------------

function getOpenHouse() {
    const params = new URLSearchParams(location.search);
    const project = findProject(params.get("project"));

    if (project) {
        return {
            project,
            design: findDesign(project.designId),
            storageKey: `nirman_house_${project.id}`
        };
    }

    const design = findDesign(params.get("design")) || DESIGNS[0];

    return {
        project: null,
        design,
        storageKey: `nirman_house_design_${design.id}`
    };
}

// ------------------------------------------
// CHAT BUBBLES (WhatsApp style)
// My messages on the right, everyone else's on the left.
// ------------------------------------------

function formatTime(isoTime) {
    return new Date(isoTime).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit"
    });
}

function showMessages(listElement, messages, myRole) {
    listElement.replaceChildren();

    for (const message of messages) {
        const bubble = document.createElement("div");
        bubble.className = `bubble from-${message.from}`;

        if (message.from === myRole) {
            bubble.classList.add("mine");
        }

        const name = document.createElement("div");
        name.className = "bubble-name";
        name.textContent = message.name;

        const text = document.createElement("div");
        text.className = "bubble-text";
        text.textContent = message.text;

        const time = document.createElement("div");
        time.className = "bubble-time";
        time.textContent = formatTime(message.time);

        bubble.append(name, text, time);
        listElement.appendChild(bubble);
    }

    // Always show the newest message.
    listElement.scrollTop = listElement.scrollHeight;
}

// ------------------------------------------
// SMALL PLAN PICTURE for the design cards
// ------------------------------------------

function drawMiniPlan(house) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");

    svg.setAttribute("viewBox", `0 0 ${house.plot.width} ${house.plot.length}`);
    svg.classList.add("mini-plan");

    const plot = document.createElementNS(svgNS, "rect");
    plot.setAttribute("width", house.plot.width);
    plot.setAttribute("height", house.plot.length);
    plot.setAttribute("fill", "#e8f5e9");
    svg.appendChild(plot);

    for (const room of house.rooms) {
        const rect = document.createElementNS(svgNS, "rect");

        // Same flip as the big plan: the road (front) is at the bottom.
        rect.setAttribute("x", room.x);
        rect.setAttribute("y", house.plot.length - room.y - room.length);
        rect.setAttribute("width", room.width);
        rect.setAttribute("height", room.length);
        rect.setAttribute("fill", room.wet ? "lightblue" : "white");
        rect.setAttribute("stroke", "#333");
        rect.setAttribute("stroke-width", 0.2);
        svg.appendChild(rect);
    }

    return svg;
}
