// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'fs';
const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out + '/libs', { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'chrome110', outdir: out, entryNames: 'viewer', chunkNames: 'partes/[name]-[hash]', splitting: true, legalComments: 'linked', banner: { js: '/*! Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados. Uso, cópia ou distribuição sem autorização é proibido. */' } });
cpSync('src/viewer.html', out + '/viewer.html');
cpSync('node_modules/three/examples/jsm/libs/draco/gltf', out + '/libs/draco', { recursive: true });
cpSync('node_modules/three/examples/jsm/libs/basis', out + '/libs/basis', { recursive: true });
cpSync('node_modules/three/LICENSE', out + '/LICENSE-three.txt');
mkdirSync(out + '/libs/rhino3dm', { recursive: true });
for (const f of ['rhino3dm.js', 'rhino3dm.wasm']) cpSync('node_modules/rhino3dm/' + f, out + '/libs/rhino3dm/' + f);
mkdirSync(out + '/libs/occt', { recursive: true });
for (const f of ['occt-import-js.js', 'occt-import-js.wasm', 'license.occt-import-js.txt', 'license.occt.txt']) cpSync('node_modules/occt-import-js/dist/' + f, out + '/libs/occt/' + f);
mkdirSync(out + '/libs/ifc', { recursive: true });
cpSync('node_modules/web-ifc/web-ifc.wasm', out + '/libs/ifc/web-ifc.wasm');
cpSync('node_modules/web-ifc/LICENSE.md', out + '/libs/ifc/LICENSE.md');
console.log('ok');
