const params = new URLSearchParams(location.search);
const walkDesign = findDesign(params.get("design")) || DESIGNS[0];

function showFloor(index) {
    activeLevel = index;
    document.querySelectorAll("#walkFloors button").forEach((button, i) => button.classList.toggle("active", i === index));
    if (window.update3DHouse) window.update3DHouse(window.nirmanHouse, null, index);
}

window.addEventListener("nirman:3d-door", event => {
    const door = findDoor(window.nirmanHouse, event.detail.id);
    if (door) door.isOpen = !door.isOpen;
    window.update3DHouse(window.nirmanHouse, null, activeLevel);
});

window.addEventListener("nirman:3d-paint", event => {
    applyPaint(window.nirmanHouse, event.detail);
    window.update3DHouse(window.nirmanHouse, null, activeLevel);
});

loadDesignHouse(walkDesign).then(data => {
    const house = prepareHouse(data);
    const floors = house.levels.length;

    document.title = `NIRMAN · ${walkDesign.name}`;
    document.getElementById("designName").textContent = walkDesign.name;
    document.getElementById("designFacts").textContent = describeDesign(walkDesign);
    document.getElementById("designLink").href = `lab.html?design=${walkDesign.id}&fresh=1`;

    if (floors > 1) {
        document.getElementById("walkFloors").replaceChildren(...house.levels.map((level, index) =>
            makeButton(level.name, "tool-button", () => showFloor(index))));
    }

    activeLevel = floors - 1;
    window.nirmanHouse = house;
    showFloor(floors - 1);
});
