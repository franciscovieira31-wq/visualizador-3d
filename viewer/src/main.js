// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

// Visualizador 3D — motor de visualização (three.js)
// Abre GLB, GLTF, STL, OBJ (+MTL), FBX, PLY, 3MF e DAE.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';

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
const draco = new DRACOLoader(manager).setDecoderPath('libs/draco/');
const ktx2 = new KTX2Loader(manager).setTranscoderPath('libs/basis/').detectSupport(renderer);
const gltfLoader = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);

const defaultMaterial = () => new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.15, roughness: 0.55 });

function extOf(name) {
  const m = /\.([a-z0-9]+)(?:$|\?)/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

async function loadFromUrl(url, name) {
  const ext = extOf(name || url);
  switch (ext) {
    case 'glb':
    case 'gltf': {
      const g = await gltfLoader.loadAsync(url);
      return { object: g.scene || g.scenes[0], animations: g.animations };
    }
    case 'stl': {
      const geo = await new STLLoader(manager).loadAsync(url);
      geo.computeVertexNormals();
      const mat = geo.hasColors
        ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.6 })
        : defaultMaterial();
      return { object: new THREE.Mesh(geo, mat), animations: [] };
    }
    case 'obj': {
      const loader = new OBJLoader(manager);
      const mtlUrl = url.replace(/\.obj(\?|$)/i, '.mtl$1');
      try {
        const res = await fetch(mtlUrl);
        if (res.ok) {
          const mtl = new MTLLoader(manager).parse(await res.text(), mtlUrl.substring(0, mtlUrl.lastIndexOf('/') + 1));
          mtl.preload();
          loader.setMaterials(mtl);
        }
      } catch (_) { /* sem .mtl */ }
      const obj = await loader.loadAsync(url);
      obj.traverse((o) => { if (o.isMesh && !o.material?.map && o.material?.name === '') o.material = defaultMaterial(); });
      return { object: obj, animations: [] };
    }
    case 'fbx': {
      const obj = await new FBXLoader(manager).loadAsync(url);
      return { object: obj, animations: obj.animations || [] };
    }
    case 'ply': {
      const geo = await new PLYLoader(manager).loadAsync(url);
      if (geo.index || geo.attributes.normal) {
        if (!geo.attributes.normal) geo.computeVertexNormals();
        const mat = geo.attributes.color
          ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
          : defaultMaterial();
        return { object: new THREE.Mesh(geo, mat), animations: [] };
      }
      // nuvem de pontos
      const mat = new THREE.PointsMaterial({ size: 0.01, vertexColors: !!geo.attributes.color, color: geo.attributes.color ? 0xffffff : 0xb9c2cc });
      return { object: new THREE.Points(geo, mat), animations: [], points: true };
    }
    case '3mf': {
      const obj = await new ThreeMFLoader(manager).loadAsync(url);
      obj.rotation.x = -Math.PI / 2; // 3MF usa Z para cima
      return { object: obj, animations: [] };
    }
    case 'dae': {
      const c = await new ColladaLoader(manager).loadAsync(url);
      return { object: c.scene, animations: c.scene.animations || [] };
    }
    default:
      throw new Error('Formato não suportado: .' + (ext || '?'));
  }
}

// ---------- montagem do modelo na cena ----------
function clearModel() {
  if (!model) return;
  scene.remove(model);
  model.traverse((o) => {
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => m?.dispose?.());
  });
  model = null;
  mixer = null;
}

function placeModel(result) {
  clearModel();
  const wrapper = new THREE.Group();
  wrapper.add(result.object);
  model = wrapper;

  let tris = 0, meshes = 0, verts = 0;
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
    }
  });

  // centraliza e apoia no chão
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  result.object.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  scene.add(model);

  const radius = Math.max(size.length() / 2, 1e-4);
  if (result.points) {
    model.traverse((o) => { if (o.isPoints) o.material.size = radius / 250; });
  }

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
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const dist = radius / Math.sin(fov / 2) * 1.15;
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

  const fmt = (v) => v >= 1e6 ? (v / 1e6).toFixed(1) + ' mi' : v >= 1e3 ? (v / 1e3).toFixed(1) + ' mil' : String(v);
  const dims = [size.x, size.y, size.z].map((v) => v.toPrecision(3)).join(' × ');
  const parts = [];
  if (tris) parts.push(fmt(tris) + ' triângulos');
  else if (verts) parts.push(fmt(verts) + ' pontos');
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

$('btnGiro').onclick = () => { prefs.giro = controls.autoRotate = !controls.autoRotate; setActive('btnGiro', prefs.giro); savePrefs(); };
$('btnCentro').onclick = resetView;
$('btnMalha').onclick = () => { wireframe = !wireframe; applyWireframe(); setActive('btnMalha', wireframe); };
$('btnGrade').onclick = () => { prefs.grade = !prefs.grade; if (grid) grid.visible = prefs.grade; setActive('btnGrade', prefs.grade); savePrefs(); };
$('btnTema').onclick = () => { prefs.tema = prefs.tema === 'escuro' ? 'claro' : 'escuro'; applyTheme(); savePrefs(); };
$('btnAnim').onclick = () => {
  if (!mixer) return;
  mixer.timeScale = mixer.timeScale ? 0 : 1;
  setActive('btnAnim', mixer.timeScale !== 0);
};
canvas.addEventListener('dblclick', resetView);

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
  $('nome').textContent = name || decodeURIComponent(url.split('/').pop().split('?')[0]);
  $('detalhes').textContent = '';
  showStatus('Carregando…');
  try {
    const result = await loadFromUrl(url, name);
    placeModel(result);
    showStatus('');
  } catch (e) {
    console.error(e);
    showStatus('Não foi possível abrir este arquivo.\n' + (e && e.message ? e.message : ''), true);
  }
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
  const main = files.find((f) => /\.(glb|gltf|stl|obj|fbx|ply|3mf|dae)$/i.test(f.name)) || files[0];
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

renderer.setAnimationLoop(() => {
  if (document.hidden) return;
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
else showStatus('Arraste um arquivo 3D para cá\n(GLB, GLTF, STL, OBJ, FBX, PLY, 3MF, DAE)');
