const SQ_FT_PER_M2 = 10.764;
const FT_PER_M = 3.281;
const HABITABLE = ["living", "bedroom", "study", "gym", "gaming", "dining"];
const NBC_SIZES = {
    bigRoom: { area: 9.5, width: 2.4 },
    habitable: { area: 7.5, width: 2.1 },
    kitchen: { area: 5.0, width: 1.8 },
    bathroom: { area: 1.8, width: 1.2 }
};
const DIRECTIONS = ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"];
const FACING_ANGLE = { North: 0, East: 90, South: 180, West: 270 };

const sqFt = m2 => Math.round(m2 * SQ_FT_PER_M2);
const ft = m => Math.round(m * FT_PER_M * 10) / 10;
const area = room => room.width * room.length;
const rupeesInLakh = value => `₹${(value / 100000).toFixed(1)} lakh`;

function checkSize(room, rule, label) {
    const problems = [];
    if (area(room) < sqFt(rule.area)) problems.push(`${formatNumber(area(room))} sq ft (needs ${sqFt(rule.area)})`);
    if (Math.min(room.width, room.length) < ft(rule.width)) problems.push(`${formatNumber(Math.min(room.width, room.length))} ft wide (needs ${ft(rule.width)})`);
    return problems.length ? { ok: false, text: `${room.name} is ${problems.join(" and ")} for a ${label}` } : null;
}

function sizeResults() {
    const habitable = house.rooms.filter(room => HABITABLE.includes(room.type));
    const biggest = [...habitable].sort((a, b) => area(b) - area(a))[0];
    const results = [];

    for (const room of house.rooms) {
        const rule = room === biggest ? NBC_SIZES.bigRoom
            : HABITABLE.includes(room.type) ? NBC_SIZES.habitable
                : NBC_SIZES[room.type];
        const result = rule && checkSize(room, rule, room === biggest ? "main room" : room.type === "living" ? "living room" : room.type);
        if (result) results.push(result);
    }

    return results.length ? results : [{ ok: true, text: "Every room meets the NBC minimum size" }];
}

function lightResults() {
    const windowArea = room => (house.windows || [])
        .filter(item => item.roomId === room.id)
        .reduce((total, item) => total + item.width * item.height, 0);

    const results = [];

    for (const room of house.rooms) {
        const needed = area(room) / 10;

        if ([...HABITABLE, "kitchen"].includes(room.type) && windowArea(room) < needed) {
            results.push({ ok: false, text: `${room.name} needs ${formatNumber(needed)} sq ft of windows for light and air, it has ${formatNumber(windowArea(room))}` });
        }

        if (room.type === "bathroom" && windowArea(room) < 4) {
            results.push({ ok: false, text: `${room.name} needs a window or ventilator (about 4 sq ft)` });
        }
    }

    return results.length ? results : [{ ok: true, text: "Every room gets enough light and air from its windows" }];
}

function roomsBehind(item) {
    const room = house.rooms.find(other => other.id === item.roomId);
    if (!room) return [];

    const vertical = item.wall === "left" || item.wall === "right";
    const segment = vertical
        ? [room.y + room.length - item.offset - item.width, room.y + room.length - item.offset]
        : [room.x + item.offset, room.x + item.offset + item.width];

    return house.rooms.filter(other => other !== room &&
        Math.abs(getEdge(other, OPPOSITE_WALL[item.wall]) - getEdge(room, item.wall)) < EPSILON &&
        spansOverlap(getSpan(other, vertical), segment));
}

function accessResults() {
    const ways = [...(house.doors || []), ...(house.wallOpenings || [])];
    const reached = new Set(ways.filter(item => roomsBehind(item).length === 0).map(item => item.roomId));
    if (activeLevel > 0) house.rooms.filter(room => room.type === "stairs").forEach(room => reached.add(room.id));
    let grew = true;

    while (grew) {
        grew = false;

        for (const item of ways) {
            const sides = [item.roomId, ...roomsBehind(item).map(room => room.id)];

            if (sides.some(id => reached.has(id)) && sides.some(id => !reached.has(id))) {
                sides.forEach(id => reached.add(id));
                grew = true;
            }
        }
    }

    const closedIn = house.rooms.filter(room => !reached.has(room.id));

    return closedIn.length
        ? closedIn.map(room => ({ ok: false, text: `${room.name} can't be reached from the ${activeLevel > 0 ? "stairs" : "main door"}: add a door` }))
        : [{ ok: true, text: `Every room can be reached from the ${activeLevel > 0 ? "stairs" : "main door"}` }];
}

function directionOf(x, y) {
    const facing = FACING_ANGLE[house.plot.facing || "North"];
    const dx = x - house.plot.width / 2;
    const dy = y - house.plot.length / 2;

    if (Math.hypot(dx, dy) < Math.min(house.plot.width, house.plot.length) / 8) return "Centre";

    const toRadians = degrees => degrees * Math.PI / 180;
    const east = dx * Math.sin(toRadians(facing - 90)) + dy * Math.sin(toRadians(facing + 180));
    const north = dx * Math.cos(toRadians(facing - 90)) + dy * Math.cos(toRadians(facing + 180));
    const angle = (Math.atan2(east, north) * 180 / Math.PI + 360) % 360;

    return DIRECTIONS[Math.round(angle / 45) % 8];
}

function vastuResults() {
    const centre = item => directionOf(item.x + item.width / 2, item.y + item.length / 2);
    const tip = (ok, good, text) => ({ ok: true, tip: true, good: ok, text: `${text} ${ok ? `(${good}: good)` : `(Vastu prefers ${good})`}` });
    const results = [tip(["North", "East", "North-east"].includes(house.plot.facing || "North"), "north or east", `Main entrance faces ${house.plot.facing || "North"}`)];

    for (const room of house.rooms) {
        const place = centre(room);
        if (room.type === "kitchen") results.push(tip(["South-east", "North-west"].includes(place), "south-east", `${room.name} is in the ${place}`));
        if (room.type === "bathroom") results.push(tip(place !== "North-east", "anywhere but north-east", `${room.name} is in the ${place}`));
        if (room.type === "living") results.push(tip(["North", "East", "North-east"].includes(place), "north, east or north-east", `${room.name} is in the ${place}`));
    }

    const poojas = [...house.rooms.filter(room => room.type === "pooja"), ...(house.areas || []).filter(item => /pooja|puja|mandir/i.test(item.name))];
    for (const pooja of poojas) results.push(tip(["North-east", "East", "North"].includes(centre(pooja)), "north-east", `${pooja.name} is in the ${centre(pooja)}`));

    const bedrooms = house.rooms.filter(room => room.type === "bedroom").sort((a, b) => area(b) - area(a));
    if (bedrooms[0]) results.push(tip(centre(bedrooms[0]) === "South-west", "south-west", `The biggest bedroom (${bedrooms[0].name}) is in the ${centre(bedrooms[0])}`));

    return results;
}

function builtUpArea() {
    return house.levels.reduce((total, level) => total + getTotalRoomArea({ rooms: level.rooms.filter(room => room.type !== "terrace") }), 0);
}

function costResult() {
    const rate = house.plot.costRate || 2000;
    const builtUp = builtUpArea() * 1.1;
    return { ok: true, info: true, text: `About ${rupeesInLakh(builtUp * rate)} to build (${formatNumber(Math.round(builtUp))} sq ft including walls, at ₹${rate} per sq ft)` };
}

function getRuleGroups() {
    const plot = house.plot;
    const roomArea = getTotalRoomArea(house.levels[0]);
    const coverageLimit = getCoverageLimit(house);
    const floors = house.levels.filter(level => !level.terrace).length;

    return [
        ["Plot", [
            { ok: true, text: `Plot ${plot.width} × ${plot.length} ft = ${formatNumber(plot.width * plot.length)} sq ft, buildable ${formatNumber(getPlayableArea(house))} sq ft inside the setbacks` },
            { ok: roomArea <= coverageLimit + EPSILON, text: `Ground floor ${formatNumber(roomArea)} sq ft of ${formatNumber(coverageLimit)} sq ft allowed (${plot.coveragePercent}% ground coverage)` },
            ...(house.levels.length > 1 ? [{ ok: true, text: `${floors} floor${floors > 1 ? "s" : ""}${house.levels.at(-1).terrace ? " and a terrace" : ""}, ${formatNumber(builtUpArea())} sq ft built in total` }] : [])
        ]],
        [`Checking the ${house.levels[activeLevel].name}`, []],
        ["Room sizes (NBC 2016)", sizeResults()],
        ["Light and air", lightResults()],
        ["Getting around", accessResults()],
        ["Vastu tips (optional)", vastuResults()],
        ["Cost", [costResult()]],
        ["Not checked by Nirman", [{ ok: true, skipped: true, text: "Structure, plumbing, wiring, fire safety, FSI and your city's bylaws: ask your architect and engineer" }]]
    ].filter(([group, results]) => results.length > 0 || group.startsWith("Checking"));
}

function getRulesResults() {
    return getRuleGroups().flatMap(([, results]) => results);
}

const RULE_KINDS = {
    skipped: { icon: "minus", word: "Not checked" },
    info: { icon: "indian-rupee", word: "Cost" },
    good: { icon: "star", word: "Good" },
    tip: { icon: "lightbulb", word: "Tip" },
    ok: { icon: "circle-check", word: "OK" },
    problem: { icon: "triangle-alert", word: "Look at" }
};

const ruleKind = result => result.skipped ? "skipped" : result.info ? "info" : result.tip ? (result.good ? "good" : "tip") : result.ok ? "ok" : "problem";
const ruleIcon = result => RULE_KINDS[ruleKind(result)].icon;
const ruleWord = result => RULE_KINDS[ruleKind(result)].word;

function updateRulesBadge() {
    const problems = getRulesResults().filter(result => !result.ok).length;
    const button = document.getElementById("rulesButton");

    button.replaceChildren(icon(problems ? "triangle-alert" : "circle-check"), problems ? ` Planning checks: ${problems} to look at` : " Planning checks");
    button.classList.toggle("has-problems", problems > 0);
    document.getElementById("costLabel").textContent = costResult().text.split(" (")[0];

    if (!document.getElementById("rulesPanel").hidden) showRulesPanel();
}

function showRulesPanel() {
    const list = document.getElementById("rulesList");
    list.replaceChildren();

    for (const [group, results] of getRuleGroups()) {
        list.appendChild(makeElement("h4", "", group));
        for (const result of results) list.appendChild(withIcon(makeElement("div", `rule rule-${ruleKind(result)}`, result.text), ruleIcon(result)));
    }

    document.getElementById("facingSelect").value = house.plot.facing || "North";
    document.getElementById("rateInput").value = house.plot.costRate || 2000;
    document.getElementById("rulesPanel").hidden = false;
}

document.getElementById("rulesButton").addEventListener("click", () => {
    const panel = document.getElementById("rulesPanel");
    if (panel.hidden) showRulesPanel();
    else panel.hidden = true;
});

document.getElementById("closeRulesButton").addEventListener("click", () => document.getElementById("rulesPanel").hidden = true);

document.getElementById("facingSelect").addEventListener("change", event => {
    house.plot.facing = event.target.value;
    render();
    saveHouse();
});

document.getElementById("rateInput").addEventListener("change", event => {
    house.plot.costRate = Math.max(500, Number(event.target.value) || 2000);
    render();
    saveHouse();
});
