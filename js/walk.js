const params = new URLSearchParams(location.search);
const walkDesign = findDesign(params.get("design")) || DESIGNS[0];

function showFloor(index) {
    activeLevel = index;
    document.querySelectorAll("#walkFloors button").forEach((button, i) => button.classList.toggle("active", i === index));
    if (window.update3DHouse) window.update3DHouse(window.nirmanHouse, null, index);
}

loadDesignHouse(walkDesign).then(data => {
    const house = prepareHouse(data);
    const floors = house.levels.length;

    document.title = `NIRMAN · ${walkDesign.name}`;
    document.getElementById("designName").textContent = walkDesign.name;
    document.getElementById("designFacts").textContent = describeDesign(walkDesign);
    document.getElementById("designLink").href = `lab.html?design=${walkDesign.id}`;

    if (floors > 1) {
        document.getElementById("walkFloors").replaceChildren(...house.levels.map((level, index) =>
            makeButton(level.name, "tool-button", () => showFloor(index))));
    }

    activeLevel = floors - 1;
    window.nirmanHouse = house;
    showFloor(floors - 1);
});
