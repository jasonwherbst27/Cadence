import { Check, Mic, Square, X } from 'lucide-react';
import type { DictationStatus, TriggerMode } from '../types.ts';

interface SpeakingIndicatorProps {
  status: DictationStatus;
  bars: number[];
  gateOpen: boolean;
  elapsedSeconds: number;
  activeMode: TriggerMode;
  pttLabel: string;
  toggleLabel: string;
  size?: 'studio' | 'mini';
  onPrimaryAction: () => void;
  onCancel: () => void;
}

const IDLE_BARS = [0.22, 0.3, 0.42, 0.56, 0.68, 0.78, 0.68, 0.56, 0.42, 0.3, 0.22];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SpeakingIndicator({
  status,
  bars,
  gateOpen,
  elapsedSeconds,
  activeMode,
  pttLabel,
  toggleLabel,
  size = 'studio',
  onPrimaryAction,
  onCancel,
}: SpeakingIndicatorProps) {
  const isMini = size === 'mini';
  const displayBars = status === 'recording' ? bars : IDLE_BARS;

  const borderTone =
    status === 'recording'
      ? 'border-[#F59E0B]/60 shadow-[0_0_32px_-12px_rgba(245,158,11,0.35)]'
      : status === 'polishing'
        ? 'border-[#F59E0B]/40'
        : status === 'delivered'
          ? 'border-[#10B981]/50'
          : status === 'error'
            ? 'border-[#EF4444]/50'
            : 'border-[#232734] hover:border-[#32384B]';

  if (isMini) {
    const miniBars = status === 'recording' ? bars.slice(1, 10) : IDLE_BARS.slice(1, 10);
    const miniCapsuleTone =
      status === 'recording'
        ? 'border-[#F59E0B]/70 bg-[#141720]/95 shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
        : status === 'polishing'
          ? 'border-[#F59E0B]/50 bg-[#141720]/95'
          : status === 'delivered'
            ? 'border-[#10B981]/65 bg-[#141720]/95'
            : status === 'error'
              ? 'border-[#EF4444]/65 bg-[#141720]/95'
              : 'border-white/20 bg-[#141720]/90 hover:border-white/35';

    return (
      <button
        type="button"
        onClick={onPrimaryAction}
        onContextMenu={(e) => {
          if (status === 'recording') {
            e.preventDefault();
            onCancel();
          }
        }}
        disabled={status === 'polishing'}
        title={
          status === 'recording'
            ? 'Click to insert · Right-click or Esc to cancel'
            : 'Click or use shortcut to dictate'
        }
        aria-label={
          status === 'recording'
            ? 'Listening — click to stop and insert'
            : status === 'polishing'
              ? 'Polishing speech'
              : status === 'delivered'
                ? 'Text inserted'
                : 'Ready — click or hold shortcut to dictate'
        }
        className={`inline-flex items-center justify-center px-3 py-1.5 rounded-full border backdrop-blur-md transition-all duration-150 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${miniCapsuleTone}`}
      >
        <span className="flex items-center justify-center gap-[2.5px] h-4" aria-hidden="true">
          {miniBars.map((level, idx) => (
            <span
              key={idx}
              style={{
                transform: `scaleY(${
                  status === 'recording'
                    ? level
                    : status === 'polishing'
                      ? 0.72
                      : Math.max(0.18, level * 0.45)
                })`,
                animationDelay: status === 'polishing' ? `${idx * 65}ms` : undefined,
              }}
              className={`w-[2px] h-4 rounded-full origin-center transition-transform duration-75 will-change-transform ${
                status === 'recording'
                  ? gateOpen
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#F59E0B]/40'
                  : status === 'polishing'
                    ? 'bg-[#F59E0B]/85 animate-cadence-sweep'
                    : status === 'delivered'
                      ? 'bg-[#10B981]'
                      : status === 'error'
                        ? 'bg-[#EF4444]'
                        : 'bg-[#E5E7EB]/65'
              }`}
            />
          ))}
        </span>
      </button>
    );
  }

  return (
    <div className="flex flex-col items-center">
      <div
        className={`w-full max-w-[460px] rounded-full bg-[#12141A] border px-4 py-3 flex items-center justify-between gap-4 transition-all duration-150 ${borderTone}`}
      >
        <button
          type="button"
          onClick={onPrimaryAction}
          disabled={status === 'polishing'}
          aria-label={status === 'recording' ? 'Stop and insert speech' : 'Start dictation'}
          className={`flex items-center justify-center w-12 h-12 rounded-full shrink-0 transition-transform duration-150 active:scale-95 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141A] ${
            status === 'recording'
              ? 'bg-[#F59E0B] text-[#0A0B0E]'
              : status === 'delivered'
                ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/40'
                : 'bg-[#181B23] text-[#F3F4F6] border border-[#2A3040] hover:bg-[#222736]'
          }`}
        >
          {status === 'recording' ? (
            <Square className="w-4 h-4 fill-current" />
          ) : status === 'delivered' ? (
            <Check className="w-5 h-5" />
          ) : (
            <Mic className="w-5 h-5" />
          )}
        </button>

        {/* Compact Acoustic Bar Cluster — zero live text while speaking */}
        <div
          className="flex-1 flex items-center justify-center gap-[5px] h-10"
          role="status"
          aria-live="polite"
          aria-label={
            status === 'recording'
              ? 'Listening to voice input'
              : status === 'polishing'
                ? 'Cleaning speech'
                : status === 'delivered'
                  ? 'Text inserted'
                  : 'Dictation ready'
          }
        >
          {displayBars.map((level, idx) => (
            <span
              key={idx}
              style={{
                transform: `scaleY(${status === 'polishing' ? 0.72 : level})`,
                animationDelay: status === 'polishing' ? `${idx * 65}ms` : undefined,
              }}
              className={`w-[4px] h-9 rounded-full origin-center transition-transform duration-75 will-change-transform ${
                status === 'recording'
                  ? gateOpen
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#F59E0B]/30'
                  : status === 'polishing'
                    ? 'bg-[#F59E0B]/85 animate-cadence-sweep'
                    : status === 'delivered'
                      ? 'bg-[#10B981]'
                      : status === 'error'
                        ? 'bg-[#EF4444]/60'
                        : 'bg-[#3A4154]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0 min-w-[92px] justify-end">
          {status === 'recording' ? (
            <>
              <span className="font-mono text-sm font-medium tabular-nums text-[#F59E0B]">
                {formatTimer(elapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={onCancel}
                title="Cancel recording (Esc)"
                aria-label="Cancel recording"
                className="flex items-center justify-center w-8 h-8 rounded-full text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1E222E] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          ) : (
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                status === 'polishing'
                  ? 'text-[#F59E0B]'
                  : status === 'delivered'
                    ? 'text-[#10B981]'
                    : status === 'error'
                      ? 'text-[#EF4444]'
                      : 'text-[#9CA3AF]'
              }`}
            >
              {status === 'polishing'
                ? 'Polishing'
                : status === 'delivered'
                  ? 'Inserted'
                  : status === 'error'
                    ? 'Retry'
                    : 'Ready'}
            </span>
          )}
        </div>
      </div>

      {/* Quiet typographic guidance row — unboxed metadata with middle dot separators */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#9CA3AF]">
        {status === 'recording' ? (
          <>
            <span className="text-[#F3F4F6]">
              {activeMode === 'ptt' ? 'Release key to insert' : 'Tap shortcut or click stop to insert'}
            </span>
            <span aria-hidden="true" className="text-[#4B5563]">
              ·
            </span>
            <span className={gateOpen ? 'text-[#F59E0B]' : 'text-[#6B7280]'}>
              {gateOpen ? 'Voice active' : 'Ambient noise gated'}
            </span>
            <span aria-hidden="true" className="text-[#4B5563]">
              ·
            </span>
            <span>Press Esc to discard</span>
          </>
        ) : status === 'polishing' ? (
          <span>Stripping vocal fillers and formatting text</span>
        ) : (
          <>
            <span>
              Hold <kbd className="font-mono text-[#E5E7EB]">{pttLabel}</kbd> to push-to-talk
            </span>
            <span aria-hidden="true" className="text-[#4B5563]">
              ·
            </span>
            <span>
              Tap <kbd className="font-mono text-[#E5E7EB]">{toggleLabel}</kbd> to toggle
            </span>
          </>
        )}
      </div>
    </div>
  );
}
