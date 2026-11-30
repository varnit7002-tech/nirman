import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";

const WALL_HEIGHT = 10;
const WALL_THICKNESS = 0.2;
const DOOR_HEIGHT = 7;
const EYE_HEIGHT = 5.3;
const PLAYER_RADIUS = 0.3;
const WALK_SPEED = 3.5;
const EPSILON = 0.001;
const ROOM_COLORS = {
    living: "#e6c9a8", bedroom: "#b5d8f0", passage: "#d5d5d5", kitchen: "#b8dfb8", bathroom: "#a8dce8",
    pooja: "#fde68a", store: "#e5e7eb", study: "#c7d2fe"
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

const scene = new THREE.Scene();
scene.background = new THREE.Color("#eeeeee");

const camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(30, 60, 20);
scene.add(new THREE.AmbientLight(0xffffff, 1.5), sun);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const walker = new PointerLockControls(camera, renderer.domElement);
const houseGroup = new THREE.Group();
scene.add(houseGroup);

const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const wallMaterial = material("#eeeeee");
const frameMaterial = material("#f5f5f5");
const glassMaterial = new THREE.MeshPhysicalMaterial({ color: "#83c9e8", transparent: true, opacity: 0.55, roughness: 0.15 });

const moving = { forward: false, backward: false, left: false, right: false };
let walking = false;
let collisionMeshes = [];
let cameraReady = false;
let pointerDown = null;
let lastTime = performance.now();

function setWalking(on) {
    walking = on;
    controls.enabled = !on;
    outsideButton.classList.toggle("active", !on);
    insideButton.classList.toggle("active", on);
}

insideButton.addEventListener("click", () => {
    const house = window.nirmanHouse;
    if (!house) return;

    const room = house.rooms[0];
    camera.position.set(room.x + room.width / 2, EYE_HEIGHT, house.plot.length - room.y - room.length / 2);
    setWalking(true);
    walker.lock();
});

outsideButton.addEventListener("click", () => {
    if (walker.isLocked) walker.unlock();
    else setWalking(false);
});

walker.addEventListener("unlock", () => {
    setWalking(false);
    Object.keys(moving).forEach(key => moving[key] = false);

    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    controls.target.copy(camera.position).add(direction.multiplyScalar(5));
});

window.addEventListener("keydown", event => {
    if (!walking || !KEYS[event.code]) return;
    event.preventDefault();
    moving[KEYS[event.code]] = true;
});

window.addEventListener("keyup", event => {
    if (KEYS[event.code]) moving[KEYS[event.code]] = false;
});

function canMoveTo(x, z) {
    const plot = window.nirmanHouse.plot;

    if (x < PLAYER_RADIUS || z < PLAYER_RADIUS || x > plot.width - PLAYER_RADIUS || z > plot.length - PLAYER_RADIUS) {
        return false;
    }

    return !collisionMeshes.some(mesh => {
        if (mesh.userData.openDoor) return false;

        const box = new THREE.Box3().setFromObject(mesh);
        if (box.max.y <= 0.1 || box.min.y >= EYE_HEIGHT + 0.3) return false;

        const dx = x - THREE.MathUtils.clamp(x, box.min.x, box.max.x);
        const dz = z - THREE.MathUtils.clamp(z, box.min.z, box.max.z);
        return dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS;
    });
}

function walk(delta) {
    if (!walker.isLocked) return;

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

    step.normalize().multiplyScalar(WALK_SPEED * delta);

    if (canMoveTo(camera.position.x + step.x, camera.position.z)) camera.position.x += step.x;
    if (canMoveTo(camera.position.x, camera.position.z + step.z)) camera.position.z += step.z;
}

renderer.domElement.addEventListener("pointerdown", event => {
    pointerDown = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener("click", event => {
    if (walking || !pointerDown) return;
    if (Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 5) return;

    const rect = renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, camera);

    const hit = raycaster.intersectObjects(houseGroup.children, true).find(item => item.object.userData.roomId);
    if (!hit) return;

    window.dispatchEvent(new CustomEvent("nirman:3d-select", {
        detail: { type: "room", id: hit.object.userData.roomId }
    }));
});

function addBox(width, height, depth, boxMaterial, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), boxMaterial);
    mesh.position.set(x, y, z);
    houseGroup.add(mesh);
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

function addWallPiece(wall, start, end, bottom, top, pieceMaterial = wallMaterial) {
    if (end - start <= EPSILON || top - bottom <= EPSILON) return;

    const middle = (start + end) / 2;
    const y = (bottom + top) / 2;

    collisionMeshes.push(wall.horizontal
        ? addBox(end - start, top - bottom, WALL_THICKNESS, pieceMaterial, middle, y, wall.coordinate)
        : addBox(WALL_THICKNESS, top - bottom, end - start, pieceMaterial, wall.coordinate, y, middle));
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

    if (door.isOpen) {
        pivot.rotation.y = (wall.horizontal ? -opening.inward : opening.inward) * swing * Math.PI / 2;
    }

    pivot.add(panel);
    houseGroup.add(pivot);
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

function update3DHouse(house, selectedRoomId = null) {
    if (!house) return;

    const { width, length } = house.plot;

    houseGroup.clear();
    collisionMeshes = [];

    houseGroup.scale.set(1, 1, -1);
    houseGroup.position.set(0, 0, length);

    addBox(width, 0.2, length, material("#bdbdbd"), width / 2, -0.1, length / 2);

    for (const room of house.rooms) {
        const floorMaterial = room.id === selectedRoomId
            ? material("#4b9cff", { emissive: "#1d4ed8", emissiveIntensity: 0.35 })
            : material(ROOM_COLORS[room.type] || "#ffffff");

        const floor = addBox(room.width, 0.12, room.length, floorMaterial, room.x + room.width / 2, 0.06, room.y + room.length / 2);
        floor.userData.roomId = room.id;
    }

    for (const area of house.areas || []) {
        const room = house.rooms.find(item => item.id === area.roomId);
        if (!room) continue;

        const x = Math.max(area.x, room.x);
        const y = Math.max(area.y, room.y);
        const width = Math.min(area.x + area.width, room.x + room.width) - x;
        const length = Math.min(area.y + area.length, room.y + room.length) - y;

        if (width > 0 && length > 0) {
            addBox(width, 0.02, length, material("#d8b4fe"), x + width / 2, 0.13, y + length / 2).userData.roomId = room.id;
        }
    }

    for (const fixture of house.fixtures || []) {
        collisionMeshes.push(addBox(fixture.width, WALL_HEIGHT, fixture.length, material("#8a8a8a"),
            fixture.x + fixture.width / 2, WALL_HEIGHT / 2, fixture.y + fixture.length / 2));
    }

    for (const wall of getWalls(house.rooms)) {
        addWall(wall, house);
    }

    if (!cameraReady) {
        camera.position.set(width * 1.25, length * 0.8, length * 1.25);
        controls.target.set(width / 2, 0, length / 2);
        cameraReady = true;
    }
}

window.update3DHouse = update3DHouse;

window.addEventListener("resize", () => {
    if (!container.clientWidth || !container.clientHeight) return;

    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
});

function animate() {
    requestAnimationFrame(animate);

    const now = performance.now();
    const delta = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (walking) walk(delta);
    else controls.update();

    renderer.render(scene, camera);
}

animate();

if (window.nirmanHouse) update3DHouse(window.nirmanHouse);
