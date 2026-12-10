const data = JSON.parse(sessionStorage.getItem("nirmanReport") || "null");
const report = document.getElementById("report");

function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    parent.appendChild(element);
    return element;
}

function ruleIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.innerHTML = `<use href="images/icons.svg#${name}"/>`;
    return svg;
}

function page() {
    return add(report, "section", undefined, "page");
}

function coverPage() {
    const cover = page();
    add(cover, "p", "NIRMAN · House report · Concept only", "brand");
    add(cover, "h1", data.title);
    add(cover, "p", `${data.by} · ${data.date}`, "muted");

    const view = add(cover, "img", undefined, "view-3d");
    view.src = data.view3D;
    view.alt = "3D view of the house";

    const facts = add(cover, "dl", undefined, "facts");
    const fact = (name, value) => {
        add(facts, "dt", name);
        add(facts, "dd", value);
    };
    fact("Plot", `${data.plot.width} × ${data.plot.length} ft (${data.plot.width * data.plot.length} sq ft)`);
    fact("Floors", String(data.floors.length));
    fact("Rooms", String(data.floors.reduce((total, floor) => total + floor.rooms.length, 0)));
    fact("Built-up area", `${data.builtUp} sq ft of rooms`);
    fact("Estimate", data.cost);
}

function floorPage(floor) {
    const sheet = page();
    add(sheet, "h2", floor.name);

    const plan = add(sheet, "img", undefined, "plan");
    plan.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(floor.svg)}`;
    plan.alt = `${floor.name} plan`;

    const table = add(sheet, "table");
    const head = add(add(table, "thead"), "tr");
    ["Room", "Size (ft)", "Area (sq ft)"].forEach(name => add(head, "th", name));
    const body = add(table, "tbody");

    for (const room of floor.rooms) {
        const row = add(body, "tr");
        add(row, "td", room.name);
        add(row, "td", `${room.width} × ${room.length}`);
        add(row, "td", String(Math.round(room.width * room.length)));
    }
}

function rulesPage() {
    const sheet = page();
    add(sheet, "h2", "Planning checks");

    for (const { group, results } of data.rules) {
        add(sheet, "h3", group);
        for (const result of results) add(sheet, "p", ` ${result.text}`, result.ok ? "rule" : "rule problem").prepend(ruleIcon(result.icon));
    }

    add(sheet, "p", "Sizes and light follow India's National Building Code 2016 (approximate). This is a planning picture, not a construction drawing: check it with your architect and engineer.", "muted");
}

document.getElementById("printButton").addEventListener("click", () => window.print());

if (!data) {
    add(report, "p", "Open a house in Nirman and choose Export → PDF report.");
} else {
    document.title = `NIRMAN · ${data.title}`;
    coverPage();
    data.floors.forEach(floorPage);
    rulesPage();
    report.querySelectorAll(".page").forEach(sheet =>
        add(sheet, "p", "Concept design made with Nirman. Not a construction drawing or a building approval.", "page-note"));
    Promise.all([...document.images].map(picture => picture.decode().catch(() => {}))).then(() => window.print());
}
