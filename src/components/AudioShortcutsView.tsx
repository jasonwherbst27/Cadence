import { useEffect, useState } from 'react';
import { Mic, RefreshCw, RotateCcw, Volume2 } from 'lucide-react';
import {
  DEFAULT_PREFERENCES,
  NOISE_GATE_THRESHOLDS_DB,
  type NoiseGateLevel,
  type ShortcutBinding,
  type UserPreferences,
} from '../types.ts';
import { playEarcon } from '../lib/audioEngine.ts';
import { buildShortcutFromEvent } from '../lib/shortcuts.ts';

interface AudioShortcutsViewProps {
  preferences: UserPreferences;
  audioDevices: MediaDeviceInfo[];
  isMonitoringMic: boolean;
  liveDb: number;
  liveNormalized: number;
  liveGateOpen: boolean;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRefreshDevices: () => void;
  onToggleMonitor: () => void;
  onCaptureKeybindStateChange: (capturing: boolean) => void;
}

const GATE_CHOICES: Array<{ value: NoiseGateLevel; label: string; desc: string }> = [
  { value: 'low', label: 'Low (-52 dB)', desc: 'Quiet home office' },
  { value: 'medium', label: 'Medium (-42 dB)', desc: 'Desk fans & light keyboard' },
  { value: 'high', label: 'High (-32 dB)', desc: 'Loud mechanical keys & chatter' },
];

export function AudioShortcutsView({
  preferences,
  audioDevices,
  isMonitoringMic,
  liveDb,
  liveNormalized,
  liveGateOpen,
  onUpdatePreferences,
  onRefreshDevices,
  onToggleMonitor,
  onCaptureKeybindStateChange,
}: AudioShortcutsViewProps) {
  const [capturingTarget, setCapturingTarget] = useState<'ptt' | 'toggle' | null>(null);

  useEffect(() => {
    onCaptureKeybindStateChange(capturingTarget !== null);
    if (!capturingTarget) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingTarget(null);
        return;
      }
      const nextBinding: ShortcutBinding = buildShortcutFromEvent(e);
      if (capturingTarget === 'ptt') {
        onUpdatePreferences({ pttShortcut: nextBinding });
      } else {
        onUpdatePreferences({ toggleShortcut: nextBinding });
      }
      setCapturingTarget(null);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [capturingTarget, onCaptureKeybindStateChange, onUpdatePreferences]);

  const thresholdDb = NOISE_GATE_THRESHOLDS_DB[preferences.noiseGateLevel];
  const thresholdPercent = Math.max(5, Math.min(95, ((thresholdDb + 64) / 56) * 100));
  const meterPercent = Math.max(0, Math.min(100, liveNormalized * 100));

  return (
    <div className="max-w-[960px] mx-auto px-6 py-8 lg:px-10 lg:py-10 space-y-10">
      {/* Microphone & Ambient Noise Gate Calibration */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F3F4F6]">
              Microphone & Ambient Noise Suppression
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Calibrate your noise gate so background fans and keystrokes stay below the trigger
              threshold while normal speech passes cleanly.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleMonitor}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              isMonitoringMic
                ? 'bg-[#F59E0B] text-[#0A0B0E]'
                : 'bg-[#181B23] text-[#F3F4F6] border border-[#2A3040] hover:bg-[#232734]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            {isMonitoringMic ? 'Stop Live Meter' : 'Test Mic & Calibrate'}
          </button>
        </div>

        {/* Device Picker */}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-[260px] space-y-1.5">
            <span className="text-xs text-[#9CA3AF] block">Input Microphone</span>
            <select
              value={preferences.deviceId}
              onChange={(e) => onUpdatePreferences({ deviceId: e.target.value })}
              className="w-full h-10 px-3 rounded-lg bg-[#12141A] border border-[#232734] text-sm text-[#F3F4F6] focus:border-[#F59E0B] focus:outline-none"
            >
              <option value="default">System Default Microphone</option>
              {audioDevices.map((dev, idx) => (
                <option key={dev.deviceId || idx} value={dev.deviceId}>
                  {dev.label || `Microphone ${idx + 1}`}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={onRefreshDevices}
            className="h-10 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#D1D5DB] bg-[#12141A] border border-[#232734] hover:border-[#32384B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {/* Live Acoustic Calibration Bar */}
        <div className="rounded-xl bg-[#12141A] border border-[#232734] p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9CA3AF]">
              {isMonitoringMic
                ? liveGateOpen
                  ? 'Voice passing ambient gate'
                  : 'Background sound gated'
                : 'Click Test Mic to observe live room noise floor'}
            </span>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className={liveGateOpen && isMonitoringMic ? 'text-[#F59E0B]' : 'text-[#9CA3AF]'}>
                {isMonitoringMic ? `${liveDb} dBFS` : '-- dBFS'}
              </span>
              <span className="text-[#6B7280]">Gate {thresholdDb} dB</span>
            </div>
          </div>

          <div className="relative h-3 rounded-full bg-[#181B23] overflow-hidden border border-[#232734]">
            <div
              style={{ width: `${isMonitoringMic ? meterPercent : 0}%` }}
              className={`h-full transition-[width] duration-75 ${
                liveGateOpen ? 'bg-[#F59E0B]' : 'bg-[#4B5563]'
              }`}
            />
            <div
              style={{ left: `${thresholdPercent}%` }}
              title={`Noise gate threshold (${thresholdDb} dB)`}
              className="absolute top-0 bottom-0 w-[2px] bg-[#F3F4F6]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
            {GATE_CHOICES.map((choice) => (
              <button
                key={choice.value}
                type="button"
                onClick={() => onUpdatePreferences({ noiseGateLevel: choice.value })}
                className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                  preferences.noiseGateLevel === choice.value
                    ? 'bg-[#181B23] border-[#F59E0B]/60 text-[#F3F4F6]'
                    : 'bg-[#0E1015] border-[#232734] text-[#9CA3AF] hover:border-[#32384B]'
                }`}
              >
                <div className="text-xs font-medium font-mono tabular-nums">{choice.label}</div>
                <div className="text-xs text-[#6B7280] mt-0.5">{choice.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* DSP & Earcon Toggles */}
        <div className="divide-y divide-[#1D212C] border-y border-[#1D212C]">
          <div className="py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-sm text-[#F3F4F6] block">Dictation Speed Pipeline</span>
              <span className="text-xs text-[#9CA3AF]">
                Fast runs a single multimodal pass over compressed Opus audio; Precision runs two
                passes with raw-vs-cleaned diff.
              </span>
            </div>
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-[#12141A] border border-[#232734] shrink-0"
              role="group"
              aria-label="Dictation speed profile"
            >
              <button
                type="button"
                onClick={() => onUpdatePreferences({ speedProfile: 'fast' })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  preferences.speedProfile === 'fast'
                    ? 'bg-[#1F2430] text-[#F3F4F6]'
                    : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
              >
                Fast (1-Pass)
              </button>
              <button
                type="button"
                onClick={() => onUpdatePreferences({ speedProfile: 'precision' })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  preferences.speedProfile === 'precision'
                    ? 'bg-[#1F2430] text-[#F3F4F6]'
                    : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
              >
                Precision (2-Pass)
              </button>
            </div>
          </div>

          <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm text-[#F3F4F6] block">85 Hz High-Pass Rumble Filter</span>
              <span className="text-xs text-[#9CA3AF]">
                Cuts low-frequency PC fan hum, air conditioning rumble, and desk vibrations before
                encoding.
              </span>
            </div>
            <input
              type="checkbox"
              checked={preferences.highPassEnabled}
              onChange={(e) => onUpdatePreferences({ highPassEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
            />
          </label>

          <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm text-[#F3F4F6] block">Auto-Trim Leading & Trailing Silence</span>
              <span className="text-xs text-[#9CA3AF]">
                Strips dead air before upload to shrink audio payloads and speed up insertion.
              </span>
            </div>
            <input
              type="checkbox"
              checked={preferences.silenceTrimEnabled}
              onChange={(e) => onUpdatePreferences({ silenceTrimEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
            />
          </label>

          <div className="py-3.5 flex items-center justify-between gap-4">
            <label className="flex-1 cursor-pointer">
              <span className="text-sm text-[#F3F4F6] block">Subtle Audio Earcons</span>
              <span className="text-xs text-[#9CA3AF]">
                Plays a soft start click and insertion tone so you can dictate eyes-free.
              </span>
            </label>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => playEarcon('delivered')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#D1D5DB] hover:text-white bg-[#181B23] hover:bg-[#232734] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Preview
              </button>
              <input
                type="checkbox"
                checked={preferences.earconsEnabled}
                onChange={(e) => onUpdatePreferences({ earconsEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
              />
            </div>
          </div>

          <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <span className="text-sm text-[#F3F4F6] block">Auto-Copy Cleaned Text to Clipboard</span>
              <span className="text-xs text-[#9CA3AF]">
                Always copies the final text to your system clipboard when the Windows Bridge is
                inactive.
              </span>
            </div>
            <input
              type="checkbox"
              checked={preferences.autoCopyClipboard}
              onChange={(e) => onUpdatePreferences({ autoCopyClipboard: e.target.checked })}
              className="w-4 h-4 accent-[#F59E0B] cursor-pointer"
            />
          </label>
        </div>
      </section>

      {/* In-Browser Keyboard Shortcuts */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F3F4F6]">In-Browser Keyboard Shortcuts</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Click a binding and press any key or combination. Press Esc to cancel recording a key.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdatePreferences({
                pttShortcut: DEFAULT_PREFERENCES.pttShortcut,
                toggleShortcut: DEFAULT_PREFERENCES.toggleShortcut,
              })
            }
            className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset defaults
          </button>
        </div>

        <div className="divide-y divide-[#1D212C] border-y border-[#1D212C]">
          <div className="py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-sm font-medium text-[#F3F4F6] block">Push-to-Talk (Hold)</span>
              <span className="text-xs text-[#9CA3AF]">
                Hold while speaking, release to clean and insert immediately.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCapturingTarget((prev) => (prev === 'ptt' ? null : 'ptt'))}
              className={`min-w-[180px] px-4 py-2 rounded-lg font-mono text-xs text-center border transition-colors whitespace-nowrap cursor-pointer ${
                capturingTarget === 'ptt'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#F59E0B]'
                  : 'bg-[#12141A] border-[#232734] text-[#F3F4F6] hover:border-[#32384B]'
              }`}
            >
              {capturingTarget === 'ptt' ? 'Press keys now...' : preferences.pttShortcut.label}
            </button>
          </div>

          <div className="py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-sm font-medium text-[#F3F4F6] block">Tap-to-Toggle</span>
              <span className="text-xs text-[#9CA3AF]">
                Tap once to start hands-free dictation, tap again to finish and insert.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCapturingTarget((prev) => (prev === 'toggle' ? null : 'toggle'))}
              className={`min-w-[180px] px-4 py-2 rounded-lg font-mono text-xs text-center border transition-colors whitespace-nowrap cursor-pointer ${
                capturingTarget === 'toggle'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#F59E0B]'
                  : 'bg-[#12141A] border-[#232734] text-[#F3F4F6] hover:border-[#32384B]'
              }`}
            >
              {capturingTarget === 'toggle' ? 'Press keys now...' : preferences.toggleShortcut.label}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
