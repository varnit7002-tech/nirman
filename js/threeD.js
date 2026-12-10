import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";
import { planFurniture, furnitureBoxes } from "./furniture.js";

const ROOM_SCALE = 1.75;
const WALL_HEIGHT = 10;
const LEVEL_HEIGHT = 10.5;
const OUTER_WALL = 0.75;
const INNER_WALL = 0.375;
const DOOR_HEIGHT = 7;
const EYE_HEIGHT = 5.25;
const PARAPET_HEIGHT = 3.5;
const STEP_UP = 1.5;
const STAIR_STEPS = 16;
const STEP_RISE = LEVEL_HEIGHT / STAIR_STEPS;
// A door onto a flight is usable if the step there can be walked onto
// from the floor, or if it is within a few steps of the landing.
const ENTER_STEP = STEP_UP - STEP_RISE;
const LANDING_REACH = 4 * STEP_RISE;
const PLAYER_RADIUS = 0.3;
const WALK_SPEED = 9.5;
const RUN_SPEED = 17;
const EPSILON = 0.001;
const ROOM_COLORS = {
    living: "#e6c9a8", bedroom: "#b5d8f0", passage: "#d5d5d5", kitchen: "#b8dfb8", bathroom: "#a8dce8",
    pooja: "#fde68a", store: "#e5e7eb", study: "#c7d2fe", gym: "#4a4e55"
};
const KEYS = {
    KeyW: "forward", ArrowUp: "forward",
    KeyS: "backward", ArrowDown: "backward",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right"
};

const container = document.getElementById("threeView");
const outsideButton = document.getElementById("outsideViewBtn");
const insideButton = document.getElementById("insideViewBtn");
const touchPad = document.getElementById("touchPad");
const isTouchScreen = window.matchMedia("(pointer: coarse)").matches;
const show = { furniture: true, labels: true };

const scene = new THREE.Scene();
scene.background = new THREE.Color("#cfe8ff");

const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);

const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(40, 70, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c4, 1.3), new THREE.AmbientLight(0xffffff, 0.5), sun, sun.target);

const grass = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: "#8fbf6a", roughness: 1 }));
grass.rotation.x = -Math.PI / 2;
grass.position.y = -0.25;
grass.receiveShadow = true;
scene.add(grass);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 4;
controls.maxDistance = 600;
controls.maxPolarAngle = Math.PI / 2 - 0.05;

const walker = new PointerLockControls(camera, renderer.domElement);
const houseGroup = new THREE.Group();
const labelGroup = new THREE.Group();
scene.add(houseGroup, labelGroup);
let lastSelected = null;
let ceilings = [];
let currentHouse = null;
let shownHouse = null;
let buildGroup = null;
let lastLevel = 0;
let lastHouse = null;
let builtLevels = [];
let walkBase = 0;
let litLevel = 0;
let stairLayout = { otherHalf: false, otherWay: false };

const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

function makeTexture(paint) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    paint(canvas.getContext("2d"));
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

const FLOOR_TEXTURES = {
    wood: makeTexture(context => {
        context.fillStyle = "#c08a5a";
        context.fillRect(0, 0, 128, 128);
        for (let y = 0; y < 128; y += 16) {
            context.fillStyle = y % 32 ? "#b47d4e" : "#c99566";
            context.fillRect(0, y, 128, 15);
            context.fillStyle = "#8a5a33";
            context.fillRect((y * 37) % 128, y, 2, 15);
        }
    }),
    tiles: makeTexture(context => {
        context.fillStyle = "#e8ecef";
        context.fillRect(0, 0, 128, 128);
        context.strokeStyle = "#a8b0b8";
        context.lineWidth = 2;
        for (let i = 0; i <= 128; i += 32) {
            context.beginPath(); context.moveTo(i, 0); context.lineTo(i, 128); context.stroke();
            context.beginPath(); context.moveTo(0, i); context.lineTo(128, i); context.stroke();
        }
    }),
    stone: makeTexture(context => {
        context.fillStyle = "#e9e2d3";
        context.fillRect(0, 0, 128, 128);
        context.strokeStyle = "#d4c9b3";
        context.lineWidth = 1.5;
        for (const [x1, y1, x2, y2] of [[0, 30, 128, 70], [20, 128, 90, 0], [0, 100, 128, 110]]) {
            context.beginPath(); context.moveTo(x1, y1); context.lineTo(x2, y2); context.stroke();
        }
    })
};
const FLOOR_FOR_TYPE = { bedroom: "wood", study: "wood", gaming: "wood", living: "stone", dining: "stone", passage: "stone", kitchen: "tiles", bathroom: "tiles", utility: "tiles", terrace: "tiles", balcony: "tiles" };

function floorMaterial(room, selected) {
    if (room.floorColor) return material(room.floorColor, selected ? { emissive: "#1d4ed8", emissiveIntensity: 0.3 } : {});
    const texture = FLOOR_TEXTURES[FLOOR_FOR_TYPE[room.type]];
    if (!texture) return material(selected ? "#4b9cff" : ROOM_COLORS[room.type] || "#ffffff", selected ? { emissive: "#1d4ed8", emissiveIntensity: 0.35 } : {});

    const map = texture.clone();
    map.repeat.set(room.width / 4, room.length / 4);
    map.needsUpdate = true;
    return material(selected ? "#7fb6ff" : "#ffffff", { map, ...(selected ? { emissive: "#1d4ed8", emissiveIntensity: 0.25 } : {}) });
}

function makeLabel(text) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context.font = "bold 44px sans-serif";
    canvas.width = Math.ceil(context.measureText(text).width) + 40;
    canvas.height = 72;
    context.font = "bold 44px sans-serif";
    context.fillStyle = "rgba(255, 255, 255, 0.92)";
    context.beginPath();
    context.roundRect(0, 0, canvas.width, canvas.height, 20);
    context.fill();
    context.fillStyle = "#1f2937";
    context.textBaseline = "middle";
    context.fillText(text, 20, 38);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
    sprite.scale.set(canvas.width / 40, canvas.height / 40, 1);
    sprite.renderOrder = 10;
    return sprite;
}
const WALL_COLOR = "#f2ede3";
const OUTSIDE_COLOR = "#e7e0d2";
const PAINTS = ["#f2ede3", "#ffffff", "#fde68a", "#fecaca", "#bbf7d0", "#bfdbfe", "#ddd6fe", "#fed7aa", "#d6d3d1", "#9ca3af", "#a3a380", "#7c5c3b"];
const sharedMaterials = new Set();
const shared = sharedMaterial => sharedMaterials.add(sharedMaterial) && sharedMaterial;
const wallMaterial = shared(material(WALL_COLOR));
const paintMaterials = new Map();
const paint = color => paintMaterials.get(color) || paintMaterials.set(color, shared(material(color))).get(color);
const skirtingMaterial = shared(material("#8b7355"));
const frameMaterial = shared(material("#f5f5f5"));
const glassMaterial = shared(new THREE.MeshPhysicalMaterial({ color: "#83c9e8", transparent: true, opacity: 0.55, roughness: 0.15 }));

function emptyGroup(group) {
    group.traverse(object => {
        if (object.geometry && !object.isSprite) object.geometry.dispose();
        if (object.material && !sharedMaterials.has(object.material)) {
            object.material.map?.dispose();
            object.material.dispose();
        }
    });
    group.clear();
}

const moving = { forward: false, backward: false, left: false, right: false };
let walking = false;
let paintingWhileWalking = false;
let running = false;
let collisionMeshes = [];
let cameraReady = false;
let pointerDown = null;
let lastTime = performance.now();

let touchWalking = false;
let look = null;

function fitCamera() {
    if (!container.clientWidth || !container.clientHeight) return;

    camera.aspect = container.clientWidth / container.clientHeight;
    const insideFov = 2 * Math.atan(Math.tan(Math.PI / 4) / camera.aspect) * 180 / Math.PI;
    camera.fov = walking ? Math.max(60, Math.min(100, insideFov)) : 50;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}

function showCeilings() {
    ceilings.forEach(mesh => mesh.visible = walking);
}

function setWalking(on) {
    walking = on;
    fitCamera();
    showCeilings();
    touchWalking = on && isTouchScreen;
    touchPad.hidden = !touchWalking;
    labelGroup.visible = show.labels && !on;
    controls.enabled = !on;
    outsideButton.classList.toggle("active", !on);
    container.classList.toggle("walking", on);
    insideButton.classList.toggle("active", on);
    if (lastHouse) update3DHouse(lastHouse, lastSelected, lastLevel);
}

insideButton.addEventListener("click", () => {
    if (!shownHouse) return;

    const startLevel = document.body.dataset.start === "ground" ? 0 : lastLevel;
    walkBase = startLevel * LEVEL_HEIGHT;
    setWalking(true);

    const house = { plot: shownHouse.plot, ...builtLevels[startLevel] };
    const mainDoor = (house.doors || []).find(door => door.id === "mainDoor" && door.wall === "bottom");
    const room = (mainDoor && house.rooms.find(item => item.id === mainDoor.roomId)) ||
        house.rooms.find(item => item.type === "living") || house.rooms[0];
    const startX = mainDoor ? room.x + mainDoor.offset + mainDoor.width / 2 : room.x + room.width / 2;
    const startZ = house.plot.length - (mainDoor ? room.y + 2.5 : room.y + room.length / 2);
    const free = [0, 1, 2, 3, 4].flatMap(r => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r]])
        .find(([dx, dz]) => canMoveTo(startX + dx, startZ + dz)) || [0, 0];

    camera.position.set(startX + free[0], walkBase + EYE_HEIGHT, startZ + free[1]);
    camera.rotation.set(0, 0, 0, "YXZ");
    if (!isTouchScreen) walker.lock();
});

for (const button of touchPad.querySelectorAll("[data-move]")) {
    const press = on => event => {
        event.preventDefault();
        moving[button.dataset.move] = on;
    };
    button.addEventListener("pointerdown", press(true));
    button.addEventListener("pointerup", press(false));
    button.addEventListener("pointerleave", press(false));
}

renderer.domElement.addEventListener("pointerdown", event => {
    if (touchWalking) look = { x: event.clientX, y: event.clientY };
});

window.addEventListener("pointermove", event => {
    if (!touchWalking || !look) return;

    camera.rotation.order = "YXZ";
    camera.rotation.y += (event.clientX - look.x) * 0.006;
    camera.rotation.x = Math.max(-1.2, Math.min(1.2, camera.rotation.x + (event.clientY - look.y) * 0.006));
    look = { x: event.clientX, y: event.clientY };
});

window.addEventListener("pointerup", () => look = null);

for (const name of Object.keys(show)) {
    const button = document.getElementById(`${name}Toggle`);
    button.classList.toggle("active", show[name]);
    button.addEventListener("click", () => {
        show[name] = !show[name];
        button.classList.toggle("active", show[name]);
        if (window.nirmanHouse) update3DHouse(window.nirmanHouse, lastSelected, lastLevel);
    });
}

outsideButton.addEventListener("click", () => {
    paintingWhileWalking = false;
    palette.hidden = true;
    if (walker.isLocked) walker.unlock();
    setWalking(false);
});

walker.addEventListener("unlock", () => {
    Object.keys(moving).forEach(key => moving[key] = false);
    if (paintingWhileWalking) return;
    setWalking(false);

    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    controls.target.copy(camera.position).add(direction.multiplyScalar(5));
});

window.addEventListener("keydown", event => {
    if (!walking || !KEYS[event.code] || event.target.closest("input, textarea, select")) return;
    event.preventDefault();
    moving[KEYS[event.code]] = true;
});

window.addEventListener("keydown", event => running = event.shiftKey);
window.addEventListener("keyup", event => running = event.shiftKey);

window.addEventListener("keyup", event => {
    if (KEYS[event.code]) moving[KEYS[event.code]] = false;
});

function canMoveTo(x, z) {
    const plot = shownHouse.plot;

    if (x < PLAYER_RADIUS || z < PLAYER_RADIUS || x > plot.width - PLAYER_RADIUS || z > plot.length - PLAYER_RADIUS) {
        return false;
    }

    return !collisionMeshes.some(mesh => {
        if (mesh.userData.openDoor) return false;

        const box = mesh.userData.box ||= new THREE.Box3().setFromObject(mesh);
        const climbable = mesh.userData.step || mesh.userData.underUpperFloor;
        if (box.max.y <= walkBase + (climbable ? STEP_UP : 0.1) || box.min.y >= walkBase + EYE_HEIGHT + 0.3) return false;

        const dx = x - THREE.MathUtils.clamp(x, box.min.x, box.max.x);
        const dz = z - THREE.MathUtils.clamp(z, box.min.z, box.max.z);
        return dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS;
    });
}

function walk(delta) {
    if (!walker.isLocked && !touchWalking) return;

    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0));
    const step = new THREE.Vector3();

    if (moving.forward) step.add(forward);
    if (moving.backward) step.sub(forward);
    if (moving.right) step.add(right);
    if (moving.left) step.sub(right);
    if (step.lengthSq() === 0) return;

    const distance = (running ? RUN_SPEED : WALK_SPEED) * delta;
    const parts = Math.ceil(distance / 0.25);
    step.normalize().multiplyScalar(distance / parts);

    for (let i = 0; i < parts; i++) {
        if (canMoveTo(camera.position.x + step.x, camera.position.z)) camera.position.x += step.x;
        if (canMoveTo(camera.position.x, camera.position.z + step.z)) camera.position.z += step.z;
        walkBase = floorHeightAt(camera.position.x, camera.position.z);
    }

    camera.position.y = walkBase + EYE_HEIGHT;
    if (Math.round(walkBase / LEVEL_HEIGHT) !== litLevel) update3DHouse(lastHouse, lastSelected, lastLevel);
}

function floorHeightAt(x, z) {
    const y = shownHouse.plot.length - z;

    for (let index = 0; index < builtLevels.length - 1; index++) {
        for (const room of builtLevels[index].rooms) {
            if (room.type !== "stairs" || x < room.x || x > room.x + room.width || y < room.y || y > room.y + room.length) continue;

            const part = flight(room, index);
            if (x < part.x || x > part.x + part.width || y < part.y || y > part.y + part.length) continue;

            const height = (index + heightOnFlight(part, x, y)) * LEVEL_HEIGHT;
            if (Math.abs(height - walkBase) < 2.5) return height;
        }
    }

    return Math.round(walkBase / LEVEL_HEIGHT) * LEVEL_HEIGHT;
}

renderer.domElement.addEventListener("pointerdown", event => {
    pointerDown = { x: event.clientX, y: event.clientY };
});

const palette = document.createElement("div");
palette.className = "paint-palette";
palette.hidden = true;
container.appendChild(palette);

function closePalette() {
    palette.hidden = true;
    if (!paintingWhileWalking) return;
    paintingWhileWalking = false;
    if (walking) walker.lock();
}

function showPalette(target, x, y) {
    const title = target.target === "exterior" ? "Outside walls" : `${target.name} ${target.target === "floor" ? "floor" : "walls"}`;
    const choose = color => {
        window.dispatchEvent(new CustomEvent("nirman:3d-paint", { detail: { ...target, color } }));
        closePalette();
    };

    const heading = document.createElement("div");
    heading.className = "paint-title";
    heading.append(icon("palette"), ` ${title}`);

    const close = document.createElement("button");
    close.append(icon("x"));
    close.title = "Close";
    close.addEventListener("click", closePalette);
    heading.appendChild(close);

    const swatches = PAINTS.map(color => {
        const swatch = document.createElement("button");
        swatch.className = "paint-swatch";
        swatch.style.background = color;
        swatch.title = color;
        swatch.addEventListener("click", () => choose(color));
        return swatch;
    });

    const custom = document.createElement("input");
    custom.type = "color";
    custom.title = "Any colour";
    custom.value = WALL_COLOR;
    custom.addEventListener("change", () => choose(custom.value));

    const reset = document.createElement("button");
    reset.className = "paint-reset";
    reset.textContent = "Default";
    reset.addEventListener("click", () => choose(null));

    palette.replaceChildren(heading, ...swatches, custom, reset);
    palette.hidden = false;

    const box = container.getBoundingClientRect();
    palette.style.left = `${Math.min(Math.max(8, x - box.left), box.width - palette.offsetWidth - 8)}px`;
    palette.style.top = `${Math.min(Math.max(8, y - box.top), box.height - palette.offsetHeight - 8)}px`;
}

function hitAt(pointer) {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(houseGroup.children, true)
        .find(item => item.object.userData.doorId || item.object.userData.paint || item.object.userData.roomId);
}

function useClick(hit, x, y) {
    if (!hit) return closePalette();
    const data = hit.object.userData;

    if (data.doorId) {
        closePalette();
        return window.dispatchEvent(new CustomEvent("nirman:3d-door", { detail: { id: data.doorId } }));
    }

    if (data.roomId) window.dispatchEvent(new CustomEvent("nirman:3d-select", { detail: { type: "room", id: data.roomId } }));

    if (data.paint) {
        if (walker.isLocked) {
            paintingWhileWalking = true;
            walker.unlock();
        }
        showPalette(data.paint, x, y);
    }
}

renderer.domElement.addEventListener("click", event => {
    if (walker.isLocked) {
        const box = container.getBoundingClientRect();
        return useClick(hitAt(new THREE.Vector2(0, 0)), box.left + box.width / 2, box.top + box.height / 2);
    }

    if (touchWalking || !pointerDown) return;
    if (Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 5) return;

    const rect = renderer.domElement.getBoundingClientRect();
    useClick(hitAt(new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    )), event.clientX, event.clientY);
});

function addBox(width, height, depth, boxMaterial, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), boxMaterial);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    (buildGroup || houseGroup).add(mesh);
    return mesh;
}

function getWalls(rooms) {
    const lines = new Map();

    const addEdge = (horizontal, coordinate, start, end) => {
        const key = `${horizontal}:${coordinate.toFixed(3)}`;
        if (!lines.has(key)) lines.set(key, { horizontal, coordinate, edges: [] });
        lines.get(key).edges.push([start, end]);
    };

    for (const room of rooms) {
        addEdge(true, room.y, room.x, room.x + room.width);
        addEdge(true, room.y + room.length, room.x, room.x + room.width);
        addEdge(false, room.x, room.y, room.y + room.length);
        addEdge(false, room.x + room.width, room.y, room.y + room.length);
    }

    const walls = [];

    for (const { horizontal, coordinate, edges } of lines.values()) {
        edges.sort((a, b) => a[0] - b[0]);
        let [start, end] = edges[0];

        for (const [nextStart, nextEnd] of edges.slice(1)) {
            if (nextStart <= end + EPSILON) {
                end = Math.max(end, nextEnd);
            } else {
                walls.push({ horizontal, coordinate, start, end });
                [start, end] = [nextStart, nextEnd];
            }
        }

        walls.push({ horizontal, coordinate, start, end });
    }

    return walls;
}

function getPositionOnWall(item, room) {
    if (item.wall === "top" || item.wall === "bottom") {
        const top = item.wall === "top";
        const start = room.x + item.offset;
        return { horizontal: true, coordinate: top ? room.y + room.length : room.y, start, end: start + item.width, inward: top ? -1 : 1 };
    }

    const left = item.wall === "left";
    const start = room.y + room.length - item.offset - item.width;
    return { horizontal: false, coordinate: left ? room.x : room.x + room.width, start, end: start + item.width, inward: left ? 1 : -1 };
}

function getOpeningsOnWall(wall, house) {
    const items = [
        ...(house.doors || []).map(item => [item, "door"]),
        ...(house.windows || []).map(item => [item, "window"]),
        ...(house.wallOpenings || []).map(item => [item, "opening"])
    ];

    const openings = [];

    for (const [item, type] of items) {
        const room = house.rooms.find(other => other.id === item.roomId);
        if (!room) continue;

        const position = getPositionOnWall(item, room);
        if (position.horizontal !== wall.horizontal || Math.abs(position.coordinate - wall.coordinate) > EPSILON) continue;

        const start = Math.max(wall.start, position.start);
        const end = Math.min(wall.end, position.end);
        if (end - start > EPSILON) openings.push({ item, type, start, end, inward: position.inward });
    }

    return openings.sort((a, b) => a.start - b.start);
}

function roomAt(x, y) {
    return currentHouse.rooms.find(room => x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.length) || null;
}

function addWallPiece(wall, start, end, bottom, top, pieceMaterial = wallMaterial) {
    if (end - start <= EPSILON || top - bottom <= EPSILON) return;

    const cuts = [...new Set(currentHouse.rooms.flatMap(room => wall.horizontal ? [room.x, room.x + room.width] : [room.y, room.y + room.length]))]
        .filter(cut => cut > start + EPSILON && cut < end - EPSILON)
        .sort((a, b) => a - b);

    if (cuts.length > 0) {
        [start, ...cuts, end].slice(1).forEach((pieceEnd, i, ends) => addWallPiece(wall, i === 0 ? start : ends[i - 1], pieceEnd, bottom, top, pieceMaterial));
        return;
    }

    const middle = (start + end) / 2;
    const sideA = wall.horizontal ? roomAt(middle, wall.coordinate - 0.3) : roomAt(wall.coordinate - 0.3, middle);
    const sideB = wall.horizontal ? roomAt(middle, wall.coordinate + 0.3) : roomAt(wall.coordinate + 0.3, middle);
    const open = room => room?.type === "terrace";
    if (open(sideA) && open(sideB)) return;
    if ((open(sideA) && !sideB) || (open(sideB) && !sideA)) {
        if (bottom >= PARAPET_HEIGHT) return;
        top = Math.min(top, PARAPET_HEIGHT);
    }

    const outer = !sideA !== !sideB;
    const thickness = outer ? OUTER_WALL : INNER_WALL;
    const shift = outer ? (sideA ? 1 : -1) * thickness / 2 : 0;

    const cornerAtStart = outer && Math.abs(start - wall.start) < EPSILON;
    const cornerAtEnd = outer && Math.abs(end - wall.end) < EPSILON;
    const y = (bottom + top) / 2;

    const slab = (depth, offset, slabMaterial, grow = 0) => {
        const from = start - (cornerAtStart ? grow : 0);
        const to = end + (cornerAtEnd ? grow : 0);
        return wall.horizontal
            ? addBox(to - from, top - bottom, depth, slabMaterial, (from + to) / 2, y, wall.coordinate + shift + offset)
            : addBox(depth, top - bottom, to - from, slabMaterial, wall.coordinate + shift + offset, y, (from + to) / 2);
    };

    if (pieceMaterial !== wallMaterial) {
        collisionMeshes.push(slab(thickness, 0, pieceMaterial));
    } else {
        // The top of a full-height wall is just under the floor above, so
        // someone on the stairs can step over it onto that floor.
        for (const [room, side] of [[sideA, -1], [sideB, 1]]) {
            const face = slab(thickness / 2, side * thickness / 4, paint(room ? room.wallColor || WALL_COLOR : currentHouse.plot.exteriorColor || OUTSIDE_COLOR), room ? thickness / 2 : thickness);
            face.userData.paint = room ? { target: "wall", roomId: room.id, name: room.name } : { target: "exterior" };
            face.userData.underUpperFloor = top === WALL_HEIGHT;
            collisionMeshes.push(face);
        }
    }

    if (bottom === 0 && pieceMaterial === wallMaterial) {
        const center = (start + end) / 2;
        if (wall.horizontal) addBox(end - start, 0.35, thickness + 0.06, skirtingMaterial, center, 0.3, wall.coordinate + shift);
        else addBox(thickness + 0.06, 0.35, end - start, skirtingMaterial, wall.coordinate + shift, 0.3, center);
    }
}

function addSurroundings(house) {
    const { width } = house.plot;

    addBox(width + 60, 0.1, 22, material("#4b5563", { roughness: 1 }), width / 2, -0.2, -11);
    addBox(width + 60, 0.02, 0.3, material("#f8fafc"), width / 2, -0.14, -11);
    addBox(width + 60, 0.3, 4, material("#a8a29e"), width / 2, -0.1, -2);
}

function addWindow(wall, opening) {
    const { sillHeight, height } = opening.item;
    const head = sillHeight + height;
    const width = opening.end - opening.start;
    const middle = (opening.start + opening.end) / 2;
    const frame = 0.12;

    if (wall.horizontal) addBox(width - 0.15, height - 0.15, 0.06, glassMaterial, middle, sillHeight + height / 2, wall.coordinate);
    else addBox(0.06, height - 0.15, width - 0.15, glassMaterial, wall.coordinate, sillHeight + height / 2, middle);

    addWallPiece(wall, opening.start, opening.start + frame, sillHeight, head, frameMaterial);
    addWallPiece(wall, opening.end - frame, opening.end, sillHeight, head, frameMaterial);
    addWallPiece(wall, opening.start, opening.end, sillHeight, sillHeight + frame, frameMaterial);
    addWallPiece(wall, opening.start, opening.end, head - frame, head, frameMaterial);
}

function addDoor(wall, opening) {
    const door = opening.item;
    const width = opening.end - opening.start;
    const hingeAtEnd = door.hinge === "end";
    const swing = hingeAtEnd ? -1 : 1;
    const hinge = hingeAtEnd ? opening.end : opening.start;

    const pivot = new THREE.Group();
    pivot.position.set(wall.horizontal ? hinge : wall.coordinate, 0.06, wall.horizontal ? wall.coordinate : hinge);

    const panel = new THREE.Mesh(
        new THREE.BoxGeometry(wall.horizontal ? width : 0.12, DOOR_HEIGHT, wall.horizontal ? 0.12 : width),
        material(door.color || "#9b633e", { roughness: 0.7 })
    );
    panel.position.set(wall.horizontal ? swing * width / 2 : 0, DOOR_HEIGHT / 2, wall.horizontal ? 0 : swing * width / 2);
    panel.userData.openDoor = door.isOpen;
    panel.userData.doorId = door.id;

    if (door.isOpen) {
        pivot.rotation.y = (wall.horizontal ? -opening.inward : opening.inward) * swing * Math.PI / 2;
    }

    pivot.add(panel);
    buildGroup.add(pivot);
    collisionMeshes.push(panel);
}

function addWall(wall, house) {
    let current = wall.start;

    for (const opening of getOpeningsOnWall(wall, house)) {
        if (opening.start < current - EPSILON) continue;

        addWallPiece(wall, current, opening.start, 0, WALL_HEIGHT);

        if (opening.type === "door") {
            addWallPiece(wall, opening.start, opening.end, DOOR_HEIGHT, WALL_HEIGHT);
            addDoor(wall, opening);
        }

        if (opening.type === "window") {
            addWallPiece(wall, opening.start, opening.end, 0, opening.item.sillHeight);
            addWallPiece(wall, opening.start, opening.end, opening.item.sillHeight + opening.item.height, WALL_HEIGHT);
            addWindow(wall, opening);
        }

        if (opening.type === "opening") {
            addWallPiece(wall, opening.start, opening.end, Number(opening.item.height), WALL_HEIGHT);
        }

        current = opening.end;
    }

    addWallPiece(wall, current, wall.end, 0, WALL_HEIGHT);
}

function flight(room, index, layout = stairLayout) {
    const alongY = room.length >= room.width;
    const even = index % 2 === 0;
    const lowHalf = even !== layout.otherHalf;
    const half = (alongY ? room.width : room.length) / 2;
    const rect = alongY
        ? { x: lowHalf ? room.x : room.x + half, y: room.y, width: half, length: room.length }
        : { x: room.x, y: lowHalf ? room.y : room.y + half, width: room.width, length: half };
    return { ...rect, alongY, up: even !== layout.otherWay };
}

function heightOnFlight(part, x, y) {
    const length = part.alongY ? part.length : part.width;
    const fromLow = part.alongY ? y - part.y : x - part.x;
    const share = THREE.MathUtils.clamp(((part.up ? fromLow : length - fromLow) - 0.3) / (length - 0.6), 0, 1);
    return share > 0.94 ? 1 : share < 0.06 ? 0 : share;
}

const inside = (rect, x, y) => x > rect.x && x < rect.x + rect.width && y > rect.y && y < rect.y + rect.length;

function stairsHeightAt(levels, index, x, y, layout) {
    const stairs = levels[index].rooms.find(room => room.type === "stairs");
    if (stairs && index < levels.length - 1 && inside(flight(stairs, index, layout), x, y)) {
        return heightOnFlight(flight(stairs, index, layout), x, y) * LEVEL_HEIGHT;
    }

    const below = index > 0 && levels[index - 1].rooms.find(room => room.type === "stairs");
    if (below && inside(flight(below, index - 1, layout), x, y)) {
        return (heightOnFlight(flight(below, index - 1, layout), x, y) - 1) * LEVEL_HEIGHT;
    }

    return 0;
}

function doorsIntoStairs(level) {
    const stairs = level.rooms.find(room => room.type === "stairs");
    if (!stairs) return [];

    return (level.doors || []).flatMap(door => {
        const room = level.rooms.find(item => item.id === door.roomId);
        if (!room) return [];

        const { horizontal, coordinate, start, end } = getPositionOnWall(door, room);
        const [low, high] = horizontal ? [stairs.x, stairs.x + stairs.width] : [stairs.y, stairs.y + stairs.length];
        const [near, far] = horizontal ? [stairs.y, stairs.y + stairs.length] : [stairs.x, stairs.x + stairs.width];
        const from = Math.max(start, low) + PLAYER_RADIUS;
        const to = Math.min(end, high) - PLAYER_RADIUS;
        if (to <= from) return [];
        if (Math.abs(coordinate - near) > EPSILON && Math.abs(coordinate - far) > EPSILON) return [];

        const across = Math.abs(coordinate - near) <= EPSILON ? near + 0.5 : far - 0.5;
        const spots = [];
        for (let along = from; along <= to + EPSILON; along += 0.25) spots.push(horizontal ? { x: along, y: across } : { x: across, y: along });
        return [spots];
    });
}

function doorOntoStairsWorks(levels, index, spots, layout) {
    return spots.some(spot => {
        const height = stairsHeightAt(levels, index, spot.x, spot.y, layout);
        return height > -STEP_UP && height < (index === 0 ? ENTER_STEP : LANDING_REACH);
    });
}

// Builds the flights in the half of the stairs room, and in the direction,
// that let the doors into the stairs open onto a floor, a low step or the
// landing, so nobody walks into the side of a flight. A floor that can't
// be reached cuts off every floor above it, so floors count from the bottom.
function chooseStairLayout(levels) {
    const layouts = [false, true].flatMap(otherHalf => [false, true].map(otherWay => ({ otherHalf, otherWay })));
    const score = layout => {
        const working = levels.map((level, index) => doorsIntoStairs(level).map(spots => doorOntoStairsWorks(levels, index, spots, layout)));
        const reachable = working.findIndex(doors => doors.length > 0 && !doors.some(Boolean));
        return [reachable === -1 ? levels.length : reachable, working.flat().filter(Boolean).length];
    };
    const better = (a, b) => a[0] - b[0] || a[1] - b[1];
    const scores = layouts.map(score);
    const best = scores.reduce((bestIndex, candidate, index) => better(candidate, scores[bestIndex]) > 0 ? index : bestIndex, 0);
    return layouts[best];
}

function addStairs(room, index) {
    const part = flight(room, index);
    const run = (part.alongY ? part.length : part.width) - 0.6;
    const tread = run / STAIR_STEPS;
    const stepMaterial = material("#b9a58a");

    for (let k = 0; k < STAIR_STEPS; k++) {
        const height = (k + 1) * STEP_RISE;
        const along = part.up ? 0.3 + (k + 0.5) * tread : run + 0.3 - (k + 0.5) * tread;

        const step = part.alongY
            ? addBox(part.width - 0.3, height, tread, stepMaterial, part.x + part.width / 2, height / 2, part.y + along)
            : addBox(tread, height, part.length - 0.3, stepMaterial, part.x + along, height / 2, part.y + part.length / 2);
        step.userData.step = true;
        collisionMeshes.push(step);
    }
}

function buildLevel(level, index, isTop, hasLevelAbove, selectedRoomId) {
    const length = level.plot.length;
    const base = index * LEVEL_HEIGHT;
    const firstCollision = collisionMeshes.length;
    currentHouse = level;

    for (const room of level.rooms) {
        const solid = room.type === "stairs" && index > 0 ? flight(room, index) : room;

        if (index > 0) addBox(solid.width, 0.5, solid.length, material("#d6d0c4"), solid.x + solid.width / 2, -0.25, solid.y + solid.length / 2);

        const floor = addBox(solid.width, 0.12, solid.length, floorMaterial(room, room.id === selectedRoomId), solid.x + solid.width / 2, 0.06, solid.y + solid.length / 2);
        floor.userData.roomId = room.id;
        floor.userData.paint = { target: "floor", roomId: room.id, name: room.name };

        if (room.type === "stairs" && hasLevelAbove) addStairs(room, index);
        if (room.type === "terrace" || (walking ? index !== litLevel : !isTop)) continue;

        if (isTop) {
            const label = makeLabel(room.name);
            label.position.set(room.x + room.width / 2, base + WALL_HEIGHT + 2, length - room.y - room.length / 2);
            labelGroup.add(label);

            const ceiling = addBox(room.width + 0.2, 0.4, room.length + 0.2, material("#faf8f3"), room.x + room.width / 2, WALL_HEIGHT + 0.2, room.y + room.length / 2);
            ceiling.castShadow = false;
            ceilings.push(ceiling);
        }

        const lamp = new THREE.PointLight(0xfff1dd, 6, Math.max(room.width, room.length) * 1.5, 1);
        lamp.position.set(room.x + room.width / 2, WALL_HEIGHT - 1, room.y + room.length / 2);
        buildGroup.add(lamp);
        ceilings.push(lamp);
    }

    if (show.furniture) {
        for (const item of planFurniture(level)) {
            for (const box of furnitureBoxes(item)) {
                const mesh = addBox(box.width, box.height, box.length, material(box.color, { roughness: 0.7 }), box.x, box.bottom + box.height / 2 + 0.12, box.y);
                if (box.bottom < 1 && box.height > 0.2) collisionMeshes.push(mesh);
            }
        }
    }

    for (const area of level.areas || []) {
        const room = level.rooms.find(item => item.id === area.roomId);
        if (!room) continue;

        const x = Math.max(area.x, room.x);
        const y = Math.max(area.y, room.y);
        const width = Math.min(area.x + area.width, room.x + room.width) - x;
        const areaLength = Math.min(area.y + area.length, room.y + room.length) - y;

        if (width > 0 && areaLength > 0) {
            addBox(width, 0.02, areaLength, material("#d8b4fe"), x + width / 2, 0.13, y + areaLength / 2).userData.roomId = room.id;
        }
    }

    for (const wall of getWalls(level.rooms)) {
        addWall(wall, level);
    }

    if (!isTop && !walking) collisionMeshes.length = firstCollision;
}

function scaleBlock(block) {
    return { ...block, x: block.x * ROOM_SCALE, y: block.y * ROOM_SCALE, width: block.width * ROOM_SCALE, length: block.length * ROOM_SCALE };
}

function scaleOnWall(item) {
    return { ...item, offset: (item.offset + item.width / 2) * ROOM_SCALE - item.width / 2 };
}

function scaleLevel(level) {
    return {
        name: level.name,
        rooms: (level.rooms || []).map(scaleBlock),
        areas: (level.areas || []).map(scaleBlock),
        doors: (level.doors || []).map(scaleOnWall),
        windows: (level.windows || []).map(scaleOnWall),
        wallOpenings: (level.wallOpenings || []).map(item => ({ ...item, offset: item.offset * ROOM_SCALE, width: item.width * ROOM_SCALE }))
    };
}

function update3DHouse(realHouse, selectedRoomId = null, levelIndex = 0) {
    if (!realHouse) return;

    const plot = { ...realHouse.plot, width: realHouse.plot.width * ROOM_SCALE, length: realHouse.plot.length * ROOM_SCALE };
    const levels = (realHouse.levels || [realHouse]).map(scaleLevel);
    const house = { plot };
    const { width, length } = plot;
    const shown = Math.min(levelIndex, levels.length - 1);
    const top = walking ? levels.length - 1 : shown;

    emptyGroup(houseGroup);
    emptyGroup(labelGroup);
    collisionMeshes = [];
    ceilings = [];
    lastSelected = selectedRoomId;
    lastLevel = shown;
    lastHouse = realHouse;
    builtLevels = levels;
    stairLayout = chooseStairLayout(levels);
    if (!walking) walkBase = shown * LEVEL_HEIGHT;
    litLevel = Math.round(walkBase / LEVEL_HEIGHT);
    shownHouse = { plot, ...levels[shown] };

    houseGroup.scale.set(1, 1, -1);
    houseGroup.position.set(0, 0, length);

    buildGroup = houseGroup;
    addBox(width, 0.2, length, material("#d6d0c4"), width / 2, -0.1, length / 2);

    levels.slice(0, top + 1).forEach((level, index) => {
        buildGroup = new THREE.Group();
        buildGroup.position.y = index * LEVEL_HEIGHT;
        houseGroup.add(buildGroup);
        buildLevel({ plot: house.plot, ...level }, index, index === top, index < levels.length - 1, selectedRoomId);
    });

    buildGroup = houseGroup;
    labelGroup.visible = show.labels && !walking;
    addSurroundings(house);
    houseGroup.updateMatrixWorld(true);

    sun.position.set(width / 2 + 40, 70, length / 2 + 30);
    sun.target.position.set(width / 2, 0, length / 2);
    Object.assign(sun.shadow.camera, { left: -width, right: width, top: length, bottom: -length, near: 1, far: 200 });
    sun.shadow.camera.updateProjectionMatrix();

    showCeilings();

    if (walking) camera.position.y = walkBase + EYE_HEIGHT;

    if (!cameraReady) {
        showWholeHouse("reset");
        cameraReady = true;
    }
}

const VIEW_DIRECTIONS = { reset: [0.7, 0.55, 1], front: [0, 0.25, 1], top: [0, 1, 0.001], side: [1, 0.25, 0] };
// How much of the view the house fills, leaving room for the buttons.
const VIEW_FILL = 0.75;

// Puts the camera far enough away, looking at the middle of the house,
// that the whole house fits in the view from the given direction.
function showWholeHouse(view) {
    const { width, length } = shownHouse.plot;
    const height = (lastLevel + 1) * LEVEL_HEIGHT;
    const center = new THREE.Vector3(width / 2, height / 2, length / 2);
    const direction = view === "fit"
        ? camera.position.clone().sub(controls.target)
        : new THREE.Vector3(...VIEW_DIRECTIONS[view]);

    const corners = [0, width].flatMap(x => [0, height].flatMap(y => [0, length].map(z => new THREE.Vector3(x, y, z))));
    let distance = Math.hypot(width, length, height) * 2;
    direction.normalize();

    for (let pass = 0; pass < 4; pass++) {
        camera.position.copy(center).addScaledVector(direction, distance);
        camera.lookAt(center);
        camera.updateMatrixWorld();

        const points = corners.map(corner => corner.clone().project(camera));
        const [left, right] = [Math.min(...points.map(point => point.x)), Math.max(...points.map(point => point.x))];
        const [bottom, top] = [Math.min(...points.map(point => point.y)), Math.max(...points.map(point => point.y))];
        const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        center.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), (left + right) / 2 * halfHeight * camera.aspect);
        center.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), (bottom + top) / 2 * halfHeight);
        distance *= Math.max(right - left, top - bottom) / 2 / VIEW_FILL;
    }

    camera.position.copy(center).addScaledVector(direction, distance);
    controls.target.copy(center);
    controls.update();
}

for (const button of document.querySelectorAll("[data-view]")) {
    button.addEventListener("click", () => shownHouse && !walking && showWholeHouse(button.dataset.view));
}

window.update3DHouse = update3DHouse;

window.capture3D = () => {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/jpeg", 0.85);
};

window.addEventListener("resize", fitCamera);

const fullScreenButton = document.getElementById("fullScreenToggle");

function setFullScreen(on) {
    document.body.classList.toggle("full-3d", on);
    fullScreenButton.replaceChildren(icon(on ? "minimize" : "maximize"), on ? " Exit full screen" : " Full screen");
    fitCamera();
}

fullScreenButton.addEventListener("click", () => setFullScreen(!document.body.classList.contains("full-3d")));
window.addEventListener("keydown", event => {
    if (event.key === "Escape" && !walker.isLocked) setFullScreen(false);
});

const roomHud = document.getElementById("roomHud");

function showRoomHud() {
    const floor = Math.min(builtLevels.length - 1, Math.round(walkBase / LEVEL_HEIGHT));
    const level = builtLevels[floor];
    const x = camera.position.x;
    const y = shownHouse ? shownHouse.plot.length - camera.position.z : 0;
    const found = walking && level && level.rooms.find(item => x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.length);
    const realRooms = window.nirmanHouse?.levels?.[floor]?.rooms || [];
    const room = found && (realRooms.find(item => item.id === found.id) || found);

    roomHud.hidden = !room;
    if (room) roomHud.textContent = `${room.name} · ${room.width} × ${room.length} ft (${Math.round(room.width * room.length)} sq ft)`;
}

function animate() {
    requestAnimationFrame(animate);
    showRoomHud();

    const now = performance.now();
    const delta = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    if (walking) walk(delta);
    else controls.update();

    renderer.render(scene, camera);
}

animate();

if (window.nirmanHouse) update3DHouse(window.nirmanHouse, null, activeLevel);
