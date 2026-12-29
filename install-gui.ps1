param([switch]$Silent)

$ErrorActionPreference = "Stop"
$installScript = Join-Path $PSScriptRoot "install.ps1"

# Служебный режим для автоматической проверки установщика.
if ($env:KITCHENSPEC_SILENT -eq "1") { $Silent = $true }

function Show-KsError {
    param([string]$Text)
    if ($Silent) { return }
    Add-Type -AssemblyName System.Windows.Forms | Out-Null
    [System.Windows.Forms.MessageBox]::Show(
        $Text,
        "KitchenSpec — ошибка установки",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Error) | Out-Null
}

try {
    if (-not (Test-Path -LiteralPath $installScript)) {
        throw "Не найден файл установки install.ps1."
    }

    $psArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$installScript`"")
    $p = Start-Process -FilePath "powershell.exe" -ArgumentList $psArgs -WindowStyle Hidden -Wait -PassThru
    if ($p.ExitCode -ne 0) {
        throw "Установщик завершился с кодом $($p.ExitCode). Закройте приложение и попробуйте снова."
    }

    $index = Join-Path $env:LOCALAPPDATA "Programs\KitchenSpec\index.html"
    if (-not (Test-Path -LiteralPath $index)) {
        throw "Файлы приложения не найдены после установки."
    }

    if ($Silent) { exit 0 }

    Add-Type -AssemblyName System.Windows.Forms | Out-Null
    $answer = [System.Windows.Forms.MessageBox]::Show(
        "KitchenSpec установлен на компьютер.`n`nЯрлык «KitchenSpec» создан на рабочем столе и в меню «Пуск».`n`nОткрыть приложение сейчас?",
        "KitchenSpec — установка завершена",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Information)

    if ($answer -eq [System.Windows.Forms.DialogResult]::Yes) {
        $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) "KitchenSpec.lnk"
        if (Test-Path -LiteralPath $lnk) { Start-Process -FilePath $lnk }
        else { Start-Process -FilePath $index }
    }
    exit 0
} catch {
    Show-KsError ("Не удалось установить KitchenSpec.`n`n" + $_.Exception.Message)
    exit 1
}
