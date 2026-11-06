param(
    [Parameter(Mandatory=$true)][string]$TvIp,
    [string]$Profile='TopPlayer',
    [string]$SdkRoot=(Join-Path $env:USERPROFILE 'tizen-studio')
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path $PSScriptRoot -Parent
$tizenCli=Join-Path $SdkRoot 'tools\ide\bin\tizen.bat'
$sdbCli=Join-Path $SdkRoot 'tools\sdb.exe'
if (!(Test-Path -LiteralPath $tizenCli) -or !(Test-Path -LiteralPath $sdbCli)) { throw 'SDK Tizen não encontrado. Informe -SdkRoot.' }
$parsedIp=$null
if (![System.Net.IPAddress]::TryParse($TvIp,[ref]$parsedIp)) { throw 'Informe o endereço IP da TV.' }
$serial="${TvIp}:26101"
& $sdbCli connect $serial
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível conectar à TV.' }
$devices=& $sdbCli devices
if (($devices -join "`n") -notmatch ([regex]::Escape($serial)+'\s+device\s')) { throw 'A TV não está disponível como dispositivo de desenvolvimento.' }
& "$PSScriptRoot\build-tizen.ps1"
& $tizenCli package -t wgt -s $Profile -- (Join-Path $projectRoot 'dist')
if ($LASTEXITCODE -ne 0) { throw 'Falha na assinatura. Confira o perfil Samsung e os certificados.' }
$packages=@(Get-ChildItem -LiteralPath (Join-Path $projectRoot 'dist') -Filter '*.wgt' -File)
if ($packages.Count -ne 1) { throw 'Não foi possível identificar um único pacote WGT gerado.' }
$installPackage=Join-Path $projectRoot 'dist\TopPlayer.wgt'
if ($packages[0].FullName -ne $installPackage) { Copy-Item -LiteralPath $packages[0].FullName -Destination $installPackage -Force }
& $tizenCli install -n 'TopPlayer.wgt' -s $serial -- (Join-Path $projectRoot 'dist')
if ($LASTEXITCODE -ne 0) { throw 'A TV recusou a instalação. Confira o certificado e a permissão no Device Manager.' }
& $tizenCli run -p 'TopPlayer1.TopPlayer' -s $serial
if ($LASTEXITCODE -ne 0) { throw 'Aplicativo instalado, mas não foi possível abri-lo automaticamente.' }
Write-Host 'TOP PLAYER instalado e comando de abertura enviado à TV.'

