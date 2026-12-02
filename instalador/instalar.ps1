# Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados. Veja LICENSE.
# Visualizador 3D - instalação por usuário (não precisa de administrador)
$ErrorActionPreference = 'Stop'
$clsid   = '{96af3bea-6c7d-4126-8ea1-a347e5b20d2f}'
$nome    = 'Visualizador 3D'
$exts    = '.glb', '.gltf', '.stl', '.obj', '.fbx', '.ply', '.3mf', '.dae', '.kmz', '.usdz', '.usd', '.usda', '.usdc', '.3ds', '.wrl', '.vrml', '.3dm', '.amf', '.lwo', '.vox', '.pcd', '.xyz', '.gcode', '.gco', '.step', '.stp', '.iges', '.igs', '.brep', '.brp', '.ifc', '.splat', '.ksplat', '.spz'
$pacote  = Split-Path -Parent $PSScriptRoot
$origem  = Join-Path $pacote 'programa'
$destino = Join-Path $env:LOCALAPPDATA 'Programs\Visualizador3D'

if (-not (Test-Path (Join-Path $origem 'Visualizador3D.dll'))) {
    Write-Host "Não achei a pasta 'programa'. Extraia o ZIP inteiro antes de instalar." -ForegroundColor Red
    exit 1
}

# Fecha prévias abertas para liberar os arquivos
Get-Process prevhost, Visualizador3D.Host -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

# Copia o programa
if (Test-Path $destino) { Remove-Item $destino -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $destino | Out-Null
Copy-Item (Join-Path $origem '*') $destino -Recurse -Force
New-Item -ItemType Directory -Force -Path (Join-Path $destino 'instalador') | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'desinstalar.ps1') (Join-Path $destino 'instalador') -Force
Copy-Item (Join-Path $pacote 'desinstalar.cmd') $destino -Force
foreach ($f in 'LICENSE', 'AVISOS-DE-TERCEIROS.txt') { $a = Join-Path $pacote $f; if (Test-Path $a) { Copy-Item $a $destino -Force } }
Get-ChildItem $destino -Recurse -File | Unblock-File

# Registra o previsualizador (HKCU)
$dll = Join-Path $destino 'Visualizador3D.dll'
$asm = [System.Reflection.AssemblyName]::GetAssemblyName($dll).FullName
$cls = "HKCU:\Software\Classes\CLSID\$clsid"
New-Item -Path $cls -Force | Out-Null
Set-ItemProperty $cls -Name '(default)' -Value $nome
Set-ItemProperty $cls -Name 'DisplayName' -Value $nome
Set-ItemProperty $cls -Name 'AppID' -Value '{6d2b5079-2f0b-48dd-ab7f-97cec514d30b}'
Set-ItemProperty $cls -Name 'DisableLowILProcessIsolation' -Value 1 -Type DWord
$inproc = "$cls\InprocServer32"
New-Item -Path $inproc -Force | Out-Null
Set-ItemProperty $inproc -Name '(default)' -Value 'mscoree.dll'
Set-ItemProperty $inproc -Name 'ThreadingModel' -Value 'Apartment'
Set-ItemProperty $inproc -Name 'Class' -Value 'Visualizador3D.PreviewHandler'
Set-ItemProperty $inproc -Name 'Assembly' -Value $asm
Set-ItemProperty $inproc -Name 'RuntimeVersion' -Value 'v4.0.30319'
Set-ItemProperty $inproc -Name 'CodeBase' -Value ([Uri]$dll).AbsoluteUri

$ph = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\PreviewHandlers'
New-Item -Path $ph -Force | Out-Null
Set-ItemProperty $ph -Name $clsid -Value $nome

$shellexPreview = '{8895b1c6-b41f-4c1c-a562-0d564250836f}'
$backup = 'HKCU:\Software\Visualizador3D\Backup'
New-Item -Path $backup -Force | Out-Null

# Descobre os "tipos de arquivo" (ProgIDs) ligados a cada extensão: outros programas
# (ex.: 3D Viewer) registram a prévia neles, e ela tem prioridade sobre a extensão.
function ProgIds($e) {
    $ids = @()
    $uc = (Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\$e\UserChoice" -ErrorAction SilentlyContinue).ProgId
    if ($uc) { $ids += $uc }
    $def = (Get-ItemProperty "Registry::HKEY_CLASSES_ROOT\$e" -ErrorAction SilentlyContinue).'(default)'
    if ($def) { $ids += $def }
    $owp = Get-Item "Registry::HKEY_CLASSES_ROOT\$e\OpenWithProgids" -ErrorAction SilentlyContinue
    if ($owp) { $ids += $owp.GetValueNames() | Where-Object { $_ } }
    $ids | Where-Object { $_ -and $_ -notmatch '[\\/]' } | Select-Object -Unique
}

foreach ($e in $exts) {
    $raizes = @("HKCU:\Software\Classes\$e", "HKCU:\Software\Classes\SystemFileAssociations\$e")
    foreach ($id in (ProgIds $e)) { $raizes += "HKCU:\Software\Classes\$id" }
    foreach ($raiz in $raizes) {
        $k = "$raiz\shellex\$shellexPreview"
        $antes = (Get-ItemProperty $k -ErrorAction SilentlyContinue).'(default)'
        if ($antes -and $antes -ne $clsid) { Set-ItemProperty $backup -Name $k -Value $antes }
        New-Item -Path $k -Force | Out-Null
        Set-ItemProperty $k -Name '(default)' -Value $clsid
        Add-Content -Path (Join-Path $destino 'chaves.txt') -Value $k
    }
}

# Garante que o Windows mostra previsualizadores no painel
$adv = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
Set-ItemProperty $adv -Name 'ShowPreviewHandlers' -Value 1 -Type DWord -ErrorAction SilentlyContinue

# Avisa se faltar o WebView2 Runtime
$wv = @(
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  'HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
) | Where-Object { Test-Path $_ }
if (-not $wv) {
    Write-Host 'Atenção: falta o Microsoft Edge WebView2 Runtime. Baixe em https://go.microsoft.com/fwlink/p/?LinkId=2124703' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Pronto! Visualizador 3D instalado.' -ForegroundColor Green
Write-Host 'Abra uma pasta, ligue o painel de visualização (Alt+P) e clique uma vez num arquivo .glb, .stl, .obj...'
Write-Host 'Se a prévia não aparecer na hora, feche e abra o Explorador de Arquivos de novo.'
