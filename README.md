# Visualizador 3D

> **Software proprietário.** Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados. É proibido copiar, modificar, distribuir ou vender sem autorização por escrito. Veja [LICENSE](LICENSE).

Prévia 3D no **painel de visualização do Explorador de Arquivos do Windows**. Clique **uma vez** num arquivo 3D e o modelo aparece do lado direito, girando. Dá para rodar, aproximar e mover com o mouse, sem abrir nenhum programa.

**Formatos:** GLB, GLTF, STL, OBJ (+MTL), FBX, PLY, 3MF, DAE. Também abre GLB comprimido com Draco, Meshopt e texturas KTX2.

## Como instalar

1. Em **Releases**, baixe o `Visualizador3D.zip`.
2. Extraia o ZIP inteiro e dê dois cliques em **`instalar.cmd`**. Não precisa de administrador.
3. No Explorador, ligue o painel em **Visualizar › Mostrar › Painel de visualização** (ou **Alt+P**).
4. Clique uma vez num arquivo 3D.

Para remover, use o `desinstalar.cmd` que fica em `%LOCALAPPDATA%\Programs\Visualizador3D`.

## Controles

| Ação | Como |
|---|---|
| Girar | arrastar com o botão esquerdo |
| Zoom | roda do mouse |
| Mover | arrastar com o botão direito |
| Voltar ao início | dois cliques no modelo |

A barra de botões embaixo tem: girar sozinho, centralizar, ver malha (wireframe), grade do chão, tocar/pausar animação e fundo claro/escuro.

## Como funciona

- `viewer/`: o visualizador em [three.js](https://threejs.org), empacotado com esbuild. Funciona offline, sem internet.
- `src/Visualizador3D/`: o previsualizador COM (C#, .NET Framework 4.8). Ele recebe o arquivo do Explorador e mostra o visualizador dentro de um WebView2.
- `instalador/`: registra o previsualizador só para o usuário atual (HKCU).
- O GitHub Actions compila tudo no Windows e publica o ZIP em **Releases** a cada atualização.

Requer Windows 10 ou 11 (64 bits) e o Microsoft Edge WebView2 Runtime, que já vem no Windows 11.

## Licença

Este projeto é **proprietário (todos os direitos reservados)**. Veja [LICENSE](LICENSE). Os componentes de terceiros (three.js, WebView2, Draco, Basis) continuam com as licenças deles, listadas em [AVISOS-DE-TERCEIROS.txt](AVISOS-DE-TERCEIROS.txt).
