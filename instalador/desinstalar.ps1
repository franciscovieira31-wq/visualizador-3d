# Visualizador 3D — Copyright (c) 2026 Antonio Vieira. Todos os direitos reservados. Veja LICENSE.
# Visualizador 3D - remoção
$clsid = '{96af3bea-6c7d-4126-8ea1-a347e5b20d2f}'
$exts  = '.glb', '.gltf', '.stl', '.obj', '.fbx', '.ply', '.3mf', '.dae', '.kmz', '.usdz', '.usd', '.usda', '.usdc', '.3ds', '.wrl', '.vrml', '.3dm', '.amf', '.lwo', '.vox', '.pcd', '.xyz', '.gcode', '.gco', '.step', '.stp', '.iges', '.igs', '.brep', '.brp', '.ifc', '.splat', '.ksplat', '.spz'
$shellexPreview = '{8895b1c6-b41f-4c1c-a562-0d564250836f}'

Get-Process prevhost, Visualizador3D.Host -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

$destino = Join-Path $env:LOCALAPPDATA 'Programs\Visualizador3D'
$backup  = 'HKCU:\Software\Visualizador3D\Backup'
$chaves = @()
$lista = Join-Path $destino 'chaves.txt'
if (Test-Path $lista) { $chaves += Get-Content $lista }
foreach ($e in $exts) { $chaves += "HKCU:\Software\Classes\$e\shellex\$shellexPreview", "HKCU:\Software\Classes\SystemFileAssociations\$e\shellex\$shellexPreview" }
foreach ($k in ($chaves | Select-Object -Unique)) {
    if ((Get-ItemProperty $k -ErrorAction SilentlyContinue).'(default)' -ne $clsid) { continue }
    $antes = (Get-ItemProperty $backup -ErrorAction SilentlyContinue).$k
    if ($antes) { Set-ItemProperty $k -Name '(default)' -Value $antes }   # devolve a prévia que existia antes
    else { Remove-Item $k -Force -ErrorAction SilentlyContinue }
}
Remove-Item 'HKCU:\Software\Visualizador3D' -Recurse -Force -ErrorAction SilentlyContinue
Remove-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\PreviewHandlers' -Name $clsid -ErrorAction SilentlyContinue
Remove-Item "HKCU:\Software\Classes\CLSID\$clsid" -Recurse -Force -ErrorAction SilentlyContinue

Set-Location $env:TEMP
Remove-Item $destino -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path $env:USERPROFILE 'AppData\LocalLow\Visualizador3D') -Recurse -Force -ErrorAction SilentlyContinue

Write-Host 'Visualizador 3D removido.' -ForegroundColor Green
