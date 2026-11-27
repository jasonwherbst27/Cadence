import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Download,
  RefreshCw,
  Send,
} from 'lucide-react';
import { BRIDGE_KEY_LABELS, type BridgeConfig, type BridgeConnectionStatus } from '../types.ts';
import type { BridgeStatusInfo } from '../lib/bridgeClient.ts';

interface WindowsBridgeViewProps {
  config: BridgeConfig;
  bridgeStatus: BridgeConnectionStatus;
  bridgeInfo: BridgeStatusInfo | null;
  onConfigChange: (next: BridgeConfig) => void;
  onCheckConnection: () => void;
  onSendTestPaste: () => Promise<boolean>;
}

const GLOBAL_PTT_OPTIONS: Array<{ value: BridgeConfig['globalPttKey']; label: string }> = [
  { value: 'LeftCtrlWin', label: 'Left Ctrl + Win (Recommended)' },
  { value: 'RightAlt', label: 'Right Alt' },
  { value: 'F9', label: 'F9 Key' },
  { value: 'CtrlAltSpace', label: 'Ctrl + Alt + Space' },
  { value: 'RightControl', label: 'Right Ctrl' },
];

const GLOBAL_TOGGLE_OPTIONS: Array<{ value: BridgeConfig['globalToggleKey']; label: string }> = [
  { value: 'CtrlShiftSpace', label: 'Ctrl + Shift + Space' },
  { value: 'F10', label: 'F10 Key' },
  { value: 'AltShiftD', label: 'Alt + Shift + D' },
];

export function WindowsBridgeView({
  config,
  bridgeStatus,
  bridgeInfo,
  onConfigChange,
  onCheckConnection,
  onSendTestPaste,
}: WindowsBridgeViewProps) {
  const [countdown, setCountdown] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<'sent' | 'failed' | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [scriptSource, setScriptSource] = useState<string>('');
  const [copiedSource, setCopiedSource] = useState(false);
  const [launchAppOnStartup, setLaunchAppOnStartup] = useState(true);
  const [oneClickEnableStartup, setOneClickEnableStartup] = useState(false);

  const scriptQuery = new URLSearchParams({
    port: String(config.port),
    ptt: config.globalPttKey,
    toggle: config.globalToggleKey,
    restore: String(config.restoreClipboard),
  }).toString();

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const startupQuery = new URLSearchParams({
    launchApp: String(launchAppOnStartup),
    ...(currentOrigin ? { appUrl: currentOrigin } : {}),
  }).toString();

  const oneClickQuery = new URLSearchParams({
    port: String(config.port),
    ptt: config.globalPttKey,
    toggle: config.globalToggleKey,
    restore: String(config.restoreClipboard),
    startup: String(oneClickEnableStartup),
    ...(currentOrigin ? { appUrl: currentOrigin } : {}),
  }).toString();

  const oneClickUrl = `/api/bridge/one-click?${oneClickQuery}`;
  const ps1DownloadUrl = `/api/bridge/script?${scriptQuery}`;
  const batDownloadUrl = `/api/bridge/launcher`;
  const startupEnableUrl = `/api/bridge/startup-enable?${startupQuery}`;
  const startupDisableUrl = `/api/bridge/startup-disable`;

  useEffect(() => {
    if (!showSource) return;
    let cancelled = false;
    fetch(`/api/bridge/script?${scriptQuery}&preview=1`)
      .then((res) => res.text())
      .then((text) => {
        if (!cancelled) setScriptSource(text);
      })
      .catch(() => {
        if (!cancelled) setScriptSource('# Unable to load script preview.');
      });
    return () => {
      cancelled = true;
    };
  }, [showSource, scriptQuery]);

  const handleDelayedTestPaste = () => {
    if (countdown !== null) return;
    setTestResult(null);
    setCountdown(3);
    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          window.clearInterval(interval);
          void onSendTestPaste().then((ok) => {
            setTestResult(ok ? 'sent' : 'failed');
            setCountdown(null);
          });
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleCopySource = async () => {
    if (!scriptSource) return;
    try {
      await navigator.clipboard.writeText(scriptSource);
      setCopiedSource(true);
      window.setTimeout(() => setCopiedSource(false), 1500);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div className="max-w-[960px] mx-auto px-6 py-8 lg:px-10 lg:py-10 space-y-10">
      {/* Intro */}
      <section className="space-y-2">
        <h2 className="text-xl font-semibold text-[#F3F4F6]">
          Direct Cursor Insertion for Windows Desktop Apps
        </h2>
        <p className="text-sm text-[#9CA3AF] max-w-[68ch] leading-relaxed">
          Browsers cannot capture global Windows shortcuts or paste into Outlook, Slack, Word, or
          VS Code on their own. Run the native Windows PowerShell bridge below—zero installs
          required—so Cadence listens globally and pastes cleaned text directly at your active
          cursor.
        </p>
      </section>

      {/* Real Connection Status Strip */}
      <section className="rounded-xl bg-[#12141A] border border-[#232734] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 text-sm font-medium">
            {bridgeStatus === 'connected' ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#10B981]" aria-hidden="true" />
                <span className="text-[#10B981]">Bridge connected</span>
              </>
            ) : bridgeStatus === 'checking' ? (
              <span className="text-[#F59E0B]">Checking 127.0.0.1:{config.port}...</span>
            ) : (
              <span className="text-[#9CA3AF]">Bridge not detected on 127.0.0.1:{config.port}</span>
            )}
          </div>
          <p className="text-xs text-[#6B7280] font-mono tabular-nums">
            {bridgeStatus === 'connected' && bridgeInfo
              ? `PTT: ${BRIDGE_KEY_LABELS[bridgeInfo.pttKey] ?? bridgeInfo.pttKey} · Toggle: ${
                  BRIDGE_KEY_LABELS[bridgeInfo.toggleKey] ?? bridgeInfo.toggleKey
                } · Clipboard restore ${bridgeInfo.restoreClipboard ? 'on' : 'off'}`
              : 'Waiting for Start-CadenceBridge.bat to run on this Windows machine'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onCheckConnection}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#E5E7EB] bg-[#181B23] hover:bg-[#232734] border border-[#2A3040] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${bridgeStatus === 'checking' ? 'animate-spin' : ''}`} />
            Check Connection
          </button>

          <button
            type="button"
            disabled={bridgeStatus !== 'connected' || countdown !== null}
            onClick={handleDelayedTestPaste}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0A0B0E] bg-[#F59E0B] hover:bg-[#FBBF24] disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {countdown !== null
              ? `Switch to target app (${countdown}s)...`
              : 'Send Test Paste (3s)'}
          </button>
        </div>

        {testResult && (
          <div className="w-full pt-3 border-t border-[#1D212C] text-xs">
            {testResult === 'sent' ? (
              <span className="text-[#10B981]">
                Test sentence sent via Windows Bridge. Check your focused Windows application.
              </span>
            ) : (
              <span className="text-[#EF4444]">
                Could not deliver test paste. Verify the bridge console window is still running.
              </span>
            )}
          </div>
        )}
      </section>

      {/* One-Click Desktop Test & Launch */}
      <section className="rounded-xl bg-[#12141A] border border-[#F59E0B]/35 p-6 space-y-4">
        <div className="space-y-1.5">
          <h3 className="text-base font-semibold text-[#F3F4F6]">
            One-Click Windows Desktop Launcher
          </h3>
          <p className="text-xs text-[#9CA3AF] max-w-[66ch] leading-relaxed">
            Download one self-contained file and double-click it. It installs and starts the
            silent background bridge automatically, then opens Cadence in its own standalone
            Edge/Chrome desktop window so <span className="font-mono text-[#E5E7EB]">
              {BRIDGE_KEY_LABELS[config.globalPttKey] ?? config.globalPttKey}
            </span>{' '}
            and the floating Mini Pill work across every Windows app right away.
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[#D1D5DB] cursor-pointer">
          <input
            type="checkbox"
            checked={oneClickEnableStartup}
            onChange={(e) => setOneClickEnableStartup(e.target.checked)}
            className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
          />
          <span>Also turn on automatically every time Windows starts</span>
        </label>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <a
            href={oneClickUrl}
            download="Launch-Cadence.bat"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0A0B0E] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download Launch-Cadence.bat
          </a>
          <span className="text-xs text-[#6B7280]">
            Single file · No installs · Works on Windows 10 &amp; 11
          </span>
        </div>
      </section>

      {/* Bridge Configuration */}
      <section className="space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-[#F3F4F6]">1. Configure Global Windows Hotkeys</h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Changes update both <span className="font-mono text-[#D1D5DB]">Launch-Cadence.bat</span>{' '}
            and <span className="font-mono text-[#D1D5DB]">CadenceBridge.ps1</span> immediately.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <label className="space-y-1.5 block">
            <span className="text-xs text-[#9CA3AF] block">Global Push-to-Talk (Hold)</span>
            <select
              value={config.globalPttKey}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  globalPttKey: e.target.value as BridgeConfig['globalPttKey'],
                })
              }
              className="w-full h-10 px-3 rounded-lg bg-[#12141A] border border-[#232734] text-sm text-[#F3F4F6] focus:border-[#F59E0B] focus:outline-none"
            >
              {GLOBAL_PTT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-[#9CA3AF] block">Global Toggle (Tap)</span>
            <select
              value={config.globalToggleKey}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  globalToggleKey: e.target.value as BridgeConfig['globalToggleKey'],
                })
              }
              className="w-full h-10 px-3 rounded-lg bg-[#12141A] border border-[#232734] text-sm text-[#F3F4F6] focus:border-[#F59E0B] focus:outline-none"
            >
              {GLOBAL_TOGGLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 block">
            <span className="text-xs text-[#9CA3AF] block">Local Bridge Port</span>
            <input
              type="number"
              min={1024}
              max={65535}
              value={config.port}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isInteger(parsed)) {
                  onConfigChange({ ...config, port: parsed });
                }
              }}
              className="w-full h-10 px-3 rounded-lg bg-[#12141A] border border-[#232734] font-mono text-sm tabular-nums text-[#F3F4F6] focus:border-[#F59E0B] focus:outline-none"
            />
          </label>
        </div>

        <label className="flex items-center justify-between gap-4 py-3 border-y border-[#1D212C] cursor-pointer">
          <div>
            <span className="text-sm text-[#F3F4F6] block">Restore previous clipboard after pasting</span>
            <span className="text-xs text-[#9CA3AF]">
              Snapshots whatever you copied earlier and restores it 180ms after inserting dictated text.
            </span>
          </div>
          <input
            type="checkbox"
            checked={config.restoreClipboard}
            onChange={(e) => onConfigChange({ ...config, restoreClipboard: e.target.checked })}
            className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
          />
        </label>
      </section>

      {/* Download & 3-Step Launch */}
      <section className="space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-[#F3F4F6]">2. Download & Launch on Windows 10/11</h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Save both files in the same folder (for example, your Desktop or Documents), then double-click the launcher.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={ps1DownloadUrl}
            download="CadenceBridge.ps1"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0A0B0E] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download CadenceBridge.ps1
          </a>

          <a
            href={batDownloadUrl}
            download="Start-CadenceBridge.bat"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#F3F4F6] bg-[#181B23] hover:bg-[#232734] border border-[#2A3040] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download Start-CadenceBridge.bat
          </a>

          <button
            type="button"
            onClick={() => setShowSource((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap cursor-pointer"
          >
            {showSource ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {showSource ? 'Hide script source' : 'Inspect script source'}
          </button>
        </div>

        {showSource && (
          <div className="rounded-xl bg-[#0E1015] border border-[#232734] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1D212C]">
              <span className="font-mono text-xs text-[#9CA3AF]">CadenceBridge.ps1</span>
              <button
                type="button"
                onClick={handleCopySource}
                className="inline-flex items-center gap-1.5 text-xs text-[#D1D5DB] hover:text-white cursor-pointer"
              >
                {copiedSource ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    Copied
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-[#D1D5DB] overflow-x-auto max-h-[320px] leading-relaxed">
              {scriptSource || 'Loading script...'}
            </pre>
          </div>
        )}

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-3 border-t border-[#1D212C] text-sm">
          <li className="space-y-1">
            <span className="font-mono text-xs text-[#F59E0B]">01. Save together</span>
            <p className="text-[#E5E7EB] font-medium">Put both files in one folder</p>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Keep <span className="font-mono">CadenceBridge.ps1</span> and{' '}
              <span className="font-mono">Start-CadenceBridge.bat</span> side by side.
            </p>
          </li>
          <li className="space-y-1">
            <span className="font-mono text-xs text-[#F59E0B]">02. Run launcher</span>
            <p className="text-[#E5E7EB] font-medium">Double-click Start-CadenceBridge.bat</p>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              A lightweight terminal window opens and starts listening strictly on{' '}
              <span className="font-mono">127.0.0.1</span> (local machine only).
            </p>
          </li>
          <li className="space-y-1">
            <span className="font-mono text-xs text-[#F59E0B]">03. Dictate anywhere</span>
            <p className="text-[#E5E7EB] font-medium">Use your global hotkey in any app</p>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              Pop out the floating Mini Pill, minimize this tab, and speak directly into Outlook,
              Slack, Teams, or Word.
            </p>
          </li>
        </ol>
      </section>

      {/* Start Automatically with Windows */}
      <section className="space-y-5 pt-4 border-t border-[#1D212C]">
        <div>
          <h3 className="text-sm font-semibold text-[#F3F4F6]">
            3. Turn On Automatically When Windows Starts
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5 max-w-[68ch] leading-relaxed">
            Save <span className="font-mono text-[#D1D5DB]">Enable-CadenceStartup.bat</span> in the
            same folder as <span className="font-mono text-[#D1D5DB]">CadenceBridge.ps1</span> and
            double-click it once. It adds a silent background launcher to your per-user Windows
            Startup folder—no administrator prompt required and no visible terminal window on boot.
          </p>
        </div>

        <label className="flex items-center justify-between gap-4 py-3 border-y border-[#1D212C] cursor-pointer">
          <div>
            <span className="text-sm text-[#F3F4F6] block">
              Also open Cadence in a dedicated browser window on login
            </span>
            <span className="text-xs text-[#9CA3AF]">
              Launches Cadence automatically in Edge or Chrome app mode alongside the silent
              background bridge so global hotkeys work right after signing in.
            </span>
          </div>
          <input
            type="checkbox"
            checked={launchAppOnStartup}
            onChange={(e) => setLaunchAppOnStartup(e.target.checked)}
            className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={startupEnableUrl}
            download="Enable-CadenceStartup.bat"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0A0B0E] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download Enable-CadenceStartup.bat
          </a>

          <a
            href={startupDisableUrl}
            download="Disable-CadenceStartup.bat"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#D1D5DB] bg-[#181B23] hover:bg-[#232734] border border-[#2A3040] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Download Disable-CadenceStartup.bat
          </a>
        </div>
      </section>
    </div>
  );
}
