const mainArea = document.getElementById("mainArea");
const projectList = document.getElementById("projectList");

let user = null;
let projects = [];
let openProjectId = "";
let nirmanMessages = [];

const getMyProjects = () => projects.filter(project => project.architectUid === user.uid);
const findProject = id => projects.find(project => project.id === id);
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
    const myProjects = getMyProjects();
    projectList.replaceChildren(...(myProjects.length ? [] : [makeElement("p", "hint", "No projects yet.")]));

    for (const project of myProjects) {
        const count = countUnread(project);
        const title = makeElement("strong", "", project.name);
        title.appendChild(makeElement("span", "badge", count > 0 ? count : ""));

        const item = makeButton("", project.id === openProjectId ? "project-item active" : "project-item", () => showProjectChat(project.id));
        item.append(title, makeElement("small", "", `${project.location} · ${describeStatus(project)}`));
        item.addEventListener("dblclick", () => openFullProject(project.id));
        projectList.appendChild(item);
    }
}

function showCreateForm(dreamer) {
    useTemplate("createFormTemplate");

    if (dreamer) {
        const form = document.getElementById("createForm");
        form.dreamerName.value = dreamer.name;
        form.dreamerEmail.value = dreamer.email;
    }

    const designSelect = document.getElementById("designSelect");
    designSelect.add(new Option("Let Nirman design it from the plot size and bedrooms above", "generate"));

    for (const design of DESIGNS) {
        designSelect.add(new Option(`${design.name}: ${design.plotWidth} × ${design.plotLength} ft, ${design.bedrooms} bedroom(s)`, design.id));
    }
    designSelect.add(new Option("No plan yet (add one later)", ""));

    document.getElementById("createForm").addEventListener("submit", event => {
        event.preventDefault();

        const form = Object.fromEntries(new FormData(event.target));
        const id = cloud.newId("projects");
        const [width, length, bedrooms] = [form.plotWidth, form.plotLength, form.bedrooms].map(Number);

        if (form.designId === "generate") {
            form.designId = generateHouse(width, length, bedrooms) ? makeCustomDesign(width, length, bedrooms).id : "";
        }

        cloud.saveDoc(`projects/${id}`, {
            ...form,
            dreamerEmail: form.dreamerEmail.trim().toLowerCase(),
            architectUid: user.uid,
            architectName: user.name,
            architectEmail: user.email,
            status: "requested",
            createdAt: Date.now(),
            messages: [newMessage("nirman", "Nirman",
                `${user.name} created "${form.name}" and sent a request to ${form.dreamerName}. ` +
                `Plot ${form.plotWidth} × ${form.plotLength} ft in ${form.location}, ${form.bedrooms} bedroom(s).`)]
        });

        showProjectChat(id);
    });
}

function setupChat(onSend) {
    const input = document.getElementById("chatInput");
    input.focus();
    setupVoice(document.getElementById("chatForm"), input);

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
    document.getElementById("deleteProjectButton").addEventListener("click", () => deleteProject(projectId));
    document.getElementById("messageList").addEventListener("dblclick", () => openFullProject(projectId));

    setupChat(text => {
        addMessage(projectId, "architect", user.name, text);

        if (/nirman/i.test(text)) {
            addMessage(projectId, "nirman", "Nirman",
                "Open the project (double-click this chat) and ask me there, so you can see the change in 2D and 3D.");
        }
    });

    refreshProjectChat();
}

async function deleteProject(projectId) {
    const project = findProject(projectId);
    document.getElementById("projectMenu").open = false;

    const confirmed = await confirmDialog({
        title: `Delete "${project.name}"?`,
        text: `This permanently deletes the project for you and ${project.dreamerName}: the house, its change history and the whole chat. This can't be undone.`,
        confirmLabel: "Delete project",
        danger: true
    });
    if (!confirmed) return;

    try {
        await cloud.deleteProject(projectId);
        useTemplate("emptyTemplate");
        showToast(`"${project.name}" was deleted.`);
    } catch (error) {
        showToast(`The project could not be deleted: ${error.message}`);
    }
}

function refreshProjectChat() {
    const project = findProject(openProjectId);
    if (!project) return;

    document.getElementById("chatTitle").textContent = project.name;
    document.getElementById("chatSubtitle").textContent = `${project.location} · ${describeStatus(project)}`;
    showMessages(document.getElementById("messageList"), project.messages, "architect");
    markProjectSeen(project);
    showProjectList();
}

function showNirmanChat() {
    useTemplate("chatTemplate");
    document.getElementById("chatTitle").textContent = "Nirman";
    document.getElementById("chatSubtitle").textContent = "Your assistant";
    document.querySelector(".chat-header-actions").remove();

    setupChat(text => {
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
    nirmanMessages.push(newMessage(from, from === "nirman" ? "Nirman" : user.name, text));
    showMessages(document.getElementById("messageList"), nirmanMessages, "architect");
    if (from === "nirman") speak(text);
}

async function answer(text) {
    const logo = document.getElementById("nirmanLogo");
    logo.classList.add("thinking");

    try {
        const myProjects = getMyProjects();
        const result = await cloud.askAI(`You are Nirman, a friendly assistant for architect ${user.name} in a house design app.
Their projects: ${myProjects.map(project => `"${project.name}" (${project.location}, ${describeStatus(project)}, ${countUnread(project)} unread)`).join("; ") || "none yet"}.
Recent chat:
${nirmanMessages.slice(-12).map(message => `${message.name}: ${message.text}`).join("\n")}

New message: ${text}

Answer with JSON only: {"reply": "...", "action": "create" or "open" or "none", "projectName": "exact name from the list or empty"}
- "create" when they want to start a new project, "open" when they want to see one project (give its exact name).
- reply: one or two short, warm sentences. You can answer questions about their projects from the list above.`);

        const project = myProjects.find(item => item.name.toLowerCase() === String(result.projectName).toLowerCase());

        if (result.action === "create") showCreateForm();
        else if (result.action === "open" && project) showProjectChat(project.id);
        else nirmanSays(result.reply);
    } catch (error) {
        console.warn("AI not available, using fixed sentences:", error.message);
        answerWithFixedSentences(text);
    }

    logo.classList.remove("thinking");
}

function answerWithFixedSentences(text) {
    const words = text.toLowerCase();
    const myProjects = getMyProjects();
    const project = myProjects.find(item => words.includes(item.name.toLowerCase()));

    if (words.includes("create") || words.includes("new project")) return showCreateForm();
    if (project) return showProjectChat(project.id);

    if (words.includes("project")) {
        return nirmanSays(myProjects.length === 0
            ? "You have no projects yet. Say \"create a project\"."
            : `Your projects: ${myProjects.map(item => item.name).join(", ")}. Say "open" and the project name.`);
    }

    nirmanSays("Sorry, I am still learning. I understand: \"create a project\", \"my projects\", or \"open\" with a project name.");
}

document.getElementById("createProjectButton").addEventListener("click", () => showCreateForm());
document.getElementById("nirmanLogo").addEventListener("click", showNirmanChat);
document.getElementById("logoutButton").addEventListener("click", logOut);
document.getElementById("switchRoleButton").addEventListener("click", switchRole);

requireUser("architect").then(loggedIn => {
    user = loggedIn;
    document.getElementById("greeting").textContent = `Welcome architect ${user.name} to Nirman`;
    showMyId(document.getElementById("myId"), user);
    setupPeopleSearch((person, card) => {
        if (person.role === "dreamer") card.appendChild(makeButton("Invite to a project", "button", () => showCreateForm(person)));
    });
    useTemplate("emptyTemplate");

    cloud.watchMyProjects(list => {
        projects = list;
        if (openProjectId) refreshProjectChat();
        else showProjectList();
    });
});
