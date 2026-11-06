param([Parameter(Mandatory=$true)][string]$Profile,[string]$Tizen='tizen')
$ErrorActionPreference = 'Stop'
& "$PSScriptRoot/build-tizen.ps1"
& $Tizen package -t wgt -s $Profile -- (Join-Path (Split-Path $PSScriptRoot -Parent) 'dist')
if ($LASTEXITCODE -ne 0) { throw 'Falha na assinatura/empacotamento Tizen' }
