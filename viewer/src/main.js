// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

// Visualizador 3D — motor de visualização (three.js)
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { criarLeitores, extOf, plyEhSplat, FORMATOS, TODOS } from './formatos.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const prefs = loadPrefs();

// ---------- cena ----------
const canvas = $('cena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
camera.position.set(2.5, 1.6, 3);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.autoRotate = prefs.giro;
controls.autoRotateSpeed = 1.6;
controls.screenSpacePanning = true;

const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
keyLight.position.set(3, 6, 4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.bias = -0.0005;
scene.add(keyLight, keyLight.target);
scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 0.5));

const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.22 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

let grid = null;
let model = null;
let mixer = null;
let clock = new THREE.Clock();
let wireframe = false;
let home = null;

// ---------- carregadores ----------
const manager = new THREE.LoadingManager();
const carregar = criarLeitores(renderer, manager);
let modo = null; // modo especial (splat) quando ativo

// ---------- montagem do modelo na cena ----------
let ultimo = null;
let virarPassos = 0;

function clearModel(dispose = true) {
  if (!model) return;
  scene.remove(model);
  if (dispose) {
    model.traverse((o) => {
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => m?.dispose?.());
    });
  }
  // solta o objeto original para poder ser reposicionado
  if (!dispose && ultimo) ultimo.object.parent?.remove(ultimo.object);
  model = null;
  mixer = null;
}

function placeModel(result, reaproveitar = false) {
  clearModel(!reaproveitar);
  const wrapper = new THREE.Group();
  const giro = new THREE.Group(); // recebe as rotações do botão "endireitar"
  giro.rotation.x = virarPassos * (Math.PI / 2);
  giro.add(result.object);
  wrapper.add(giro);
  model = wrapper;
  ultimo = result;

  let tris = 0, meshes = 0, verts = 0, linhas = 0;
  model.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      o.castShadow = true;
      o.receiveShadow = true;
      const g = o.geometry;
      const n = g.index ? g.index.count : g.attributes.position.count;
      tris += Math.floor(n / 3);
      verts += g.attributes.position.count;
    } else if (o.isPoints) {
      verts += o.geometry.attributes.position.count;
    } else if (o.isLine) {
      linhas += o.geometry.attributes.position.count;
    }
  });

  // centraliza e apoia no chão
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  giro.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  scene.add(model);

  const radius = Math.max(size.length() / 2, 1e-4);
  model.traverse((o) => { if (o.isPoints && o.material.sizeAttenuation !== false) o.material.size = radius / 300; });

  // chão, grade e sombra proporcionais
  ground.scale.setScalar(radius * 8);
  ground.position.y = 0;
  if (grid) scene.remove(grid);
  grid = new THREE.GridHelper(radius * 6, 24, 0x888888, 0x888888);
  grid.material.transparent = true;
  grid.material.opacity = 0.18;
  grid.visible = prefs.grade;
  scene.add(grid);

  const s = keyLight.shadow.camera;
  s.left = s.bottom = -radius * 2;
  s.right = s.top = radius * 2;
  s.near = 0.01;
  s.far = radius * 20;
  keyLight.position.set(radius * 2, radius * 4, radius * 3);
  keyLight.target.position.set(0, size.y / 2, 0);
  s.updateProjectionMatrix();

  // câmera
  camera.near = radius / 100;
  camera.far = radius * 100;
  camera.updateProjectionMatrix();
  resize();
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const dist = radius / Math.sin(Math.min(vfov, hfov) / 2) * 1.1;
  const target = new THREE.Vector3(0, size.y / 2, 0);
  const dir = new THREE.Vector3(1, 0.55, 1.25).normalize();
  home = { pos: target.clone().add(dir.multiplyScalar(dist)), target };
  resetView();
  controls.minDistance = radius * 0.05;
  controls.maxDistance = radius * 20;

  // animações
  const anims = result.animations || [];
  if (anims.length) {
    mixer = new THREE.AnimationMixer(result.object);
    mixer.clipAction(anims[0]).play();
  }
  $('btnAnim').hidden = anims.length === 0;
  setActive('btnAnim', anims.length > 0);

  applyWireframe();

  const num = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const fmt = (v) => v >= 1e6 ? num(v / 1e6) + ' mi' : v >= 1e3 ? num(v / 1e3) + ' mil' : String(v);
  const dims = [size.x, size.y, size.z].map((v) => v.toLocaleString('pt-BR', { maximumSignificantDigits: 3 })).join(' × ');
  const parts = [];
  if (tris) parts.push(fmt(tris) + ' triângulos');
  else if (verts) parts.push(fmt(verts) + ' pontos');
  else if (linhas) parts.push(fmt(linhas) + ' pontos de trajeto');
  if (meshes > 1) parts.push(meshes + ' partes');
  if (anims.length) parts.push(anims.length + (anims.length > 1 ? ' animações' : ' animação'));
  parts.push(dims);
  $('detalhes').textContent = parts.join('  ·  ');
}

function resetView() {
  if (!home) return;
  camera.position.copy(home.pos);
  controls.target.copy(home.target);
  controls.update();
}

function applyWireframe() {
  if (!model) return;
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => { if (m && 'wireframe' in m) m.wireframe = wireframe; });
  });
}

// ---------- interface ----------
function setActive(id, on) { $(id).classList.toggle('ativo', !!on); }

function applyTheme() {
  document.body.dataset.tema = prefs.tema;
}

function savePrefs() {
  try { localStorage.setItem('v3d-prefs', JSON.stringify(prefs)); } catch (_) {}
}
function loadPrefs() {
  const temaSistema = new URLSearchParams(location.search).get('tema') === 'claro' ? 'claro' : 'escuro';
  const def = { giro: true, grade: true, tema: temaSistema };
  try { return Object.assign(def, JSON.parse(localStorage.getItem('v3d-prefs') || '{}')); } catch (_) { return def; }
}

$('btnGiro').onclick = () => {
  prefs.giro = controls.autoRotate = !controls.autoRotate;
  modo?.setGiro(prefs.giro);
  setActive('btnGiro', prefs.giro);
  savePrefs();
};
$('btnCentro').onclick = () => (modo ? modo.resetView() : resetView());
$('btnVirar').onclick = () => {
  if (modo) return modo.virar();
  if (!ultimo) return;
  virarPassos = (virarPassos + 1) % 4;
  placeModel(ultimo, true);
};
$('btnMalha').onclick = () => { wireframe = !wireframe; applyWireframe(); setActive('btnMalha', wireframe); };
$('btnGrade').onclick = () => { prefs.grade = !prefs.grade; if (grid) grid.visible = prefs.grade; setActive('btnGrade', prefs.grade); savePrefs(); };
$('btnTema').onclick = () => { prefs.tema = prefs.tema === 'escuro' ? 'claro' : 'escuro'; applyTheme(); savePrefs(); };
$('btnAnim').onclick = () => {
  if (!mixer) return;
  mixer.timeScale = mixer.timeScale ? 0 : 1;
  setActive('btnAnim', mixer.timeScale !== 0);
};
canvas.addEventListener('dblclick', () => (modo ? modo.resetView() : resetView()));

setActive('btnGiro', prefs.giro);
setActive('btnGrade', prefs.grade);
applyTheme();

function showStatus(text, isError) {
  const el = $('status');
  el.hidden = !text;
  el.textContent = text || '';
  el.classList.toggle('erro', !!isError);
}

manager.onProgress = (_u, loaded, total) => {
  if (total > 1) showStatus(`Carregando… ${Math.round((loaded / total) * 100)}%`);
};

async function open(url, name) {
  name = name || decodeURIComponent(url.split('/').pop().split(/[?#]/)[0]);
  const ext = extOf(name);
  $('nome').textContent = name;
  $('detalhes').textContent = '';
  showStatus('Carregando…');
  try {
    let buffer = null;
    if (ext === 'ply') buffer = await (await fetch(url)).arrayBuffer();
    if (FORMATOS.splat.includes(ext) || (ext === 'ply' && plyEhSplat(buffer))) {
      await abrirModoSplat(url, ext, buffer);
    } else {
      const result = await carregar(url, name, buffer);
      placeModel(result);
    }
    showStatus('');
  } catch (e) {
    console.error(e);
    showStatus('Não foi possível abrir este arquivo.\n' + (e && e.message ? e.message : ''), true);
  }
}

async function abrirModoSplat(url, ext, buffer) {
  clearModel();
  ativo = false;
  renderer.setAnimationLoop(null);
  // o WebGPU precisa de um canvas próprio
  const novo = document.createElement('canvas');
  novo.id = 'cena';
  novo.tabIndex = 0;
  canvas.replaceWith(novo);
  novo.addEventListener('dblclick', () => modo?.resetView());
  ['btnMalha', 'btnGrade', 'btnAnim', 'btnTema'].forEach((id) => { $(id).hidden = id !== 'btnTema'; });
  const { abrirSplat } = await import('./splat.js');
  modo = await abrirSplat({ canvas: novo, url, ext, buffer, autoGiro: prefs.giro });
  $('detalhes').textContent = modo.detalhes;
}

// abrir arrastando um arquivo (modo navegador / teste)
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files || [])];
  if (!files.length) return;
  const map = new Map(files.map((f) => [f.name, URL.createObjectURL(f)]));
  manager.setURLModifier((u) => {
    const base = decodeURIComponent(u.split('/').pop());
    return map.get(base) || u;
  });
  const main = files.find((f) => TODOS.includes(extOf(f.name))) || files[0];
  open(map.get(main.name) + '#' + main.name, main.name);
});

// ---------- laço de desenho ----------
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  }
}

let ativo = true;
renderer.setAnimationLoop(() => {
  if (!ativo || document.hidden) return;
  resize();
  const dt = clock.getDelta();
  if (mixer) mixer.update(dt);
  controls.update();
  renderer.render(scene, camera);
});

// expõe para o anfitrião (Windows) e testes
window.visualizador3D = { open, resetView };

const src = params.get('src');
if (src) open(src, params.get('name') || undefined);
else showStatus('Arraste um arquivo 3D para cá\n(' + TODOS.map((e) => e.toUpperCase()).join(', ') + ')');
