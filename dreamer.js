// ==========================================
// DREAMER HOME
// 1. A big N in the middle: tap it to talk to Nirman.
// 2. Nirman asks for the plot size and bedrooms, then shows houses.
// 3. The N moves to the top right corner, the houses fill the page,
//    and the chat gets smaller at the bottom.
// Requests from architects are under "Requests" in the top right corner.
// ==========================================

const user = requireUser("dreamer");

const messageList = document.getElementById("messageList");
const chatInput = document.getElementById("chatInput");

document.getElementById("greeting").textContent =
    `Hey ${user.name}, welcome to Nirman`;

// ------------------------------------------
// THE CONVERSATION WITH NIRMAN (saved per dreamer)
// ------------------------------------------

const CHAT_KEY = `nirman_dreamer_chat_${user.name.trim().toLowerCase()}`;

// What Nirman has learned so far, and the houses it showed.
function loadConversation() {
    try {
        const saved = JSON.parse(localStorage.getItem(CHAT_KEY));

        if (saved && Array.isArray(saved.messages)) {
            return saved;
        }
    } catch (error) {
        console.error("Unable to load the chat:", error);
    }

    return {
        messages: [],
        plotWidth: null,
        plotLength: null,
        bedrooms: null,
        designIds: []
    };
}

let conversation = loadConversation();

function saveConversation() {
    localStorage.setItem(CHAT_KEY, JSON.stringify(conversation));
}

function say(from, text) {
    conversation.messages.push({
        from,
        name: from === "nirman" ? "Nirman" : user.name,
        text,
        time: new Date().toISOString()
    });

    saveConversation();
    showMessages(messageList, conversation.messages, "dreamer");
}

// Tapping either N opens the chat. The first time, Nirman says hello.
function startTalking() {
    document.getElementById("chatSection").hidden = false;

    if (conversation.messages.length === 0) {
        say("nirman", `Hi ${user.name}! How can I help you?`);
    }

    chatInput.focus();
}

document.getElementById("bigLogo").addEventListener("click", startTalking);
document.getElementById("smallLogo").addEventListener("click", startTalking);

document.getElementById("chatForm").addEventListener("submit", event => {
    event.preventDefault();

    const text = chatInput.value.trim();

    if (!text) return;

    chatInput.value = "";
    say("dreamer", text);
    answerDreamer(text);
});

// ------------------------------------------
// NIRMAN'S ANSWERS
// Nirman understands a few kinds of sentences (no real AI yet):
//   "20 by 35"  "20x35"      → plot size
//   "2 bedrooms"  "3 bhk"    → bedrooms
//   "show all houses"        → every design
// ------------------------------------------

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5 };

function readPlotSize(words) {
    const match = words.match(
        /(\d+(?:\.\d+)?)\s*(?:x|×|\*|by)\s*(\d+(?:\.\d+)?)/
    );

    return match
        ? { width: Number(match[1]), length: Number(match[2]) }
        : null;
}

function readBedrooms(words) {
    const match = words.match(
        /(\d+|one|two|three|four|five)\s*(?:bhk|bed|bedroom|bedrooms|room|rooms)\b/
    );

    if (!match) return null;

    return NUMBER_WORDS[match[1]] || Number(match[1]);
}

function answerDreamer(text) {
    const words = text.toLowerCase();

    const plot = readPlotSize(words);
    const bedrooms = readBedrooms(words);

    if (plot) {
        conversation.plotWidth = plot.width;
        conversation.plotLength = plot.length;
    }

    if (bedrooms) {
        conversation.bedrooms = bedrooms;
    }

    saveConversation();

    if (/\ball\b/.test(words)) {
        showDesigns(
            DESIGNS.map(design => design.id),
            "Here are all the houses I have."
        );
        return;
    }

    // Nirman knows both details: show the matching houses.
    if ((plot || bedrooms) && conversation.plotWidth && conversation.bedrooms) {
        suggestHouses();
        return;
    }

    if (plot) {
        say("nirman",
            `Got it, a ${plot.width} × ${plot.length} ft plot. ` +
            "How many bedrooms do you need?");
        return;
    }

    if (bedrooms) {
        say("nirman",
            `Got it, ${bedrooms} bedroom(s). ` +
            "What is your plot size? For example: 20 by 35");
        return;
    }

    if (/\b(hi|hello|hey|namaste)\b/.test(words)) {
        say("nirman", `Hello ${user.name}! Are you thinking of building a house?`);
        return;
    }

    if (/(house|home|build|design|show|plan)/.test(words)) {
        say("nirman",
            "Tell me these details and I will show you houses:\n" +
            "• your plot size (for example: 20 by 35 ft)\n" +
            "• your room requirements (for example: 2 bedrooms)");
        return;
    }

    if (words.includes("thank")) {
        say("nirman", "You're welcome! Open any house to change it and walk inside.");
        return;
    }

    say("nirman",
        "Sorry, I am still learning. Tell me your plot size and bedrooms, " +
        "like \"20 by 35, 2 bedrooms\", or say \"show all houses\".");
}

// Pick the houses that fit the plot, closest bedroom count first.
function suggestHouses() {
    const width = conversation.plotWidth;
    const length = conversation.plotLength;
    const wanted = conversation.bedrooms;

    const fitting = DESIGNS.filter(design =>
        design.plotWidth <= width && design.plotLength <= length
    );

    const byBedrooms = (a, b) =>
        Math.abs(a.bedrooms - wanted) - Math.abs(b.bedrooms - wanted);

    if (fitting.length === 0) {
        showDesigns(
            [...DESIGNS].sort(byBedrooms).map(design => design.id),
            `None of my houses fit a ${width} × ${length} ft plot yet. ` +
            "Here are the closest ones; your architect can adjust them."
        );
        return;
    }

    fitting.sort(byBedrooms);

    const exact = fitting.filter(design => design.bedrooms === wanted);

    showDesigns(
        fitting.map(design => design.id),
        exact.length > 0
            ? `Here are houses for a ${width} × ${length} ft plot with ` +
              `${wanted} bedroom(s). Tap "Open in 2D & 3D" to change one and walk inside.`
            : `I have no house with exactly ${wanted} bedroom(s) for this plot. ` +
              "These are the closest ones."
    );
}

// ------------------------------------------
// THE HOUSE CARDS
// ------------------------------------------

function showDesigns(designIds, message) {
    conversation.designIds = designIds;
    saveConversation();

    say("nirman", message);
    showDesignCards();
}

function showDesignCards() {
    if (conversation.designIds.length === 0) return;

    // Move the N to the corner and make room for the houses.
    document.body.classList.add("exploring");
    document.getElementById("designsSection").hidden = false;

    const grid = document.getElementById("designGrid");
    grid.replaceChildren();

    for (const designId of conversation.designIds) {
        const design = findDesign(designId);

        const card = document.createElement("article");
        card.className = "design-card";

        const details = document.createElement("div");

        const title = document.createElement("h3");
        title.textContent = design.name;

        const size = document.createElement("p");
        size.textContent =
            `${design.plotWidth} × ${design.plotLength} ft plot · ` +
            `${design.bedrooms} bedroom(s)`;

        const about = document.createElement("p");
        about.textContent = design.about;

        const open = document.createElement("a");
        open.className = "button";
        open.href = `lab.html?design=${design.id}`;
        open.textContent = "Open in 2D & 3D";

        details.append(title, size, about, open);
        card.appendChild(details);
        grid.appendChild(card);

        // Add a small picture of the plan once its JSON file has loaded.
        fetch(design.file)
            .then(response => response.json())
            .then(data => card.prepend(drawMiniPlan(data.house)))
            .catch(error => console.error("Unable to load a design:", error));
    }
}

// ------------------------------------------
// REQUESTS FROM ARCHITECTS, and shared projects
// ------------------------------------------

const requestsDropdown = document.getElementById("requestsDropdown");
const moreDropdown = document.getElementById("moreDropdown");

function getMyProjects() {
    return getProjects().filter(project =>
        sameName(project.dreamerName, user.name)
    );
}

function answerRequest(project, accepted) {
    updateProject(project.id, item => {
        item.status = accepted ? "accepted" : "declined";
    });

    addMessage(
        project.id,
        "nirman",
        "Nirman",
        accepted
            ? `${user.name} accepted. Welcome to "${project.name}"! ` +
              "Talk here, and call me by name (\"Nirman, ...\") to change the plan."
            : `${user.name} declined the request.`
    );

    if (accepted) {
        location.href = `lab.html?project=${project.id}`;
    } else {
        showRequests();
    }
}

function makeDropdownItem(text) {
    const item = document.createElement("div");
    item.className = "dropdown-item";

    const words = document.createElement("div");
    words.textContent = text;
    item.appendChild(words);

    return item;
}

function makeButton(label, light, onClick) {
    const button = document.createElement("button");
    button.className = light ? "button button-light" : "button";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
}

function showRequests() {
    const projects = getMyProjects();
    const waiting = projects.filter(project => project.status === "requested");
    const accepted = projects.filter(project => project.status === "accepted");

    // The badge counts new requests and unread messages.
    const unread = accepted.reduce(
        (total, project) => total + countUnread(project, "dreamer"),
        0
    );

    const badgeCount = waiting.length + unread;
    document.getElementById("requestsBadge").textContent =
        badgeCount > 0 ? badgeCount : "";

    requestsDropdown.replaceChildren();

    const requestsTitle = document.createElement("h3");
    requestsTitle.textContent = "Requests from architects";
    requestsDropdown.appendChild(requestsTitle);

    if (waiting.length === 0) {
        requestsDropdown.appendChild(makeDropdownItem("No new requests."));
    }

    for (const project of waiting) {
        const item = makeDropdownItem(
            `${project.architectName} wants to make a shared project with you: ` +
            `"${project.name}" in ${project.location}.`
        );

        item.append(
            makeButton("Accept", false, () => answerRequest(project, true)),
            makeButton("Decline", true, () => answerRequest(project, false))
        );

        requestsDropdown.appendChild(item);
    }

    if (accepted.length === 0) return;

    const projectsTitle = document.createElement("h3");
    projectsTitle.textContent = "Your projects";
    requestsDropdown.appendChild(projectsTitle);

    for (const project of accepted) {
        const count = countUnread(project, "dreamer");

        const item = makeDropdownItem(
            `${project.name} with ${project.architectName}` +
            (count > 0 ? ` · ${count} new message(s)` : "")
        );

        item.appendChild(makeButton("Open", false, () => {
            location.href = `lab.html?project=${project.id}`;
        }));

        requestsDropdown.appendChild(item);
    }
}

document.getElementById("requestsButton").addEventListener("click", () => {
    moreDropdown.hidden = true;
    requestsDropdown.hidden = !requestsDropdown.hidden;
});

document.getElementById("moreButton").addEventListener("click", () => {
    requestsDropdown.hidden = true;
    moreDropdown.hidden = !moreDropdown.hidden;
});

document.getElementById("logoutButton").addEventListener("click", logOut);

// An architect (in another tab) sent a request or a message.
window.addEventListener("storage", event => {
    if (event.key === PROJECTS_KEY) {
        showRequests();
    }
});

// ------------------------------------------
// START: show what was there last time
// ------------------------------------------

if (conversation.messages.length > 0) {
    document.getElementById("chatSection").hidden = false;
    showMessages(messageList, conversation.messages, "dreamer");
}

showDesignCards();
showRequests();
