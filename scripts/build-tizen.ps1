$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Falha no build' }
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$config = [System.IO.File]::ReadAllText((Resolve-Path config.xml)) -replace '(<widget[^>]*\sversion=")[^"]+"', "`${1}$version`""
[System.IO.File]::WriteAllText((Join-Path (Resolve-Path dist) 'config.xml'), $config, (New-Object System.Text.UTF8Encoding $false))
Copy-Item -LiteralPath public/icon.png -Destination dist/icon.png
Write-Host 'Build Tizen pronto em dist. Execute package-tizen.ps1 com seu perfil Samsung.'

Copy-Item -LiteralPath THIRD_PARTY_NOTICES.md -Destination dist/THIRD_PARTY_NOTICES.md
Copy-Item -LiteralPath licenses -Destination dist/licenses -Recurse -Force
