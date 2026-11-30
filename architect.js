// ==========================================
// ARCHITECT HOME
// Left: "Create project" and the list of old projects.
// Right: empty, the create form, a project's chat, or a chat with Nirman.
// ==========================================

const user = requireUser("architect");

const mainArea = document.getElementById("mainArea");
const projectList = document.getElementById("projectList");

// Which project's chat is open on the right ("" = none).
let openProjectId = "";

// The chat with Nirman on this page is not saved; it is only a helper.
let nirmanMessages = [];

document.getElementById("greeting").textContent =
    `Welcome architect ${user.name} to Nirman`;

document.getElementById("logoutButton").addEventListener("click", logOut);

// Show one of the <template>s from architect.html in the right area.
function useTemplate(templateId) {
    const template = document.getElementById(templateId);
    mainArea.replaceChildren(template.content.cloneNode(true));
}

function getMyProjects() {
    return getProjects().filter(project =>
        sameName(project.architectName, user.name)
    );
}

function describeStatus(project) {
    if (project.status === "requested") {
        return `Waiting for ${project.dreamerName} to accept`;
    }

    if (project.status === "declined") {
        return `${project.dreamerName} declined the request`;
    }

    return `With ${project.dreamerName}`;
}

// ------------------------------------------
// LEFT: the list of old projects
// ------------------------------------------

function showProjectList() {
    projectList.replaceChildren();

    const projects = getMyProjects();

    if (projects.length === 0) {
        const empty = document.createElement("p");
        empty.className = "hint";
        empty.textContent = "No projects yet.";
        projectList.appendChild(empty);
        return;
    }

    for (const project of projects) {
        const item = document.createElement("button");
        item.className = "project-item";

        if (project.id === openProjectId) {
            item.classList.add("active");
        }

        const title = document.createElement("strong");
        title.textContent = project.name;

        const unread = document.createElement("span");
        unread.className = "badge";
        const count = countUnread(project, "architect");
        unread.textContent = count > 0 ? count : "";
        title.appendChild(unread);

        const status = document.createElement("small");
        status.textContent = `${project.location} · ${describeStatus(project)}`;

        item.append(title, status);

        item.addEventListener("click", () => showProjectChat(project.id));
        item.addEventListener("dblclick", () => openFullProject(project.id));

        projectList.appendChild(item);
    }
}

// ------------------------------------------
// RIGHT: empty
// ------------------------------------------

function showEmpty() {
    openProjectId = "";
    useTemplate("emptyTemplate");
    showProjectList();
}

// ------------------------------------------
// RIGHT: create project form
// ------------------------------------------

function showCreateForm() {
    openProjectId = "";
    useTemplate("createFormTemplate");
    showProjectList();

    const designSelect = document.getElementById("designSelect");

    for (const design of DESIGNS) {
        const option = document.createElement("option");
        option.value = design.id;
        option.textContent =
            `${design.name}: ${design.plotWidth} × ${design.plotLength} ft, ` +
            `${design.bedrooms} bedroom(s)`;
        designSelect.appendChild(option);
    }

    const noPlan = document.createElement("option");
    noPlan.value = "";
    noPlan.textContent = "No plan yet (add one later)";
    designSelect.appendChild(noPlan);

    document.getElementById("createForm").addEventListener("submit", event => {
        event.preventDefault();

        const form = new FormData(event.target);

        const project = {
            id: `p${Date.now()}`,
            name: form.get("name").trim(),
            dreamerName: form.get("dreamerName").trim(),
            location: form.get("location").trim(),
            plotWidth: Number(form.get("plotWidth")),
            plotLength: Number(form.get("plotLength")),
            bedrooms: Number(form.get("bedrooms")),
            budget: form.get("budget").trim(),
            notes: form.get("notes").trim(),
            designId: form.get("designId"),
            architectName: user.name,
            status: "requested",
            messages: []
        };

        const projects = getProjects();
        projects.unshift(project);
        saveProjects(projects);

        addMessage(
            project.id,
            "nirman",
            "Nirman",
            `${user.name} created "${project.name}" and sent a request to ` +
            `${project.dreamerName}. Plot ${project.plotWidth} × ` +
            `${project.plotLength} ft in ${project.location}, ` +
            `${project.bedrooms} bedroom(s).`
        );

        showProjectChat(project.id);
    });
}

// ------------------------------------------
// RIGHT: one project's chat
// ------------------------------------------

function openFullProject(projectId) {
    location.href = `lab.html?project=${projectId}`;
}

function showProjectChat(projectId) {
    openProjectId = projectId;
    useTemplate("chatTemplate");

    const project = findProject(projectId);

    document.getElementById("chatTitle").textContent = project.name;

    const openButton = document.getElementById("openProjectButton");
    openButton.href = `lab.html?project=${projectId}`;

    const messageList = document.getElementById("messageList");
    messageList.addEventListener("dblclick", () => openFullProject(projectId));

    document.getElementById("chatForm").addEventListener("submit", event => {
        event.preventDefault();

        const input = document.getElementById("chatInput");
        const text = input.value.trim();

        if (!text) return;

        addMessage(projectId, "architect", user.name, text);

        // Nirman changes the plan only inside the full project.
        if (/nirman/i.test(text)) {
            addMessage(
                projectId,
                "nirman",
                "Nirman",
                "Open the project (double-click this chat) and ask me there, " +
                "so you can see the change in 2D and 3D."
            );
        }

        input.value = "";
        refreshProjectChat();
    });

    refreshProjectChat();
}

// Redraw the open chat with the newest messages and mark them as read.
function refreshProjectChat() {
    const project = findProject(openProjectId);

    if (!project) return;

    document.getElementById("chatSubtitle").textContent =
        `${project.location} · ${describeStatus(project)}`;

    showMessages(
        document.getElementById("messageList"),
        project.messages,
        "architect"
    );

    markProjectSeen(openProjectId, "architect");
    showProjectList();
}

// ------------------------------------------
// RIGHT: talking to Nirman (tap the N)
// ------------------------------------------

function showNirmanChat() {
    openProjectId = "";
    useTemplate("chatTemplate");
    showProjectList();

    document.getElementById("chatTitle").textContent = "Nirman";
    document.getElementById("chatSubtitle").textContent = "Your assistant";
    document.getElementById("openProjectButton").remove();

    if (nirmanMessages.length === 0) {
        addNirmanMessage(
            "nirman",
            `Hi ${user.name}! How can I help you? You can say ` +
            `"create a project" or "open" with a project name.`
        );
    }

    const input = document.getElementById("chatInput");
    input.focus();

    document.getElementById("chatForm").addEventListener("submit", event => {
        event.preventDefault();

        const text = input.value.trim();

        if (!text) return;

        input.value = "";
        addNirmanMessage("architect", text);
        answerArchitect(text);
    });

    refreshNirmanChat();
}

function addNirmanMessage(from, text) {
    nirmanMessages.push({
        from,
        name: from === "nirman" ? "Nirman" : user.name,
        text,
        time: new Date().toISOString()
    });

    refreshNirmanChat();
}

function refreshNirmanChat() {
    const messageList = document.getElementById("messageList");

    if (messageList) {
        showMessages(messageList, nirmanMessages, "architect");
    }
}

// Nirman understands a few fixed sentences (no real AI yet).
function answerArchitect(text) {
    const words = text.toLowerCase();
    const projects = getMyProjects();

    if (words.includes("create") || words.includes("new project")) {
        showCreateForm();
        return;
    }

    const project = projects.find(item =>
        words.includes(item.name.toLowerCase())
    );

    if (project) {
        showProjectChat(project.id);
        return;
    }

    if (words.includes("project")) {
        addNirmanMessage(
            "nirman",
            projects.length === 0
                ? "You have no projects yet. Say \"create a project\"."
                : "Your projects: " +
                  projects.map(item => item.name).join(", ") +
                  ". Say \"open\" and the project name."
        );
        return;
    }

    addNirmanMessage(
        "nirman",
        "Sorry, I am still learning. I understand: \"create a project\", " +
        "\"my projects\", or \"open\" with a project name."
    );
}

// ------------------------------------------
// START
// ------------------------------------------

document.getElementById("createProjectButton")
    .addEventListener("click", showCreateForm);

document.getElementById("nirmanLogo")
    .addEventListener("click", showNirmanChat);

// Another tab (the dreamer) changed a project: show it straight away.
window.addEventListener("storage", event => {
    if (event.key !== PROJECTS_KEY) return;

    if (openProjectId) {
        refreshProjectChat();
    } else {
        showProjectList();
    }
});

showEmpty();
