const messageList = document.getElementById("messageList");
const chatInput = document.getElementById("chatInput");
const requestsDropdown = document.getElementById("requestsDropdown");
const moreDropdown = document.getElementById("moreDropdown");
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5 };

let user = null;
let conversation = null;

function say(from, text) {
    conversation.messages.push(newMessage(from, from === "nirman" ? "Nirman" : user.name, text));
    cloud.saveUser({ dreamerChat: conversation });
    showMessages(messageList, conversation.messages, "dreamer");
    if (from === "nirman") speak(text);
}

function startTalking() {
    document.getElementById("chatSection").hidden = false;
    if (conversation.messages.length === 0) say("nirman", `Hi ${user.name}! How can I help you?`);
    chatInput.focus();
}

async function answer(text) {
    const logos = document.querySelectorAll(".nirman-logo");
    logos.forEach(logo => logo.classList.add("thinking"));

    try {
        const result = await cloud.askAI(dreamerPrompt(text));
        const learned = ["plotWidth", "plotLength", "bedrooms"].filter(key => Number(result[key]) > 0 && Number(result[key]) !== conversation[key]);
        learned.forEach(key => conversation[key] = Number(result[key]));

        const allKnown = conversation.plotWidth && conversation.plotLength && conversation.bedrooms;

        if (result.showAll) showDesigns(DESIGNS, result.reply || "Here are all the houses I have.");
        else if (allKnown && (learned.length > 0 || result.showHouses)) suggestHouses();
        else say("nirman", result.reply);
    } catch (error) {
        console.warn("AI not available, using fixed sentences:", error.message);
        answerWithFixedSentences(text);
    }

    logos.forEach(logo => logo.classList.remove("thinking"));
}

function dreamerPrompt(text) {
    const known = value => value || "unknown";
    const designs = DESIGNS.map(design => `- ${design.name}: ${design.plotWidth} x ${design.plotLength} ft plot, ${design.bedrooms} bedroom(s), ${design.about}`);
    const recentChat = conversation.messages.slice(-12).map(message => `${message.name}: ${message.text}`);

    return `You are Nirman, a friendly assistant that helps a family (a "dreamer") find a house design to start from.
You are talking to ${user.name}.
Known so far: plot ${known(conversation.plotWidth)} x ${known(conversation.plotLength)} ft, bedrooms: ${known(conversation.bedrooms)}.
Designs the app can show:
${designs.join("\n")}
Recent chat:
${recentChat.join("\n")}

New message: ${text}

Answer with JSON only: {"reply": "...", "plotWidth": number or null, "plotLength": number or null, "bedrooms": number or null, "showHouses": true or false, "showAll": true or false}
- Fill plotWidth, plotLength and bedrooms only with numbers the dreamer said (feet; "20 by 35" means 20 and 35; "2BHK" means 2 bedrooms).
- showHouses: true when they want to see houses again.
- showAll: true only when they ask to see every house.
- reply: one or two short, warm sentences. If the plot size or the number of bedrooms is missing, ask for it. Do not describe the houses yourself; the app shows them.`;
}

function answerWithFixedSentences(text) {
    const words = text.toLowerCase();
    const plot = words.match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*|by)\s*(\d+(?:\.\d+)?)/);
    const rooms = words.match(/(\d+|one|two|three|four|five)\s*(?:bhk|bed|bedroom|bedrooms|room|rooms)\b/);
    const bedrooms = rooms && (NUMBER_WORDS[rooms[1]] || Number(rooms[1]));

    if (plot) [conversation.plotWidth, conversation.plotLength] = [Number(plot[1]), Number(plot[2])];
    if (bedrooms) conversation.bedrooms = bedrooms;

    if (/\ball\b/.test(words)) return showDesigns(DESIGNS, "Here are all the houses I have.");
    if ((plot || bedrooms) && conversation.plotWidth && conversation.bedrooms) return suggestHouses();
    if (plot) return say("nirman", `Got it, a ${plot[1]} × ${plot[2]} ft plot. How many bedrooms do you need?`);
    if (bedrooms) return say("nirman", `Got it, ${bedrooms} bedroom(s). What is your plot size? For example: 20 by 35`);
    if (/\b(hi|hello|hey|namaste)\b/.test(words)) return say("nirman", `Hello ${user.name}! Are you thinking of building a house?`);

    if (/(house|home|build|design|show|plan)/.test(words)) {
        return say("nirman", "Tell me these details and I will show you houses:\n" +
            "• your plot size (for example: 20 by 35 ft)\n" +
            "• your room requirements (for example: 2 bedrooms)");
    }

    if (words.includes("thank")) return say("nirman", "You're welcome! Open any house to change it and walk inside.");

    say("nirman", "Sorry, I am still learning. Tell me your plot size and bedrooms, like \"20 by 35, 2 bedrooms\", or say \"show all houses\".");
}

function suggestHouses() {
    const { plotWidth: width, plotLength: length, bedrooms: wanted } = conversation;
    const closest = (a, b) => Math.abs(a.bedrooms - wanted) - Math.abs(b.bedrooms - wanted);
    const fitting = DESIGNS.filter(design => design.plotWidth <= width && design.plotLength <= length).sort(closest);

    if (generateHouse(width, length, wanted)) {
        return showDesigns([makeCustomDesign(width, length, wanted), ...fitting],
            `I designed a house for your exact ${width} × ${length} ft plot with ${wanted} bedroom(s): it is the first card.` +
            (fitting.length ? " The others are ready-made houses that also fit." : "") +
            " Open one to change it and walk inside.");
    }

    if (fitting.length === 0) {
        return showDesigns([...DESIGNS].sort(closest),
            `None of my houses fit a ${width} × ${length} ft plot yet. Here are the closest ones; an architect can adjust them.`);
    }

    showDesigns(fitting, fitting.some(design => design.bedrooms === wanted)
        ? `Here are houses for a ${width} × ${length} ft plot with ${wanted} bedroom(s). Open one to change it and walk inside.`
        : `I have no house with exactly ${wanted} bedroom(s) for this plot. These are the closest ones.`) +
        ` This plot is too small for me to design ${wanted} bedroom(s) myself, so these are ready-made ones.`;
}

function showDesigns(designs, message) {
    conversation.designIds = designs.map(design => design.id);
    say("nirman", message);
    showDesignCards();
}

function showDesignCards() {
    if (conversation.designIds.length === 0) return;

    document.body.classList.add("exploring");
    document.getElementById("designsSection").hidden = false;

    const grid = document.getElementById("designGrid");
    grid.replaceChildren(...conversation.designIds.map(id =>
        makeDesignCard(findDesign(id), "Explore on my own", () => location.href = `lab.html?design=${id}`)));
}

async function answerRequest(project, accepted) {
    await Promise.all([
        cloud.saveDoc(`projects/${project.id}`, { status: accepted ? "accepted" : "declined", dreamerUid: user.uid }),
        addMessage(project.id, "nirman", "Nirman", accepted
            ? `${user.name} accepted. Welcome to "${project.name}"! Talk here, and call me by name ("Nirman, ...") to change the plan.`
            : `${user.name} declined the request.`)
    ]);

    if (accepted) location.href = `lab.html?project=${project.id}`;
}

function showProjects(allProjects) {
    const projects = allProjects.filter(project => project.dreamerEmail === user.email);
    const waiting = projects.filter(project => project.status === "requested");
    const shared = projects.filter(project => project.status === "accepted");
    const unread = shared.reduce((total, project) => total + countUnread(project), 0);

    document.getElementById("requestsBadge").textContent = waiting.length + unread || "";

    requestsDropdown.replaceChildren(makeElement("h3", "", "Requests from architects"));
    if (waiting.length === 0) requestsDropdown.appendChild(makeElement("div", "dropdown-item", "No new requests."));

    for (const project of waiting) {
        const item = makeElement("div", "dropdown-item",
            `${project.architectName} wants to make a shared project with you: "${project.name}" in ${project.location}.`);
        item.append(
            makeButton("Accept", "button", () => answerRequest(project, true)),
            makeButton("Decline", "button button-light", () => answerRequest(project, false))
        );
        requestsDropdown.appendChild(item);
    }

    document.getElementById("projectsSection").hidden = shared.length === 0;
    document.getElementById("projectGrid").replaceChildren(...shared.map(project => {
        const count = countUnread(project);
        const card = makeElement("article", "design-card project-card");
        const details = makeElement("div");

        details.append(
            makeElement("h3", "", project.name),
            makeElement("p", "", `With architect ${project.architectName} · ${project.location}`),
            makeElement("p", "", count > 0 ? `${count} new message(s)` : "No new messages"),
            makeButton("Open shared project", "button", () => location.href = `lab.html?project=${project.id}`)
        );
        card.appendChild(details);
        return card;
    }));
}

document.getElementById("bigLogo").addEventListener("click", startTalking);
document.getElementById("smallLogo").addEventListener("click", startTalking);
document.getElementById("logoutButton").addEventListener("click", logOut);

document.getElementById("requestsButton").addEventListener("click", () => {
    moreDropdown.hidden = true;
    requestsDropdown.hidden = !requestsDropdown.hidden;
});

document.getElementById("moreButton").addEventListener("click", () => {
    requestsDropdown.hidden = true;
    moreDropdown.hidden = !moreDropdown.hidden;
});

document.getElementById("chatForm").addEventListener("submit", event => {
    event.preventDefault();

    const text = chatInput.value.trim();
    if (!text) return;

    chatInput.value = "";
    say("dreamer", text);
    answer(text);
});

requireUser("dreamer").then(loggedIn => {
    user = loggedIn;
    setupVoice(document.getElementById("chatForm"), chatInput);
    conversation = user.dreamerChat || { messages: [], plotWidth: null, plotLength: null, bedrooms: null, designIds: [] };
    document.getElementById("greeting").textContent = `Hey ${user.name}, welcome to Nirman`;

    if (conversation.messages.length > 0) {
        document.getElementById("chatSection").hidden = false;
        showMessages(messageList, conversation.messages, "dreamer");
    }

    showDesignCards();
    cloud.watchMyProjects(showProjects);
});
