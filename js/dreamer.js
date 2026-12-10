const messageList = document.getElementById("messageList");
const chatInput = document.getElementById("chatInput");
const requestsDropdown = document.getElementById("requestsDropdown");
const moreDropdown = document.getElementById("moreDropdown");
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, single: 1, double: 2 };
const FEATURE_WORDS = [
    ["pooja", /pooja|puja|mandir|prayer/], ["study", /study|office/], ["utility", /utility|wash area/],
    ["dressing room", /dressing|closet|wardrobe/], ["stairs", /stairs|staircase/], ["lobby", /lobby/]
];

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

function parseSearch(text) {
    const words = text.toLowerCase().replace(/,/g, "");
    const count = word => NUMBER_WORDS[word] || Number(word);
    const plot = words.match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*|by)\s*(\d+(?:\.\d+)?)/);
    const beds = words.match(/(\d+|one|two|three|four|five)\s*(?:bhk|bed|beds|bedroom|bedrooms)\b/);
    const baths = words.match(/(\d+|one|two|three|four)\s*(?:bath|baths|bathroom|bathrooms|toilets?)\b/);
    const floors = words.match(/(\d+|one|two|three|single|double)\s*(?:floor|floors|storey|storeys|story|stories)\b/);
    const under = words.match(/(?:under|below|less than|within|upto|up to|max|maximum|at most)\s*(\d{3,5})/);
    const over = words.match(/(?:over|above|more than|at least|min|minimum|bigger than)\s*(\d{3,5})/);
    const around = !under && !over && words.match(/(\d{3,5})\s*(?:sq|square|sqft|carpet)/);

    const search = {
        plot: plot && [Number(plot[1]), Number(plot[2])],
        bedrooms: beds && count(beds[1]),
        bathrooms: baths && count(baths[1]),
        floors: /duplex/.test(words) ? 2 : floors && count(floors[1]),
        create: /\b(make|create|build|design|construct|want|need)\b/.test(words),
        target: under ? Number(under[1]) * 0.95 : over ? Number(over[1]) * 1.08 : around ? Number(around[1]) : null,
        maxArea: under ? Number(under[1]) : around ? Math.round(Number(around[1]) * 1.15) : null,
        minArea: over ? Number(over[1]) : around ? Math.round(Number(around[1]) * 0.85) : null,
        features: FEATURE_WORDS.filter(([, pattern]) => pattern.test(words)).map(([name]) => name)
    };

    const found = Object.values(search).some(value => Array.isArray(value) ? value.length : value);
    return found || /\b(house|houses|home|homes|plan|plans|design|designs|show|all)\b/.test(words) ? search : null;
}

function matchesSearch(design, search) {
    const checks = [
        !search.plot || (design.plotWidth <= search.plot[0] && design.plotLength <= search.plot[1]),
        !search.bedrooms || design.bedrooms === search.bedrooms,
        !search.bathrooms || design.bathrooms >= search.bathrooms,
        !search.floors || design.floors === search.floors,
        !search.maxArea || design.carpet <= search.maxArea,
        !search.minArea || design.carpet >= search.minArea,
        ...search.features.map(feature => design.features.some(name => name.includes(feature)))
    ];
    return checks.filter(ok => !ok).length;
}

function describeSearch(search) {
    const parts = [];
    if (search.bedrooms) parts.push(`with ${search.bedrooms} bedroom${search.bedrooms > 1 ? "s" : ""}`);
    if (search.maxArea && search.minArea) parts.push(`around ${Math.round((search.maxArea / 1.15))} sq ft`);
    else if (search.maxArea) parts.push(`under ${search.maxArea} sq ft`);
    else if (search.minArea) parts.push(`over ${search.minArea} sq ft`);
    if (search.plot) parts.push(`for a ${search.plot[0]} × ${search.plot[1]} plot`);
    if (search.floors) parts.push(`on ${search.floors} floor${search.floors > 1 ? "s" : ""}`);
    if (search.bathrooms) parts.push(`${parts.length ? "and" : "with"} ${search.bathrooms}+ bathrooms`);
    if (search.features.length) parts.push(`with a ${search.features.join(" and ")}`);
    return parts.join(" ");
}

function searchHouses(search) {
    const ranked = DESIGNS.map(design => ({ design, misses: matchesSearch(design, search) }))
        .sort((a, b) => a.misses - b.misses || Math.abs(a.design.carpet - (search.maxArea || a.design.carpet)) - Math.abs(b.design.carpet - (search.maxArea || b.design.carpet)));
    const exact = ranked.filter(item => item.misses === 0).map(item => item.design);
    const wanted = describeSearch(search);
    const forArea = search.create && search.target && !search.plot && (search.floors || 1) === 1 && designForArea(search.target, search.bedrooms);
    if (forArea) {
        return showDesigns([forArea, ...(exact.length ? exact : ranked.slice(0, 5).map(item => item.design))],
            `I designed a ${forArea.carpet} sq ft house with ${forArea.bedrooms} bedroom${forArea.bedrooms > 1 ? "s" : ""}. ` +
            `It is the first card, on a ${forArea.plotWidth} × ${forArea.plotLength} ft plot; ready houses of that size follow. Click a picture to walk inside.`);
    }

    const custom = search.plot && search.bedrooms && generateHouse(search.plot[0], search.plot[1], search.bedrooms)
        ? [makeCustomDesign(search.plot[0], search.plot[1], search.bedrooms)] : [];

    if (custom.length > 0) {
        return showDesigns([...custom, ...exact.length ? exact : ranked.slice(0, 5).map(item => item.design)],
            `I designed a house ${wanted}: it is the first card. Click a picture to walk inside.`);
    }

    if (exact.length > 0) {
        const houses = exact.length === 1 ? "1 house" : `${exact.length} houses`;
        return showDesigns(exact, wanted
            ? `Here ${exact.length === 1 ? "is" : "are"} ${houses} ${wanted}. Click a picture to walk inside.`
            : `Here are all ${houses} I have. Click a picture to walk inside.`);
    }

    showDesigns(ranked.slice(0, 6).map(item => item.design),
        `No exact match, so here are the closest houses. I looked for houses ${wanted}.`);
}

async function answer(text) {
    const search = parseSearch(text);
    if (search) return searchHouses(search);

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

    if (/\b(hi|hello|hey|namaste)\b/.test(words)) return say("nirman", `Hello ${user.name}! Tell me what house you want, like "2 BHK under 900 sq ft".`);
    if (words.includes("thank")) return say("nirman", "You're welcome! Click any picture to walk inside.");

    say("nirman", "Sorry, I didn't get that. Try \"make a 1500 sq ft house\", \"3 bedrooms\", \"30 by 40 plot\", \"duplex with pooja\" or \"show all houses\".");
}

function suggestHouses() {
    searchHouses({ plot: [conversation.plotWidth, conversation.plotLength], bedrooms: conversation.bedrooms, features: [] });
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
    messageList.scrollTop = messageList.scrollHeight;

    const grid = document.getElementById("designGrid");
    grid.replaceChildren(...conversation.designIds.map(id =>
        makeDesignCard(findDesign(id), "Walk through", () => location.href = `walk.html?design=${id}`)));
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
        const card = makeElement("article", "project-card");
        const cover = makeElement("div", "project-cover");
        const body = makeElement("div", "project-body");
        const plot = project.plotWidth && project.plotLength
            ? `${project.plotWidth} × ${project.plotLength} ft plot · ${project.bedrooms} bedroom${Number(project.bedrooms) === 1 ? "" : "s"}`
            : "";

        cover.append(icon("house"), makeElement("span", count > 0 ? "project-chip unread" : "project-chip", count > 0 ? `${count} new` : "Shared"));
        body.append(
            makeElement("h3", "", project.name),
            makeElement("p", "", `${project.location} · Architect ${project.architectName}`),
            makeElement("p", "", plot),
            makeButton("Open project", "button", () => location.href = `lab.html?project=${project.id}`)
        );
        card.append(cover, body);
        return card;
    }));
}

document.getElementById("bigLogo").addEventListener("click", startTalking);
document.getElementById("smallLogo").addEventListener("click", startTalking);
document.getElementById("logoutButton").addEventListener("click", logOut);
document.getElementById("switchRoleButton").addEventListener("click", switchRole);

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
    showMyId(document.getElementById("myId"), user);
    setupPeopleSearch();

    if (conversation.messages.length > 0) {
        document.getElementById("chatSection").hidden = false;
        showMessages(messageList, conversation.messages, "dreamer");
    }

    showDesignCards();
    cloud.watchMyProjects(showProjects);
});
