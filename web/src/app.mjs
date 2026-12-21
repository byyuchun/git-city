import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  LANGUAGE_COLORS,
  cityStats,
  commitLabel,
  districtMap,
  layoutBuildings,
  replayAt,
  validateDataset,
} from "./model.mjs";

const $ = (selector) => document.querySelector(selector);
const host = $("#canvasHost");
const canvas = document.createElement("canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
host.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#0a151d");
scene.fog = new THREE.Fog("#0a151d", 34, 88);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 150);
camera.position.set(21, 24, 27);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 11;
controls.maxDistance = 66;
controls.maxPolarAngle = Math.PI * 0.47;
controls.target.set(0, 0, 0);
controls.autoRotate = true;
controls.autoRotateSpeed = 0.34;
controls.addEventListener("start", () => { controls.autoRotate = false; });

scene.add(new THREE.HemisphereLight("#b5dcda", "#09111b", 1.25));
const moon = new THREE.DirectionalLight("#a4d9da", 2.05);
moon.position.set(-8, 17, 10);
moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
moon.shadow.camera.left = -30;
moon.shadow.camera.right = 30;
moon.shadow.camera.top = 30;
moon.shadow.camera.bottom = -30;
scene.add(moon);
const rim = new THREE.DirectionalLight("#d19cff", 0.55);
rim.position.set(17, 7, -12);
scene.add(rim);

const cityRoot = new THREE.Group();
scene.add(cityRoot);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const buildingMeshes = [];
const contributorLights = [];
const contributorColors = ["#79f0ca", "#a9a0ff", "#ffae75", "#71ceff", "#f28fb4", "#d7ee7e", "#ffa4e1", "#9bcd91"];
const state = { dataset: null, districts: null, index: 0, timer: null, hovered: null, toastTimer: null, needsFit: true, catalog: null, activeDemoId: null };

function disposeGroup(group) {
  group.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    if (object.material) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
    }
  });
  group.clear();
}

function makeLabel(text) {
  const label = document.createElement("canvas");
  label.width = 512;
  label.height = 128;
  const context = label.getContext("2d");
  context.fillStyle = "rgba(9, 21, 29, .78)";
  context.beginPath();
  context.roundRect(4, 14, 504, 98, 18);
  context.fill();
  context.strokeStyle = "rgba(110, 195, 174, .25)";
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = "#a2beb8";
  context.font = "500 36px 'DM Mono', monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text.length > 23 ? `${text.slice(0, 20)}…` : text, 256, 64);
  const texture = new THREE.CanvasTexture(label);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(4.1, 1.025, 1);
  return sprite;
}

function addGround(districts) {
  let maxExtent = 13;
  for (const center of districts.values()) maxExtent = Math.max(maxExtent, Math.abs(center.x), Math.abs(center.z));
  const size = maxExtent * 2 + 18;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ color: "#0a1820", roughness: 0.9, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.17;
  ground.receiveShadow = true;
  cityRoot.add(ground);

  const grid = new THREE.GridHelper(size, Math.max(20, Math.round(size / 1.8)), "#25434a", "#182c36");
  grid.position.y = -0.14;
  grid.material.transparent = true;
  grid.material.opacity = 0.24;
  cityRoot.add(grid);

  const horizon = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ color: "#274b49", transparent: true, opacity: 0.055, side: THREE.DoubleSide }),
  );
  horizon.rotation.x = -Math.PI / 2;
  horizon.position.y = -0.16;
  cityRoot.add(horizon);
}

function addDistricts(files) {
  const counts = new Map();
  for (const file of files) counts.set(file.directory, (counts.get(file.directory) || 0) + 1);
  for (const [directory, center] of state.districts) {
    const side = Math.max(8.8, Math.min(19, Math.ceil(Math.sqrt(counts.get(directory) || 1)) * 2.05 + 2.4));
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(side, 0.16, side),
      new THREE.MeshStandardMaterial({ color: "#13252d", roughness: 0.8, metalness: 0.15, emissive: "#102923", emissiveIntensity: 0.18 }),
    );
    plate.position.set(center.x, -0.04, center.z);
    plate.receiveShadow = true;
    cityRoot.add(plate);
    const border = new THREE.LineSegments(
      new THREE.EdgesGeometry(plate.geometry),
      new THREE.LineBasicMaterial({ color: "#4a8881", transparent: true, opacity: 0.32 }),
    );
    border.position.copy(plate.position);
    cityRoot.add(border);
    const label = makeLabel(directory === "root" ? "root files" : directory);
    label.position.set(center.x, 0.1, center.z + side / 2 + 0.95);
    cityRoot.add(label);
  }
}

function addBuilding(building, animate) {
  const base = 0.91;
  const targetHeight = Math.max(0.2, building.height);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(base, targetHeight, base),
    new THREE.MeshStandardMaterial({
      color: building.color,
      roughness: 0.4,
      metalness: 0.2,
      emissive: building.color,
      emissiveIntensity: 0.115,
    }),
  );
  mesh.position.set(building.x, animate ? targetHeight * 0.025 : targetHeight / 2, building.z);
  mesh.scale.y = animate ? 0.05 : 1;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { ...building, targetHeight, targetY: targetHeight / 2, born: animate };
  cityRoot.add(mesh);
  buildingMeshes.push(mesh);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(base + 0.12, 0.1, base + 0.12),
    new THREE.MeshStandardMaterial({ color: building.color, roughness: 0.35, metalness: 0.15, emissive: building.color, emissiveIntensity: 0.32 }),
  );
  roof.position.set(building.x, animate ? 0.08 : targetHeight + 0.05, building.z);
  if (animate) roof.scale.y = 0.08;
  roof.userData.roof = true;
  roof.userData.owner = mesh;
  cityRoot.add(roof);
  mesh.userData.roof = roof;
}

function findFocus(commitIndex, contributor, files, locations) {
  const available = new Set(files.map((file) => file.path));
  for (let index = commitIndex; index >= 0; index -= 1) {
    const commit = state.dataset.commits[index];
    if (commit.author?.id !== contributor.id) continue;
    for (const change of [...commit.changes].reverse()) {
      if (!change.deleted && available.has(change.path)) return locations.get(change.path);
    }
  }
  return locations.values().next().value;
}

function addContributorLights(commitIndex, files, locations) {
  const contributors = new Map();
  for (let index = 0; index <= commitIndex; index += 1) {
    const author = state.dataset.commits[index].author;
    if (!author) continue;
    const entry = contributors.get(author.id) || { ...author, count: 0, first: index };
    entry.count += 1;
    contributors.set(author.id, entry);
  }
  const sorted = [...contributors.values()].sort((a, b) => b.count - a.count || a.first - b.first);
  renderContributors(sorted);
  sorted.slice(0, 7).forEach((contributor, index) => {
    const focus = findFocus(commitIndex, contributor, files, locations);
    if (!focus) return;
    const color = contributorColors[index % contributorColors.length];
    const light = new THREE.Group();
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 14, 10),
      new THREE.MeshBasicMaterial({ color, toneMapped: false }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 12, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false, toneMapped: false }),
    );
    const point = new THREE.PointLight(color, 2.1, 7, 1.7);
    point.position.y = 0;
    light.add(halo, orb, point);
    light.userData = { focus, phase: index * 1.72, color };
    light.position.set(focus.x, focus.height + 1.05, focus.z);
    cityRoot.add(light);
    contributorLights.push(light);
  });
}

function clearCity() {
  buildingMeshes.length = 0;
  contributorLights.length = 0;
  disposeGroup(cityRoot);
}

function renderContributors(contributors) {
  const container = $("#contributors");
  container.replaceChildren();
  $("#contributorCount").textContent = String(contributors.length).padStart(2, "0");
  for (const [index, contributor] of contributors.slice(0, 5).entries()) {
    const row = document.createElement("div");
    row.className = "contributor";
    const dot = document.createElement("span");
    dot.className = "contributor-dot";
    dot.style.color = contributorColors[index % contributorColors.length];
    dot.style.backgroundColor = contributorColors[index % contributorColors.length];
    const name = document.createElement("span");
    name.className = "contributor-name";
    name.textContent = contributor.name;
    const count = document.createElement("span");
    count.className = "contributor-count";
    count.textContent = `${contributor.count} ${contributor.count === 1 ? "commit" : "commits"}`;
    row.append(dot, name, count);
    container.append(row);
  }
  if (contributors.length === 0) container.textContent = "No contributors in this snapshot";
}

function renderLegend(files) {
  const languages = new Map();
  for (const file of files) languages.set(file.language, (languages.get(file.language) || 0) + 1);
  const ordered = [...languages.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  $("#languageCount").textContent = `${ordered.length} LANGUAGES`;
  $("#legend").replaceChildren();
  for (const [language] of ordered.slice(0, 8)) {
    const item = document.createElement("span");
    item.className = "legend-item";
    const swatch = document.createElement("i");
    swatch.className = "legend-swatch";
    swatch.style.backgroundColor = LANGUAGE_COLORS[language] || LANGUAGE_COLORS.Other;
    item.append(swatch, document.createTextNode(language));
    $("#legend").append(item);
  }
  if (ordered.length > 8) {
    const extra = document.createElement("span");
    extra.className = "legend-item";
    extra.textContent = `+${ordered.length - 8}`;
    $("#legend").append(extra);
  }
}

function renderCity(animate = true) {
  if (!state.dataset) return;
  clearCity();
  const files = replayAt(state.dataset, state.index);
  const buildings = layoutBuildings(files, state.districts);
  addGround(state.districts);
  addDistricts(buildings);
  const locations = new Map();
  for (const building of buildings) {
    addBuilding(building, animate);
    locations.set(building.path, building);
  }
  addContributorLights(state.index, files, locations);
  renderLegend(files);
  const stats = cityStats(files);
  $("#fileCount").textContent = stats.files.toLocaleString("en");
  $("#lineCount").textContent = stats.lines.toLocaleString("en");
  if (state.needsFit) {
    fitCamera();
    state.needsFit = false;
  }
}

function fitCamera() {
  const points = [...state.districts.values()];
  const extent = points.reduce((largest, point) => Math.max(largest, Math.abs(point.x), Math.abs(point.z)), 5);
  const spread = Math.max(14, extent * 1.4);
  controls.target.set(0, 0.1, 0);
  camera.position.set(spread * 0.94, spread * 1.1, spread * 1.17);
  camera.far = spread * 7;
  camera.updateProjectionMatrix();
  controls.minDistance = Math.max(8, spread * 0.62);
  controls.maxDistance = spread * 3.6;
  scene.fog.near = spread * 1.05;
  scene.fog.far = spread * 3.3;
  scene.fog.needsUpdate = true;
  controls.update();
}

function updateTimelineTicks() {
  const ticks = $("#timelineTicks");
  ticks.replaceChildren();
  const total = state.dataset.commits.length;
  const amount = Math.min(total, 13);
  for (let index = 0; index < amount; index += 1) {
    const commitIndex = amount === 1 ? 0 : Math.round(index * (total - 1) / (amount - 1));
    const tick = document.createElement("i");
    tick.style.left = `${total === 1 ? 0 : commitIndex / (total - 1) * 100}%`;
    tick.classList.toggle("active", commitIndex === state.index);
    ticks.append(tick);
  }
}

function updateUI() {
  const commit = state.dataset.commits[state.index];
  const last = state.dataset.commits.at(-1);
  const total = state.dataset.commits.length;
  $("#repoName").textContent = state.dataset.repository?.name || "unnamed repository";
  $("#commitDate").textContent = commitLabel(commit);
  $("#commitMessage").textContent = commit.message || "untitled commit";
  $("#commitAuthor").textContent = commit.author?.name || "Unknown contributor";
  $("#commitHash").textContent = commit.short || String(commit.sha || "").slice(0, 7);
  $("#currentDate").textContent = commitLabel(commit);
  $("#totalDate").textContent = commitLabel(last);
  $("#timelineCount").textContent = `${total} COMMITS`;
  $("#timelinePosition").innerHTML = `${String(state.index + 1).padStart(2, "0")} <i>/</i> ${String(total).padStart(2, "0")}`;
  const slider = $("#timeline");
  slider.max = String(total - 1);
  slider.value = String(state.index);
  const progress = total > 1 ? state.index / (total - 1) * 100 : 0;
  slider.style.setProperty("--progress", `${progress}%`);
  updateTimelineTicks();
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
}

function setDataset(dataset, message = "City loaded. Drag to orbit the blocks.") {
  stopPlayback();
  state.dataset = validateDataset(dataset);
  state.index = 0;
  state.districts = districtMap(state.dataset);
  state.needsFit = true;
  state.activeDemoId = null;
  updateUI();
  renderDemoOptions();
  renderCity(false);
  showToast(message);
}

function renderDemoOptions() {
  if (!state.catalog) return;
  const container = $("#demoOptions");
  container.replaceChildren();
  for (const [index, demo] of state.catalog.demos.entries()) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = `demo-option${state.activeDemoId === demo.id ? " is-selected" : ""}`;
    option.setAttribute("aria-pressed", String(state.activeDemoId === demo.id));
    option.style.setProperty("--demo-color", contributorColors[index % contributorColors.length]);
    const mark = document.createElement("span");
    mark.className = "demo-option-mark";
    mark.textContent = demo.repository.slice(0, 1).toUpperCase();
    const copy = document.createElement("span");
    copy.className = "demo-option-copy";
    const name = document.createElement("strong");
    name.textContent = demo.repository;
    const description = document.createElement("span");
    description.textContent = demo.description;
    copy.append(name, description);
    const arrow = document.createElement("span");
    arrow.className = "demo-option-arrow";
    arrow.textContent = "→";
    option.append(mark, copy, arrow);
    option.addEventListener("click", () => loadDemo(demo));
    container.append(option);
  }
}

async function loadDemo(demo, notify = true) {
  try {
    const response = await fetch(`./data/${demo.file}`);
    if (!response.ok) throw new Error(`Could not load ${demo.repository} (${response.status}).`);
    const dataset = await response.json();
    setDataset(dataset, `Loaded ${demo.repository}.`);
    state.activeDemoId = demo.id;
    $("#sourceLabel").textContent = "PUBLIC DEMO";
    $("#demoMenu").hidden = true;
    $("#demoButton").setAttribute("aria-expanded", "false");
    renderDemoOptions();
  } catch (error) {
    if (notify) showToast(error.message || "Could not load this demo.");
    else throw error;
  }
}

function stopPlayback() {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  $("#playButton").classList.remove("is-playing");
  $("#playButton").setAttribute("aria-label", "Play history");
}

function advance() {
  if (state.index >= state.dataset.commits.length - 1) {
    stopPlayback();
    return;
  }
  state.index += 1;
  updateUI();
  renderCity(true);
}

function togglePlayback() {
  if (state.timer) {
    stopPlayback();
    return;
  }
  if (state.index >= state.dataset.commits.length - 1) {
    state.index = 0;
    updateUI();
    renderCity(false);
  }
  $("#playButton").classList.add("is-playing");
  $("#playButton").setAttribute("aria-label", "Pause history");
  state.timer = setInterval(advance, 1120);
  advance();
}

$("#timeline").addEventListener("input", (event) => {
  stopPlayback();
  state.index = Number(event.currentTarget.value);
  updateUI();
  renderCity(true);
});
$("#playButton").addEventListener("click", togglePlayback);
$("#nextButton").addEventListener("click", () => { stopPlayback(); advance(); });
$("#uploadButton").addEventListener("click", () => $("#fileInput").click());
$("#demoButton").addEventListener("click", () => {
  const menu = $("#demoMenu");
  menu.hidden = !menu.hidden;
  $("#demoButton").setAttribute("aria-expanded", String(!menu.hidden));
});
document.addEventListener("pointerdown", (event) => {
  if (event.target.closest("#demoMenu, #demoButton")) return;
  $("#demoMenu").hidden = true;
  $("#demoButton").setAttribute("aria-expanded", "false");
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  $("#demoMenu").hidden = true;
  $("#demoButton").setAttribute("aria-expanded", "false");
});
$("#fileInput").addEventListener("change", async (event) => {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  try {
    setDataset(JSON.parse(await file.text()), `Opened ${file.name}`);
    $("#sourceLabel").textContent = "YOUR EXPORT";
    $("#demoMenu").hidden = true;
    $("#demoButton").setAttribute("aria-expanded", "false");
  } catch (error) {
    showToast(error.message || "Could not read that export.");
  } finally {
    event.currentTarget.value = "";
  }
});

renderer.domElement.addEventListener("pointermove", (event) => {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = (event.clientX - rect.left) / rect.width * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
});
renderer.domElement.addEventListener("pointerleave", () => {
  state.hovered = null;
  $("#hoverCard").hidden = true;
});

function animate(time = 0) {
  requestAnimationFrame(animate);
  for (const mesh of buildingMeshes) {
    if (!mesh.userData.born) continue;
    const delta = 1 - mesh.scale.y;
    mesh.scale.y += Math.max(0.008, delta * 0.075);
    mesh.position.y = mesh.userData.targetY * mesh.scale.y;
    const roof = mesh.userData.roof;
    if (roof) {
      roof.position.y = (mesh.userData.targetHeight + 0.05) * mesh.scale.y;
      roof.scale.y = Math.max(0.08, mesh.scale.y);
    }
    if (delta < 0.025) {
      mesh.scale.y = 1;
      mesh.position.y = mesh.userData.targetY;
      mesh.userData.born = false;
      if (roof) {
        roof.position.y = mesh.userData.targetHeight + 0.05;
        roof.scale.y = 1;
      }
    }
  }
  contributorLights.forEach((light, index) => {
    const { focus, phase } = light.userData;
    const angle = time * 0.00048 + phase;
    light.position.set(focus.x + Math.cos(angle) * 0.78, focus.height + 1.15 + Math.sin(time * 0.0012 + index) * 0.13, focus.z + Math.sin(angle) * 0.78);
  });
  controls.update();
  renderer.render(scene, camera);

  raycaster.setFromCamera(pointer, camera);
  const found = raycaster.intersectObjects(buildingMeshes, false)[0]?.object || null;
  if (found !== state.hovered) {
    state.hovered = found;
    const card = $("#hoverCard");
    if (!found) card.hidden = true;
    else {
      card.innerHTML = `<strong></strong><span></span>`;
      card.querySelector("strong").textContent = found.userData.path;
      card.querySelector("span").textContent = `${found.userData.lines.toLocaleString("en")} lines · ${found.userData.language} · ${found.userData.directory}`;
      card.hidden = false;
    }
  }
  if (state.hovered) {
    const card = $("#hoverCard");
    const hostRect = host.getBoundingClientRect();
    card.style.left = `${Math.min(window.innerWidth - 190, Math.max(12, pointer.x * hostRect.width / 2 + hostRect.width / 2 + 14))}px`;
    card.style.top = `${Math.max(56, -pointer.y * hostRect.height / 2 + hostRect.height / 2 + 12)}px`;
  }
}

function resize() {
  const width = Math.max(1, host.clientWidth);
  const height = Math.max(1, host.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host);
window.addEventListener("resize", resize);
resize();

try {
  const catalogResponse = await fetch("./data/catalog.json");
  if (!catalogResponse.ok) throw new Error(`Demo list could not be loaded (${catalogResponse.status}).`);
  state.catalog = await catalogResponse.json();
  if (state.catalog.format !== "git-city-catalog" || !Array.isArray(state.catalog.demos)) throw new Error("The bundled demo list is not valid.");
  renderDemoOptions();
  const initialDemo = state.catalog.demos.find((demo) => demo.id === state.catalog.default);
  if (!initialDemo) throw new Error("The default public demo is missing from the catalog.");
  await loadDemo(initialDemo, false);
  animate();
} catch (error) {
  try {
    const fallback = await fetch("./data/demo.json");
    if (!fallback.ok) throw error;
    state.catalog = null;
    setDataset(await fallback.json(), "Sample city ready. Demo list could not be loaded.");
    $("#sourceLabel").textContent = "SAMPLE DATA";
    animate();
  } catch {
    $("#sceneError").textContent = `${error.message || "The 3D scene could not be started."} Check your connection and reload.`;
    $("#sceneError").hidden = false;
  }
}
