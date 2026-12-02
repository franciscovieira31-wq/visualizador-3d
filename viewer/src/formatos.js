// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

// Leitores de todos os formatos (modo normal, WebGL).
import * as THREE from 'three';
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
import { KMZLoader } from 'three/examples/jsm/loaders/KMZLoader.js';
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
import { USDZLoader } from 'three/examples/jsm/loaders/USDZLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { VRMLLoader } from 'three/examples/jsm/loaders/VRMLLoader.js';
import { Rhino3dmLoader } from 'three/examples/jsm/loaders/3DMLoader.js';
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
import { LWOLoader } from 'three/examples/jsm/loaders/LWOLoader.js';
import { VOXLoader, buildMesh as buildVoxMesh } from 'three/examples/jsm/loaders/VOXLoader.js';
import { PCDLoader } from 'three/examples/jsm/loaders/PCDLoader.js';
import { XYZLoader } from 'three/examples/jsm/loaders/XYZLoader.js';
import { GCodeLoader } from 'three/examples/jsm/loaders/GCodeLoader.js';

export const FORMATOS = {
  normal: ['glb', 'gltf', 'stl', 'obj', 'fbx', 'ply', '3mf', 'dae', 'kmz', 'usdz', 'usd', 'usda', 'usdc',
    '3ds', 'wrl', 'vrml', '3dm', 'amf', 'lwo', 'vox', 'pcd', 'xyz', 'gcode', 'gco',
    'step', 'stp', 'iges', 'igs', 'brep', 'brp', 'ifc'],
  splat: ['splat', 'ksplat', 'spz'],
};
export const TODOS = [...FORMATOS.normal, ...FORMATOS.splat];

const ZUP = -Math.PI / 2; // formatos de CAD/engenharia usam Z para cima

export function extOf(name) {
  const m = /\.([a-z0-9]+)(?:$|[?#])/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

const defaultMaterial = () => new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.15, roughness: 0.55, side: THREE.DoubleSide });

/** Verifica se um .ply é um "Gaussian splat" (tem f_dc_0 no cabeçalho). */
export function plyEhSplat(buffer) {
  const head = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4096)));
  return /property\s+\w+\s+f_dc_0/.test(head);
}

async function fetchBuffer(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Arquivo não encontrado (' + r.status + ')');
  return r.arrayBuffer();
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Falha ao carregar ' + src));
    document.head.appendChild(s);
  });
}

export function criarLeitores(renderer, manager) {
  const draco = new DRACOLoader(manager).setDecoderPath('libs/draco/');
  const ktx2 = new KTX2Loader(manager).setTranscoderPath('libs/basis/').detectSupport(renderer);
  const gltf = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  let rhino = null;

  return async function carregar(url, name, buffer) {
    const ext = extOf(name || url);
    const base = url.substring(0, url.lastIndexOf('/') + 1);
    const r = (object, extra = {}) => ({ object, animations: [], ...extra });

    switch (ext) {
      case 'glb':
      case 'gltf': {
        const g = await gltf.loadAsync(url);
        return r(g.scene || g.scenes[0], { animations: g.animations });
      }
      case 'stl': {
        const geo = await new STLLoader(manager).loadAsync(url);
        geo.computeVertexNormals();
        const mat = geo.hasColors ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.6 }) : defaultMaterial();
        return r(new THREE.Mesh(geo, mat));
      }
      case 'obj': {
        const loader = new OBJLoader(manager);
        const mtlUrl = url.replace(/\.obj(?=$|[?#])/i, '.mtl');
        try {
          const res = await fetch(mtlUrl);
          if (res.ok) {
            const mtl = new MTLLoader(manager).parse(await res.text(), base);
            mtl.preload();
            loader.setMaterials(mtl);
          }
        } catch (_) { /* sem .mtl */ }
        const obj = await loader.loadAsync(url);
        obj.traverse((o) => { if (o.isMesh && !o.material?.map && o.material?.name === '') o.material = defaultMaterial(); });
        return r(obj);
      }
      case 'fbx': {
        const obj = await new FBXLoader(manager).loadAsync(url);
        return r(obj, { animations: obj.animations || [] });
      }
      case 'ply': {
        const geo = new PLYLoader(manager).parse(buffer || await fetchBuffer(url));
        if (geo.index || geo.attributes.normal) {
          if (!geo.attributes.normal) geo.computeVertexNormals();
          const mat = geo.attributes.color ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }) : defaultMaterial();
          return r(new THREE.Mesh(geo, mat));
        }
        return r(pontos(geo));
      }
      case '3mf': {
        const obj = await new ThreeMFLoader(manager).loadAsync(url);
        obj.rotation.x = ZUP;
        return r(obj);
      }
      case 'dae': {
        const c = await new ColladaLoader(manager).loadAsync(url);
        return r(c.scene, { animations: c.scene.animations || [] });
      }
      case 'kmz': {
        const c = await new KMZLoader(manager).loadAsync(url);
        return r(c.scene);
      }
      case 'usdz': {
        return r(await new USDZLoader(manager).loadAsync(url));
      }
      case 'usd':
      case 'usda':
      case 'usdc': {
        return r(await new USDLoader(manager).loadAsync(url));
      }
      case '3ds': {
        const obj = await new TDSLoader(manager).setResourcePath(base).loadAsync(url);
        obj.rotation.x = ZUP;
        return r(obj);
      }
      case 'wrl':
      case 'vrml': {
        return r(await new VRMLLoader(manager).loadAsync(url));
      }
      case '3dm': {
        if (!rhino) rhino = new Rhino3dmLoader(manager).setLibraryPath('libs/rhino3dm/');
        const obj = await rhino.loadAsync(url);
        obj.rotation.x = ZUP;
        return r(obj);
      }
      case 'amf': {
        const obj = await new AMFLoader(manager).loadAsync(url);
        obj.rotation.x = ZUP;
        return r(obj);
      }
      case 'lwo': {
        const res = await new LWOLoader(manager).loadAsync(url);
        const g = new THREE.Group();
        res.meshes.forEach((m) => g.add(m));
        return r(g);
      }
      case 'vox': {
        const res = await new VOXLoader(manager).loadAsync(url);
        let obj = res.scene;
        if (!obj) {
          obj = new THREE.Group();
          (res.chunks || []).forEach((c) => obj.add(buildVoxMesh(c)));
        }
        return r(obj);
      }
      case 'pcd': {
        const p = await new PCDLoader(manager).loadAsync(url);
        p.rotation.x = Math.PI; // nuvens de scanner costumam vir de cabeça para baixo
        return r(pontos(p.geometry, p.material));
      }
      case 'xyz': {
        const geo = await new XYZLoader(manager).loadAsync(url);
        return r(pontos(geo));
      }
      case 'gcode':
      case 'gco': {
        const obj = await new GCodeLoader(manager).loadAsync(url);
        return r(obj, { linhas: true });
      }
      case 'step':
      case 'stp':
      case 'iges':
      case 'igs':
      case 'brep':
      case 'brp':
        return r(await lerCAD(ext, buffer || await fetchBuffer(url)));
      case 'ifc':
        return r(await lerIFC(buffer || await fetchBuffer(url)));
      default:
        throw new Error('Formato não suportado: .' + (ext || '?'));
    }
  };
}

function pontos(geo, material) {
  const temCor = !!geo.attributes.color;
  const mat = material || new THREE.PointsMaterial({ size: 0.01, vertexColors: temCor, color: temCor ? 0xffffff : 0xb9c2cc });
  if (temCor) { mat.vertexColors = true; mat.color?.set(0xffffff); }
  const p = new THREE.Points(geo, mat);
  p.userData.nuvem = true;
  return p;
}

// ---------- STEP / IGES / BREP (OpenCascade em WebAssembly) ----------
let occtPromise = null;
async function lerCAD(ext, buffer) {
  if (!occtPromise) {
    occtPromise = loadScript('libs/occt/occt-import-js.js')
      .then(() => window.occtimportjs({ locateFile: (f) => 'libs/occt/' + f }));
  }
  const occt = await occtPromise;
  const data = new Uint8Array(buffer);
  const params = { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.5 };
  const res = /^(step|stp)$/.test(ext) ? occt.ReadStepFile(data, params)
    : /^(iges|igs)$/.test(ext) ? occt.ReadIgesFile(data, params)
      : occt.ReadBrepFile(data, params);
  if (!res || !res.success || !res.meshes.length) throw new Error('Não consegui ler esta peça de CAD.');

  const group = new THREE.Group();
  const corMat = new Map();
  const matDe = (c) => {
    if (c && c[0] + c[1] + c[2] < 0.06) c = null; // preto "padrão" de CAD vira cinza
    const key = c ? c.map((v) => v.toFixed(3)).join(',') : 'padrao';
    if (!corMat.has(key)) {
      corMat.set(key, c
        ? new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0], c[1], c[2]), metalness: 0.2, roughness: 0.5, side: THREE.DoubleSide })
        : defaultMaterial());
    }
    return corMat.get(key);
  };
  for (const m of res.meshes) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(m.attributes.position.array, 3));
    if (m.attributes.normal) geo.setAttribute('normal', new THREE.Float32BufferAttribute(m.attributes.normal.array, 3));
    geo.setIndex(m.index.array);
    if (!m.attributes.normal) geo.computeVertexNormals();
    const faces = m.brep_faces || [];
    if (faces.some((f) => f.color)) {
      // cada face pode ter cor própria
      const mats = [];
      faces.forEach((f) => {
        const idx = mats.length;
        mats.push(matDe(f.color || m.color));
        geo.addGroup(f.first * 3, (f.last - f.first + 1) * 3, idx);
      });
      group.add(new THREE.Mesh(geo, mats));
    } else {
      group.add(new THREE.Mesh(geo, matDe(m.color)));
    }
  }
  group.rotation.x = ZUP;
  return group;
}

// ---------- IFC (projetos de arquitetura / BIM) ----------
async function lerIFC(buffer) {
  const WebIFC = await import('web-ifc');
  const api = new WebIFC.IfcAPI();
  api.SetWasmPath(new URL('libs/ifc/', location.href).href, true);
  await api.Init();
  const id = api.OpenModel(new Uint8Array(buffer), { COORDINATE_TO_ORIGIN: true });
  const group = new THREE.Group();
  const mats = new Map();
  const matrix = new THREE.Matrix4();
  try {
    api.StreamAllMeshes(id, (mesh) => {
      const pgs = mesh.geometries;
      for (let i = 0; i < pgs.size(); i++) {
        const pg = pgs.get(i);
        const g = api.GetGeometry(id, pg.geometryExpressID);
        const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
        const ix = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
        const n = v.length / 6;
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) {
          pos[k * 3] = v[k * 6]; pos[k * 3 + 1] = v[k * 6 + 1]; pos[k * 3 + 2] = v[k * 6 + 2];
          nor[k * 3] = v[k * 6 + 3]; nor[k * 3 + 1] = v[k * 6 + 4]; nor[k * 3 + 2] = v[k * 6 + 5];
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1));
        matrix.fromArray(pg.flatTransformation);
        geo.applyMatrix4(matrix);
        const c = pg.color;
        const key = [c.x, c.y, c.z, c.w].map((x) => x.toFixed(2)).join(',');
        if (!mats.has(key)) {
          mats.set(key, new THREE.MeshStandardMaterial({
            color: new THREE.Color(c.x, c.y, c.z), roughness: 0.75, metalness: 0,
            transparent: c.w < 1, opacity: c.w, side: THREE.DoubleSide, depthWrite: c.w >= 1,
          }));
        }
        group.add(new THREE.Mesh(geo, mats.get(key)));
        g.delete?.();
      }
    });
  } finally {
    api.CloseModel(id);
  }
  if (!group.children.length) throw new Error('Este IFC não tem geometria para mostrar.');
  return group;
}
