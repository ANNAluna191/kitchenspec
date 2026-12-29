# Builds a single-file installer: "KitchenSpec Setup.exe"
$ErrorActionPreference = "Stop"

$Root = $PSScriptRoot
$Stage = Join-Path $env:TEMP "ks_setup_build"
$OutDir = Join-Path $Stage "Out"

if (Test-Path -LiteralPath $Stage) { Remove-Item -LiteralPath $Stage -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $Stage "app") -Force | Out-Null
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

Copy-Item -Path (Join-Path $Root "app\*") -Destination (Join-Path $Stage "app") -Recurse -Force
Compress-Archive -Path (Join-Path $Stage "app\*") -DestinationPath (Join-Path $Stage "app.zip") -Force
Copy-Item -LiteralPath (Join-Path $Root "install.ps1") -Destination $Stage -Force
Copy-Item -LiteralPath (Join-Path $Root "install-gui.ps1") -Destination $Stage -Force

$cmd = "@echo off`r`npowershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"%~dp0install-gui.ps1`"`r`n"
[System.IO.File]::WriteAllText((Join-Path $Stage "install.cmd"), $cmd, [System.Text.Encoding]::ASCII)

$files = @("app.zip", "install.cmd", "install.ps1", "install-gui.ps1")
$fileStrings = @()
$sourceLines = @()
for ($i = 0; $i -lt $files.Count; $i++) {
    $fileStrings += "FILE$i=$($files[$i])"
    $sourceLines += "%FILE$i%="
}

$sed = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=1
HideExtractAnimation=0
UseLongFileName=1
InsideINF=no
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$OutDir\KitchenSpecSetup.exe
FriendlyName=KitchenSpec
AppLaunched=install.cmd
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
SourceFiles=SourceFiles
[Strings]
$($fileStrings -join "`r`n")
[SourceFiles]
SourceFiles0=$Stage\
[SourceFiles0]
$($sourceLines -join "`r`n")
"@
[System.IO.File]::WriteAllText((Join-Path $Stage "ks_setup.sed"), $sed, [System.Text.Encoding]::ASCII)

$iex = Join-Path $env:SystemRoot "System32\iexpress.exe"
$proc = Start-Process -FilePath $iex -ArgumentList @("/N", "/Q", (Join-Path $Stage "ks_setup.sed")) -Wait -PassThru
Write-Host "iexpress exit: $($proc.ExitCode)"

$outExe = Join-Path $OutDir "KitchenSpecSetup.exe"
if (-not (Test-Path -LiteralPath $outExe)) { throw "IExpress did not produce the EXE." }

$target = Join-Path $Root "KitchenSpec Setup.exe"
Copy-Item -LiteralPath $outExe -Destination $target -Force
Write-Host ("Built: {0} ({1:N0} bytes)" -f $target, (Get-Item -LiteralPath $target).Length)
