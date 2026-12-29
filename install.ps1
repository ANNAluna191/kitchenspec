# KitchenSpec installer
$ErrorActionPreference = "Stop"

$SourceDir  = Join-Path $PSScriptRoot "app"
$ZipPath    = Join-Path $PSScriptRoot "app.zip"
$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\KitchenSpec"

Write-Host ""
Write-Host "=== Установка KitchenSpec ===" -ForegroundColor Cyan
Write-Host ""

$HasAppDir = Test-Path -LiteralPath (Join-Path $SourceDir "index.html")
$HasZip = Test-Path -LiteralPath $ZipPath

if (-not $HasAppDir -and -not $HasZip) {
    Write-Host "ОШИБКА: не найдена папка 'app' (или файл app.zip) рядом с установщиком." -ForegroundColor Red
    Write-Host "Папка установщика: $PSScriptRoot"
    exit 1
}

Write-Host "1/4  Копирование файлов в: $InstallDir"
try {
    if (Test-Path -LiteralPath $InstallDir) {
        Remove-Item -LiteralPath $InstallDir -Recurse -Force
    }
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    if ($HasAppDir) {
        Copy-Item -Path (Join-Path $SourceDir '*') -Destination $InstallDir -Recurse -Force
    } else {
        Expand-Archive -LiteralPath $ZipPath -DestinationPath $InstallDir -Force
    }
} catch {
    Write-Host "ОШИБКА при копировании: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Возможно, приложение сейчас открыто. Закройте его и повторите установку."
    exit 1
}

$IndexInstalled = Join-Path $InstallDir "index.html"
if (-not (Test-Path -LiteralPath $IndexInstalled)) {
    Write-Host "ОШИБКА: после распаковки не найден index.html." -ForegroundColor Red
    exit 1
}

Write-Host "2/4  Создание ярлыков"
$ws = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$icon = Join-Path $env:SystemRoot "System32\shell32.dll"

# Запуск в отдельном окне приложения (без вкладок и адресной строки).
$edgeCandidates = @(
    (Join-Path ${env:ProgramFiles(x86)} "Microsoft\Edge\Application\msedge.exe"),
    (Join-Path $env:ProgramFiles "Microsoft\Edge\Application\msedge.exe"),
    (Join-Path $env:LOCALAPPDATA "Microsoft\Edge\Application\msedge.exe")
)
$edge = $edgeCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1

if ($edge) {
    $fileUrl = ([System.Uri]$IndexInstalled).AbsoluteUri
    $shortcutTarget = $edge
    $shortcutArgs = "--app=`"$fileUrl`""
    Write-Host "     Режим приложения: Microsoft Edge"
} else {
    $shortcutTarget = $IndexInstalled
    $shortcutArgs = ""
    Write-Host "     Режим приложения: браузер по умолчанию"
}

function New-KsShortcut {
    param([string]$Path, [string]$Target, [string]$Arguments, [string]$WorkDir, [string]$Desc)
    $lnk = $ws.CreateShortcut($Path)
    $lnk.TargetPath = $Target
    if ($Arguments) { $lnk.Arguments = $Arguments }
    $lnk.WorkingDirectory = $WorkDir
    $lnk.Description = $Desc
    $lnk.IconLocation = "$icon,167"
    $lnk.Save()
}

New-KsShortcut -Path (Join-Path $desktop "KitchenSpec.lnk") -Target $shortcutTarget -Arguments $shortcutArgs -WorkDir $InstallDir -Desc "KitchenSpec - калькулятор кухни"
New-KsShortcut -Path (Join-Path $programs "KitchenSpec.lnk") -Target $shortcutTarget -Arguments $shortcutArgs -WorkDir $InstallDir -Desc "KitchenSpec - калькулятор кухни"

Write-Host "3/4  Создание программы удаления"
$uninstallPs1 = Join-Path $InstallDir "uninstall.ps1"
$uninstallCode = @'
$ErrorActionPreference = "SilentlyContinue"
$InstallDir = "__INSTALL_DIR__"
$desktop = [Environment]::GetFolderPath("Desktop")
Remove-Item -LiteralPath (Join-Path $desktop "KitchenSpec.lnk") -Force
Remove-Item -LiteralPath (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\KitchenSpec.lnk") -Force
Remove-Item -LiteralPath "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\KitchenSpec" -Recurse -Force
$cmd = 'ping 127.0.0.1 -n 2 >nul & rmdir /s /q "' + $InstallDir + '"'
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $cmd -WindowStyle Hidden
'@
$uninstallCode = $uninstallCode.Replace('__INSTALL_DIR__', $InstallDir)
Set-Content -LiteralPath $uninstallPs1 -Value $uninstallCode -Encoding UTF8

Write-Host "4/4  Регистрация в списке установленных программ"
$reg = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\KitchenSpec"
New-Item -Path $reg -Force | Out-Null
Set-ItemProperty -Path $reg -Name "DisplayName" -Value "KitchenSpec - калькулятор кухни"
Set-ItemProperty -Path $reg -Name "DisplayVersion" -Value "1.0"
Set-ItemProperty -Path $reg -Name "Publisher" -Value "KitchenSpec"
Set-ItemProperty -Path $reg -Name "InstallLocation" -Value $InstallDir
Set-ItemProperty -Path $reg -Name "DisplayIcon" -Value "$icon,167"
Set-ItemProperty -Path $reg -Name "UninstallString" -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$uninstallPs1`""
Set-ItemProperty -Path $reg -Name "NoModify" -Value 1 -Type DWord
Set-ItemProperty -Path $reg -Name "NoRepair" -Value 1 -Type DWord

Write-Host ""
Write-Host "Готово! KitchenSpec установлен на компьютер." -ForegroundColor Green
Write-Host "Ярлык 'KitchenSpec' создан на рабочем столе и в меню Пуск."
Write-Host ""
exit 0
