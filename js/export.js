const PIXELS_PER_FOOT = 20;

function downloadFile(name, url) {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
}

function fileName(ending) {
    const title = document.getElementById("projectName").textContent.split(" · ")[0];
    return `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "nirman"}-${ending}`;
}

function planSvgText() {
    const copy = svg.cloneNode(true);
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", house.plot.width * PIXELS_PER_FOOT);
    copy.setAttribute("height", house.plot.length * PIXELS_PER_FOOT);
    copy.setAttribute("font-family", "Arial, sans-serif");
    copy.removeAttribute("style");
    return new XMLSerializer().serializeToString(copy);
}

function drawEveryFloor() {
    const [keepLevel, keepSelection] = [activeLevel, selectionID];
    selectionID = null;

    const floors = house.levels.map((level, index) => {
        activeLevel = index;
        render();
        return { name: level.name, svg: planSvgText(), rooms: level.rooms.map(room => ({ ...room })) };
    });

    [activeLevel, selectionID] = [keepLevel, keepSelection];
    render();
    return floors;
}

async function imageWithConceptNote(source, type) {
    const picture = new Image();
    picture.src = source;
    await picture.decode();

    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height + 32;
    const paint = canvas.getContext("2d");
    paint.fillStyle = "white";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(picture, 0, 0);
    paint.fillStyle = "#4b5563";
    paint.font = "14px Arial, sans-serif";
    paint.fillText("Concept only · not for construction", 10, canvas.height - 11);
    return canvas.toDataURL(type, 0.9);
}

async function exportPlanImages() {
    for (const floor of drawEveryFloor()) {
        downloadFile(fileName(`${floor.name.toLowerCase().replace(/ /g, "-")}-plan.png`), await imageWithConceptNote(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(floor.svg)}`, "image/png"));
    }
}

async function export3DImage() {
    downloadFile(fileName("3d-view.jpg"), await imageWithConceptNote(window.capture3D(), "image/jpeg"));
}

function exportReport() {
    const floors = drawEveryFloor();
    const rules = getRuleGroups().map(([group, results]) => ({ group, results: results.map(result => ({ icon: ruleIcon(result), text: result.text, ok: result.ok })) }));

    sessionStorage.setItem("nirmanReport", JSON.stringify({
        title: document.getElementById("projectName").textContent,
        by: describeUser(user),
        date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
        plot: house.plot,
        cost: costResult().text,
        builtUp: Math.round(builtUpArea()),
        view3D: window.capture3D(),
        floors,
        rules
    }));

    window.open("report.html", "_blank");
}

document.getElementById("exportPlanButton").addEventListener("click", exportPlanImages);
document.getElementById("export3DButton").addEventListener("click", export3DImage);
document.getElementById("exportReportButton").addEventListener("click", exportReport);
