$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Falha no build' }
Copy-Item -LiteralPath config.xml -Destination dist/config.xml
Copy-Item -LiteralPath public/icon.png -Destination dist/icon.png
Write-Host 'Build Tizen pronto em dist. Execute package-tizen.ps1 com seu perfil Samsung.'

Copy-Item -LiteralPath THIRD_PARTY_NOTICES.md -Destination dist/THIRD_PARTY_NOTICES.md
Copy-Item -LiteralPath licenses -Destination dist/licenses -Recurse -Force
