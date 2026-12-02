// Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados.
// Software proprietário: proibido copiar, modificar ou distribuir sem autorização. Veja LICENSE.

import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'fs';
const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out + '/libs', { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'chrome100', outfile: out + '/viewer.js', legalComments: 'linked', banner: { js: '/*! Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados. Uso, cópia ou distribuição sem autorização é proibido. */' } });
cpSync('src/viewer.html', out + '/viewer.html');
cpSync('node_modules/three/examples/jsm/libs/draco/gltf', out + '/libs/draco', { recursive: true });
cpSync('node_modules/three/examples/jsm/libs/basis', out + '/libs/basis', { recursive: true });
cpSync('node_modules/three/LICENSE', out + '/LICENSE-three.txt');
console.log('ok');
