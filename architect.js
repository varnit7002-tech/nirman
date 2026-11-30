const user = requireUser("architect");
const mainArea = document.getElementById("mainArea");
const projectList = document.getElementById("projectList");

let openProjectId = "";
let nirmanMessages = [];

document.getElementById("greeting").textContent = `Welcome architect ${user.name} to Nirman`;

const getMyProjects = () => getProjects().filter(project => sameName(project.architectName, user.name));
const openFullProject = id => location.href = `lab.html?project=${id}`;

function useTemplate(templateId, projectId = "") {
    openProjectId = projectId;
    mainArea.replaceChildren(document.getElementById(templateId).content.cloneNode(true));
    showProjectList();
}

function describeStatus(project) {
    if (project.status === "requested") return `Waiting for ${project.dreamerName} to accept`;
    if (project.status === "declined") return `${project.dreamerName} declined the request`;
    return `With ${project.dreamerName}`;
}

function showProjectList() {
    const projects = getMyProjects();
    projectList.replaceChildren(...(projects.length ? [] : [makeElement("p", "hint", "No projects yet.")]));

    for (const project of projects) {
        const count = countUnread(project, "architect");
        const title = makeElement("strong", "", project.name);
        title.appendChild(makeElement("span", "badge", count > 0 ? count : ""));

        const item = makeButton("", project.id === openProjectId ? "project-item active" : "project-item", () => showProjectChat(project.id));
        item.append(title, makeElement("small", "", `${project.location} · ${describeStatus(project)}`));
        item.addEventListener("dblclick", () => openFullProject(project.id));
        projectList.appendChild(item);
    }
}

function showCreateForm() {
    useTemplate("createFormTemplate");

    const designSelect = document.getElementById("designSelect");

    for (const design of DESIGNS) {
        designSelect.add(new Option(`${design.name}: ${design.plotWidth} × ${design.plotLength} ft, ${design.bedrooms} bedroom(s)`, design.id));
    }
    designSelect.add(new Option("No plan yet (add one later)", ""));

    document.getElementById("createForm").addEventListener("submit", event => {
        event.preventDefault();

        const form = Object.fromEntries(new FormData(event.target));
        const project = {
            ...form,
            id: `p${Date.now()}`,
            architectName: user.name,
            status: "requested",
            messages: []
        };

        saveProjects([project, ...getProjects()]);
        addMessage(project.id, "nirman", "Nirman",
            `${user.name} created "${project.name}" and sent a request to ${project.dreamerName}. ` +
            `Plot ${project.plotWidth} × ${project.plotLength} ft in ${project.location}, ${project.bedrooms} bedroom(s).`);

        showProjectChat(project.id);
    });
}

function setupChat(title, onSend) {
    document.getElementById("chatTitle").textContent = title;

    const input = document.getElementById("chatInput");
    input.focus();

    document.getElementById("chatForm").addEventListener("submit", event => {
        event.preventDefault();

        const text = input.value.trim();
        if (!text) return;

        input.value = "";
        onSend(text);
    });
}

function showProjectChat(projectId) {
    useTemplate("chatTemplate", projectId);

    document.getElementById("openProjectButton").addEventListener("click", () => openFullProject(projectId));
    document.getElementById("messageList").addEventListener("dblclick", () => openFullProject(projectId));

    setupChat(findProject(projectId).name, text => {
        addMessage(projectId, "architect", user.name, text);

        if (/nirman/i.test(text)) {
            addMessage(projectId, "nirman", "Nirman",
                "Open the project (double-click this chat) and ask me there, so you can see the change in 2D and 3D.");
        }

        refreshProjectChat();
    });

    refreshProjectChat();
}

function refreshProjectChat() {
    const project = findProject(openProjectId);
    if (!project) return;

    document.getElementById("chatSubtitle").textContent = `${project.location} · ${describeStatus(project)}`;
    showMessages(document.getElementById("messageList"), project.messages, "architect");
    markProjectSeen(openProjectId, "architect");
    showProjectList();
}

function showNirmanChat() {
    useTemplate("chatTemplate");
    document.getElementById("chatSubtitle").textContent = "Your assistant";
    document.getElementById("openProjectButton").remove();

    setupChat("Nirman", text => {
        nirmanSays(text, "architect");
        answer(text);
    });

    if (nirmanMessages.length === 0) {
        nirmanSays(`Hi ${user.name}! How can I help you? You can say "create a project" or "open" with a project name.`);
    } else {
        showMessages(document.getElementById("messageList"), nirmanMessages, "architect");
    }
}

function nirmanSays(text, from = "nirman") {
    nirmanMessages.push({ from, name: from === "nirman" ? "Nirman" : user.name, text, time: new Date().toISOString() });
    showMessages(document.getElementById("messageList"), nirmanMessages, "architect");
}

function answer(text) {
    const words = text.toLowerCase();
    const projects = getMyProjects();
    const project = projects.find(item => words.includes(item.name.toLowerCase()));

    if (words.includes("create") || words.includes("new project")) return showCreateForm();
    if (project) return showProjectChat(project.id);

    if (words.includes("project")) {
        return nirmanSays(projects.length === 0
            ? "You have no projects yet. Say \"create a project\"."
            : `Your projects: ${projects.map(item => item.name).join(", ")}. Say "open" and the project name.`);
    }

    nirmanSays("Sorry, I am still learning. I understand: \"create a project\", \"my projects\", or \"open\" with a project name.");
}

document.getElementById("createProjectButton").addEventListener("click", showCreateForm);
document.getElementById("nirmanLogo").addEventListener("click", showNirmanChat);
document.getElementById("logoutButton").addEventListener("click", logOut);

window.addEventListener("storage", event => {
    if (event.key !== PROJECTS_KEY) return;
    if (openProjectId) refreshProjectChat();
    else showProjectList();
});

useTemplate("emptyTemplate");
