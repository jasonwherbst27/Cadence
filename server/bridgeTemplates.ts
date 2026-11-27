export interface BridgeScriptOptions {
  port: number;
  globalPttKey: string;
  globalToggleKey: string;
  restoreClipboard: boolean;
}

const VALID_PTT_KEYS = new Set(['LeftCtrlWin', 'RightAlt', 'F9', 'CtrlAltSpace', 'RightControl']);
const VALID_TOGGLE_KEYS = new Set(['CtrlShiftSpace', 'F10', 'AltShiftD']);

export function sanitizeBridgeOptions(raw: Partial<BridgeScriptOptions>): BridgeScriptOptions {
  const parsedPort = Number(raw.port);
  const port =
    Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535
      ? parsedPort
      : 47821;

  const globalPttKey =
    typeof raw.globalPttKey === 'string' && VALID_PTT_KEYS.has(raw.globalPttKey)
      ? raw.globalPttKey
      : 'LeftCtrlWin';

  const globalToggleKey =
    typeof raw.globalToggleKey === 'string' && VALID_TOGGLE_KEYS.has(raw.globalToggleKey)
      ? raw.globalToggleKey
      : 'CtrlShiftSpace';

  const restoreClipboard = raw.restoreClipboard !== false;

  return { port, globalPttKey, globalToggleKey, restoreClipboard };
}

function pttExpressionCSharp(key: string): string {
  switch (key) {
    case 'RightAlt':
      return '(GetAsyncKeyState(0xA5) & 0x8000) != 0';
    case 'F9':
      return '(GetAsyncKeyState(0x78) & 0x8000) != 0';
    case 'CtrlAltSpace':
      return '((GetAsyncKeyState(0x11) & 0x8000) != 0) && ((GetAsyncKeyState(0x12) & 0x8000) != 0) && ((GetAsyncKeyState(0x20) & 0x8000) != 0)';
    case 'RightControl':
      return '(GetAsyncKeyState(0xA3) & 0x8000) != 0';
    case 'LeftCtrlWin':
    default:
      return '((GetAsyncKeyState(0xA2) & 0x8000) != 0) && (((GetAsyncKeyState(0x5B) & 0x8000) != 0) || ((GetAsyncKeyState(0x5C) & 0x8000) != 0))';
  }
}

function toggleExpressionCSharp(key: string): string {
  switch (key) {
    case 'F10':
      return '(GetAsyncKeyState(0x79) & 0x8000) != 0';
    case 'AltShiftD':
      return '((GetAsyncKeyState(0x12) & 0x8000) != 0) && ((GetAsyncKeyState(0x10) & 0x8000) != 0) && ((GetAsyncKeyState(0x44) & 0x8000) != 0)';
    case 'CtrlShiftSpace':
    default:
      return '((GetAsyncKeyState(0x11) & 0x8000) != 0) && ((GetAsyncKeyState(0x10) & 0x8000) != 0) && ((GetAsyncKeyState(0x20) & 0x8000) != 0)';
  }
}

export function generatePowerShellBridge(optsInput: Partial<BridgeScriptOptions>): string {
  const opts = sanitizeBridgeOptions(optsInput);
  const pttExpr = pttExpressionCSharp(opts.globalPttKey);
  const toggleExpr = toggleExpressionCSharp(opts.globalToggleKey);

  return `# ============================================================================
# Cadence Windows Auto-Paste Bridge
# Native Windows 10/11 PowerShell helper (zero external installs required).
# Listens locally on http://127.0.0.1:${opts.port} for Cadence web dictation:
#   - Captures global Push-to-Talk (${opts.globalPttKey}) and Toggle (${opts.globalToggleKey})
#   - Streams key events to Cadence via Server-Sent Events (/events)
#   - Injects cleaned text into your active Windows app via Ctrl+V (/inject)
# ============================================================================

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms

$Port = ${opts.port}
$DefaultRestoreClipboard = $${opts.restoreClipboard ? 'true' : 'false'}
$PttKeyName = "${opts.globalPttKey}"
$ToggleKeyName = "${opts.globalToggleKey}"

Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class CadenceWin32 {
    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const byte VK_CONTROL = 0x11;
    private const byte VK_LCONTROL = 0xA2;
    private const byte VK_RCONTROL = 0xA3;
    private const byte VK_LWIN = 0x5B;
    private const byte VK_RWIN = 0x5C;
    private const byte VK_V = 0x56;
    private const byte VK_MENU = 0x12;
    private const byte VK_RMENU = 0xA5;
    private const byte VK_SHIFT = 0x10;
    private const byte VK_NONAME = 0xFC;

    public static bool IsPttDown() {
        return ${pttExpr};
    }

    public static bool IsToggleDown() {
        return ${toggleExpr};
    }

    public static void SuppressStartMenu() {
        // Send harmless mask key so releasing Win after Left Ctrl + Win never pops up the Start Menu
        keybd_event(VK_NONAME, 0, 0, UIntPtr.Zero);
        keybd_event(VK_NONAME, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    }

    public static void PasteText(string text, bool restoreClipboard) {
        Exception threadError = null;
        Thread staThread = new Thread(() => {
            try {
                string previousText = null;
                bool hadText = false;

                if (restoreClipboard && Clipboard.ContainsText()) {
                    previousText = Clipboard.GetText();
                    hadText = true;
                }

                Clipboard.SetText(text);
                Thread.Sleep(15);

                // Ensure hotkey modifiers are released before sending Ctrl+V
                keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_RWIN, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_LCONTROL, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_RCONTROL, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_RMENU, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                Thread.Sleep(5);

                keybd_event(VK_CONTROL, 0, 0, UIntPtr.Zero);
                keybd_event(VK_V, 0, 0, UIntPtr.Zero);
                Thread.Sleep(12);
                keybd_event(VK_V, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);

                // Restore previous clipboard asynchronously so /inject returns immediately
                if (restoreClipboard && hadText && previousText != null) {
                    string restoreValue = previousText;
                    Thread restoreThread = new Thread(() => {
                        try {
                            Thread.Sleep(180);
                            Clipboard.SetText(restoreValue);
                        } catch { }
                    });
                    restoreThread.SetApartmentState(ApartmentState.STA);
                    restoreThread.IsBackground = true;
                    restoreThread.Start();
                }
            } catch (Exception ex) {
                threadError = ex;
            }
        });
        staThread.SetApartmentState(ApartmentState.STA);
        staThread.Start();
        staThread.Join();
        if (threadError != null) {
            throw threadError;
        }
    }
}
"@

$EventQueue = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()
$SseClients = [System.Collections.ArrayList]::Synchronized([System.Collections.ArrayList]::new())

# Background hotkey monitor runspace (polls Win32 state every 25ms)
$HotkeyScript = {
    param($Queue)
    $prevPtt = $false
    $prevToggle = $false
    while ($true) {
        $pttNow = [CadenceWin32]::IsPttDown()
        if ($pttNow -and -not $prevPtt) {
            ${opts.globalPttKey === 'LeftCtrlWin' ? '[CadenceWin32]::SuppressStartMenu()' : '# Ready'}
            $Queue.Enqueue('{"type":"ptt-down"}')
        } elseif (-not $pttNow -and $prevPtt) {
            ${opts.globalPttKey === 'LeftCtrlWin' ? '[CadenceWin32]::SuppressStartMenu()' : '# Released'}
            $Queue.Enqueue('{"type":"ptt-up"}')
        }
        $prevPtt = $pttNow

        $toggleNow = [CadenceWin32]::IsToggleDown()
        if ($toggleNow -and -not $prevToggle) {
            $Queue.Enqueue('{"type":"toggle"}')
        }
        $prevToggle = $toggleNow

        Start-Sleep -Milliseconds 10
    }
}

$Runspace = [runspacefactory]::CreateRunspace()
$Runspace.Open()
$PsHotkey = [powershell]::Create()
$PsHotkey.Runspace = $Runspace
[void]$PsHotkey.AddScript($HotkeyScript).AddArgument($EventQueue)
$HotkeyHandle = $PsHotkey.BeginInvoke()

# Background SSE broadcaster
$BroadcastScript = {
    param($Queue, $Clients)
    $lastBeat = Get-Date
    while ($true) {
        $payload = $null
        while ($Queue.TryDequeue([ref]$payload)) {
            $bytes = [System.Text.Encoding]::UTF8.GetBytes("data: $payload\`n\`n")
            for ($i = $Clients.Count - 1; $i -ge 0; $i--) {
                $stream = $Clients[$i]
                try {
                    $stream.Write($bytes, 0, $bytes.Length)
                    $stream.Flush()
                } catch {
                    $Clients.RemoveAt($i)
                }
            }
        }

        if (((Get-Date) - $lastBeat).TotalSeconds -ge 15) {
            $beat = [System.Text.Encoding]::UTF8.GetBytes(": keepalive\`n\`n")
            for ($i = $Clients.Count - 1; $i -ge 0; $i--) {
                $stream = $Clients[$i]
                try {
                    $stream.Write($beat, 0, $beat.Length)
                    $stream.Flush()
                } catch {
                    $Clients.RemoveAt($i)
                }
            }
            $lastBeat = Get-Date
        }
        Start-Sleep -Milliseconds 5
    }
}

$BroadcastRunspace = [runspacefactory]::CreateRunspace()
$BroadcastRunspace.Open()
$PsBroadcast = [powershell]::Create()
$PsBroadcast.Runspace = $BroadcastRunspace
[void]$PsBroadcast.AddScript($BroadcastScript).AddArgument($EventQueue).AddArgument($SseClients)
$BroadcastHandle = $PsBroadcast.BeginInvoke()

$Listener = [System.Net.HttpListener]::new()
$Listener.Prefixes.Add("http://127.0.0.1:$Port/")
$Listener.Start()

Write-Host ""
Write-Host "  Cadence Windows Bridge is running on http://127.0.0.1:$Port" -ForegroundColor Green
Write-Host "  Global Push-to-Talk : $PttKeyName" -ForegroundColor Yellow
Write-Host "  Global Toggle       : $ToggleKeyName" -ForegroundColor Yellow
Write-Host "  Keep this window open (or minimized) while dictating." -ForegroundColor Gray
Write-Host "  Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

function Add-CorsHeaders($Response) {
    $Response.Headers.Add("Access-Control-Allow-Origin", "*")
    $Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    $Response.Headers.Add("Access-Control-Allow-Headers", "Content-Type")
    $Response.Headers.Add("Access-Control-Allow-Private-Network", "true")
    $Response.Headers.Add("Cache-Control", "no-store")
}

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $Request = $Context.Request
        $Response = $Context.Response
        Add-CorsHeaders $Response

        if ($Request.HttpMethod -eq "OPTIONS") {
            $Response.StatusCode = 204
            $Response.Close()
            continue
        }

        $Path = $Request.Url.AbsolutePath

        if ($Path -eq "/status" -and $Request.HttpMethod -eq "GET") {
            $json = @{
                status = "ready"
                version = "1.0"
                port = $Port
                pttKey = $PttKeyName
                toggleKey = $ToggleKeyName
                restoreClipboard = $DefaultRestoreClipboard
            } | ConvertTo-Json -Compress
            $buffer = [System.Text.Encoding]::UTF8.GetBytes($json)
            $Response.ContentType = "application/json"
            $Response.StatusCode = 200
            $Response.OutputStream.Write($buffer, 0, $buffer.Length)
            $Response.Close()
            continue
        }

        if ($Path -eq "/events" -and $Request.HttpMethod -eq "GET") {
            $Response.ContentType = "text/event-stream"
            $Response.StatusCode = 200
            $Response.SendChunked = $true
            $hello = [System.Text.Encoding]::UTF8.GetBytes("data: {\`"type\`":\`"connected\`"}\`n\`n")
            $Response.OutputStream.Write($hello, 0, $hello.Length)
            $Response.OutputStream.Flush()
            [void]$SseClients.Add($Response.OutputStream)
            continue
        }

        if ($Path -eq "/inject" -and $Request.HttpMethod -eq "POST") {
            $reader = [System.IO.StreamReader]::new($Request.InputStream, [System.Text.Encoding]::UTF8)
            $body = $reader.ReadToEnd()
            $reader.Close()

            try {
                $data = $body | ConvertFrom-Json
                $text = [string]$data.text
                $restore = if ($null -ne $data.restoreClipboard) { [bool]$data.restoreClipboard } else { $DefaultRestoreClipboard }

                if (-not [string]::IsNullOrWhiteSpace($text)) {
                    [CadenceWin32]::PasteText($text, $restore)
                    $preview = if ($text.Length -gt 64) { $text.Substring(0, 64) + "..." } else { $text }
                    Write-Host "[Inserted] $preview" -ForegroundColor Cyan
                }

                $ok = [System.Text.Encoding]::UTF8.GetBytes('{"ok":true}')
                $Response.ContentType = "application/json"
                $Response.StatusCode = 200
                $Response.OutputStream.Write($ok, 0, $ok.Length)
                $Response.Close()
            } catch {
                $errMsg = $_.Exception.Message.Replace('"', '\\"')
                $err = [System.Text.Encoding]::UTF8.GetBytes("{\`"ok\`":false,\`"error\`":\`"$errMsg\`"}")
                $Response.ContentType = "application/json"
                $Response.StatusCode = 500
                $Response.OutputStream.Write($err, 0, $err.Length)
                $Response.Close()
            }
            continue
        }

        $Response.StatusCode = 404
        $Response.Close()
    }
} finally {
    $Listener.Stop()
    $PsHotkey.Stop()
    $PsBroadcast.Stop()
    $Runspace.Close()
    $BroadcastRunspace.Close()
}
`;
}

export function generateBatchLauncher(): string {
  return `@echo off
title Cadence Windows Bridge
cd /d "%~dp0"
if not exist "CadenceBridge.ps1" (
  echo Could not find CadenceBridge.ps1 in this folder.
  echo Keep Start-CadenceBridge.bat and CadenceBridge.ps1 in the same folder.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0CadenceBridge.ps1"
if errorlevel 1 pause
`;
}

function sanitizeHttpUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const cleaned = parsed.toString();
    if (/["&|<>%`$;'\r\n]/.test(cleaned)) return '';
    return cleaned;
  } catch {
    return '';
  }
}

export function generateStartupInstaller(options: {
  appUrl?: string;
  launchAppOnStartup?: boolean;
}): string {
  const safeUrl = options.launchAppOnStartup ? sanitizeHttpUrl(options.appUrl) : '';

  const appShortcutBlock = safeUrl
    ? `
echo Creating Cadence desktop app startup shortcut...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $startup = [Environment]::GetFolderPath('Startup'); $edgePaths = @(\\"$env:ProgramFiles (x86)\\Microsoft\\Edge\\Application\\msedge.exe\\", \\"$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe\\"); $chromePaths = @(\\"$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe\\", \\"$env:ProgramFiles (x86)\\Google\\Chrome\\Application\\chrome.exe\\", \\"$env:LOCALAPPDATA\\Google\\Chrome\\Application\\chrome.exe\\"); $browser = ($edgePaths + $chromePaths | Where-Object { Test-Path $_ } | Select-Object -First 1); $lnk = $ws.CreateShortcut((Join-Path $startup 'Cadence App.lnk')); if ($browser) { $lnk.TargetPath = $browser; $lnk.Arguments = '--app=${safeUrl}'; } else { $lnk.TargetPath = '${safeUrl}'; } $lnk.Save()"
`
    : `
if exist "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Cadence App.lnk" (
  del /f /q "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Cadence App.lnk"
)
`;

  return `@echo off
title Enable Cadence on Windows Startup
cd /d "%~dp0"
if not exist "CadenceBridge.ps1" (
  echo Could not find CadenceBridge.ps1 in this folder.
  echo Save Enable-CadenceStartup.bat in the same folder as CadenceBridge.ps1, then run it again.
  pause
  exit /b 1
)

set "STARTUP_DIR=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"
set "BRIDGE_PATH=%~dp0CadenceBridge.ps1"
set "VBS_PATH=%STARTUP_DIR%\\CadenceBridge-Silent.vbs"

echo Installing silent background bridge to Windows Startup...
(
  echo Set objShell = CreateObject("WScript.Shell"^)
  echo objShell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""%BRIDGE_PATH%""", 0, False
) > "%VBS_PATH%"
${appShortcutBlock}
echo Starting Cadence Bridge silently in the background now...
wscript.exe "%VBS_PATH%"

echo.
echo Done! Cadence will now start automatically every time you sign in to Windows.
echo (No administrator permissions required. Run Disable-CadenceStartup.bat anytime to turn this off.)
echo.
pause
`;
}

export function generateStartupRemover(): string {
  return `@echo off
title Disable Cadence on Windows Startup
set "STARTUP_DIR=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"

if exist "%STARTUP_DIR%\\CadenceBridge-Silent.vbs" (
  del /f /q "%STARTUP_DIR%\\CadenceBridge-Silent.vbs"
  echo Removed Cadence Bridge from Windows Startup.
)
if exist "%STARTUP_DIR%\\Cadence App.lnk" (
  del /f /q "%STARTUP_DIR%\\Cadence App.lnk"
  echo Removed Cadence App shortcut from Windows Startup.
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*CadenceBridge.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo.
echo Cadence auto-start has been disabled and any background bridge process stopped.
echo.
pause
`;
}

export function generateOneClickLauncher(
  optsInput: Partial<BridgeScriptOptions> & {
    appUrl?: string;
    enableStartup?: boolean;
  }
): string {
  const opts = sanitizeBridgeOptions(optsInput);
  const safeUrl = sanitizeHttpUrl(optsInput.appUrl);
  const enableStartup = optsInput.enableStartup === true;
  const ps1Source = generatePowerShellBridge(opts);

  return `@echo off
title Cadence One-Click Desktop Launcher
set "CADENCE_SELF=%~f0"
echo Setting up Cadence Windows Bridge and launching desktop window...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$r = Get-Content -LiteralPath $env:CADENCE_SELF -Raw; $s = ($r -split '###CADENCE_SETUP_BEGIN###', 2)[1]; $setup = ($s -split '###CADENCE_PS1_BEGIN###', 2)[0]; Invoke-Expression $setup"
if errorlevel 1 pause
goto :EOF
###CADENCE_SETUP_BEGIN###
$ErrorActionPreference = 'Stop'
$raw = Get-Content -LiteralPath $env:CADENCE_SELF -Raw
$bridgeCode = ($raw -split '###CADENCE_PS1_BEGIN###', 2)[1].TrimStart()

$installDir = Join-Path $env:LOCALAPPDATA 'Cadence'
New-Item -ItemType Directory -Force -Path $installDir | Out-Null

$ps1Path = Join-Path $installDir 'CadenceBridge.ps1'
Set-Content -LiteralPath $ps1Path -Value $bridgeCode -Encoding UTF8

# Stop any older running bridge instance so port ${opts.port} is always clean
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -like '*CadenceBridge.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 150

# Write silent background launcher (no black console window left open)
$vbsPath = Join-Path $installDir 'CadenceBridge-Silent.vbs'
$vbsLines = @(
  'Set objShell = CreateObject("WScript.Shell")',
  ('objShell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""' + $ps1Path + '""", 0, False')
)
Set-Content -LiteralPath $vbsPath -Value ($vbsLines -join [Environment]::NewLine) -Encoding ASCII

# Start the bridge silently right now
Start-Process -FilePath 'wscript.exe' -ArgumentList ('"' + $vbsPath + '"')

$appUrl = '${safeUrl}'
$browserCandidates = @(
  "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe",
  "\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe",
  "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe",
  "\${env:ProgramFiles(x86)}\\Google\\Chrome\\Application\\chrome.exe",
  "$env:LOCALAPPDATA\\Google\\Chrome\\Application\\chrome.exe"
)
$browser = $browserCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

${
  enableStartup
    ? `$startupDir = [Environment]::GetFolderPath('Startup')
Copy-Item -LiteralPath $vbsPath -Destination (Join-Path $startupDir 'CadenceBridge-Silent.vbs') -Force
if ($appUrl) {
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut((Join-Path $startupDir 'Cadence App.lnk'))
  if ($browser) {
    $lnk.TargetPath = $browser
    $lnk.Arguments = '--app=' + $appUrl
  } else {
    $lnk.TargetPath = $appUrl
  }
  $lnk.Save()
}`
    : '# Startup auto-launch not requested'
}

if ($appUrl) {
  if ($browser) {
    Start-Process -FilePath $browser -ArgumentList ('--app=' + $appUrl)
  } else {
    Start-Process -FilePath $appUrl
  }
}
###CADENCE_PS1_BEGIN###
${ps1Source}`;
}


