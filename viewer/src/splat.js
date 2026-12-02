// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

// Modo "Gaussian splatting" (modelos fotorrealistas: .splat, .ksplat, .spz e .ply de splat).
// Usa o renderizador WebGPU do three.js (com recuo automático para WebGL2).
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GaussianSplat } from 'three/examples/jsm/objects/GaussianSplat.js';
import { SPLATLoader } from 'three/examples/jsm/loaders/SPLATLoader.js';
import { KSPLATLoader } from 'three/examples/jsm/loaders/KSPLATLoader.js';
import { SPZLoader } from 'three/examples/jsm/loaders/SPZLoader.js';
import { GaussianSplatPLYLoader } from 'three/examples/jsm/loaders/GaussianSplatPLYLoader.js';

export async function abrirSplat({ canvas, url, ext, buffer, autoGiro }) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  await renderer.init();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = autoGiro;
  controls.autoRotateSpeed = 1.2;
  controls.screenSpacePanning = true;

  let geometry;
  if (ext === 'ply') geometry = new GaussianSplatPLYLoader().parse(buffer);
  else if (ext === 'ksplat') geometry = await new KSPLATLoader().loadAsync(url);
  else if (ext === 'spz') geometry = await new SPZLoader().loadAsync(url);
  else geometry = await new SPLATLoader().loadAsync(url);

  const splat = new GaussianSplat(geometry);
  const pivot = new THREE.Group();
  pivot.add(splat);
  // splats vêm de câmeras com Y para baixo: desvira
  splat.rotation.x = Math.PI;
  scene.add(pivot);

  // centro e raio "robustos": ignora pontos soltos longe do modelo (comuns em splats)
  const robusto = (() => {
    const pos = geometry.attributes.position.array;
    const n = pos.length / 3, passo = Math.max(1, Math.floor(n / 50000));
    const xs = [], ys = [], zs = [];
    for (let i = 0; i < n; i += passo) { xs.push(pos[i * 3]); ys.push(pos[i * 3 + 1]); zs.push(pos[i * 3 + 2]); }
    const med = (a) => { const c = Float32Array.from(a).sort(); return c[c.length >> 1]; };
    const c = new THREE.Vector3(med(xs), med(ys), med(zs));
    const d = Float32Array.from(xs.map((x, i) => Math.hypot(x - c.x, ys[i] - c.y, zs[i] - c.z))).sort();
    return { centro: c, raio: Math.max(d[Math.floor(d.length * 0.92)] || 1, 1e-4) };
  })();

  let home = null;
  function enquadrar() {
    splat.updateMatrixWorld(true);
    const centro = robusto.centro.clone().applyMatrix4(splat.matrixWorld);
    const r = robusto.raio;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = (r / Math.sin(Math.min(vfov, hfov) / 2)) * 1.3;
    camera.near = r / 200;
    camera.far = r * 400;
    camera.updateProjectionMatrix();
    home = { pos: centro.clone().add(new THREE.Vector3(0, 0.25, 1).normalize().multiplyScalar(dist)), target: centro };
    resetView();
    controls.maxDistance = r * 30;
  }
  function resetView() {
    if (!home) return;
    camera.position.copy(home.pos);
    controls.target.copy(home.target);
    controls.update();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  }
  resize();
  enquadrar();
  window.addEventListener('resize', resize);

  renderer.setAnimationLoop(() => {
    if (document.hidden) return;
    controls.update();
    renderer.render(scene, camera);
  });

  const count = geometry.attributes.position.count;
  return {
    detalhes: (count >= 1e6 ? (count / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : count >= 1e3 ? (count / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : count) + ' splats',
    setGiro: (on) => { controls.autoRotate = on; },
    resetView,
    virar: () => { pivot.rotation.x += Math.PI / 2; enquadrar(); },
  };
}
