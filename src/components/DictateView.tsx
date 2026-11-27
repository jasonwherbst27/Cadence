import { useState, type RefObject } from 'react';
import {
  AlertCircle,
  Check,
  ClipboardCopy,
  Eye,
  EyeOff,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  BridgeConnectionStatus,
  CleanupMode,
  DictationEntry,
  DictationStatus,
  NoiseGateLevel,
  TriggerMode,
} from '../types.ts';
import { SpeakingIndicator } from './SpeakingIndicator.tsx';

interface DictateViewProps {
  status: DictationStatus;
  bars: number[];
  gateOpen: boolean;
  elapsedSeconds: number;
  activeMode: TriggerMode;
  pttLabel: string;
  toggleLabel: string;
  cleanupMode: CleanupMode;
  noiseGateLevel: NoiseGateLevel;
  bridgeStatus: BridgeConnectionStatus;
  errorMessage: string | null;
  noticeMessage: string | null;
  lastEntry: DictationEntry | null;
  clipboardRing: DictationEntry[];
  scratchpadText: string;
  scratchpadRef: RefObject<HTMLTextAreaElement | null>;
  onPrimaryAction: () => void;
  onCancel: () => void;
  onCleanupModeChange: (mode: CleanupMode) => void;
  onNoiseGateChange: (level: NoiseGateLevel) => void;
  onScratchpadChange: (value: string) => void;
  onCopyText: (text: string, entryId?: string) => void;
  onReinjectEntry: (entry: DictationEntry) => void;
  onClearRing: () => void;
  onOpenBridgeSetup: () => void;
  onDismissError: () => void;
}

const CLEANUP_OPTIONS: Array<{ value: CleanupMode; label: string }> = [
  { value: 'smart', label: 'Smart Flow' },
  { value: 'light', label: 'Light' },
  { value: 'verbatim', label: 'Verbatim' },
];

const GATE_OPTIONS: Array<{ value: NoiseGateLevel; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function deliveryLabel(method: DictationEntry['deliveryMethod']): string {
  if (method === 'windows-bridge') return 'Inserted in active app';
  if (method === 'scratchpad') return 'Inserted in test field';
  return 'Copied to clipboard';
}

export function DictateView({
  status,
  bars,
  gateOpen,
  elapsedSeconds,
  activeMode,
  pttLabel,
  toggleLabel,
  cleanupMode,
  noiseGateLevel,
  bridgeStatus,
  errorMessage,
  noticeMessage,
  lastEntry,
  clipboardRing,
  scratchpadText,
  scratchpadRef,
  onPrimaryAction,
  onCancel,
  onCleanupModeChange,
  onNoiseGateChange,
  onScratchpadChange,
  onCopyText,
  onReinjectEntry,
  onClearRing,
  onOpenBridgeSetup,
  onDismissError,
}: DictateViewProps) {
  const [showRawDiff, setShowRawDiff] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (text: string, id: string) => {
    onCopyText(text, id);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1400);
  };

  return (
    <div className="max-w-[960px] mx-auto px-6 py-8 lg:px-10 lg:py-10 space-y-10">
      {/* Error / Notice Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 px-4 py-3.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#FCA5A5]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="text-xs font-medium text-[#FCA5A5] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {!errorMessage && noticeMessage && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-lg bg-[#181B23] border border-[#232734] text-xs text-[#D1D5DB] text-center"
        >
          {noticeMessage}
        </div>
      )}

      {/* Primary Focal Anchor: Compact Animated Speaking Indicator */}
      <section className="pt-2 pb-2">
        <SpeakingIndicator
          status={status}
          bars={bars}
          gateOpen={gateOpen}
          elapsedSeconds={elapsedSeconds}
          activeMode={activeMode}
          pttLabel={pttLabel}
          toggleLabel={toggleLabel}
          onPrimaryAction={onPrimaryAction}
          onCancel={onCancel}
        />

        {/* Quick Processing Controls Row */}
        <div className="mt-8 pt-6 border-t border-[#1D212C] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2.5">
              <span className="text-xs text-[#9CA3AF] whitespace-nowrap">Cleanup</span>
              <div
                className="inline-flex items-center p-0.5 rounded-lg bg-[#12141A] border border-[#232734]"
                role="group"
                aria-label="Vocal detractor cleanup mode"
              >
                {CLEANUP_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onCleanupModeChange(opt.value)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      cleanupMode === opt.value
                        ? 'bg-[#1F2430] text-[#F3F4F6]'
                        : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-xs text-[#9CA3AF] whitespace-nowrap">Noise gate</span>
              <div
                className="inline-flex items-center p-0.5 rounded-lg bg-[#12141A] border border-[#232734]"
                role="group"
                aria-label="Ambient noise gate level"
              >
                {GATE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onNoiseGateChange(opt.value)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      noiseGateLevel === opt.value
                        ? 'bg-[#1F2430] text-[#F3F4F6]'
                        : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {bridgeStatus === 'connected' ? (
              <span className="text-[#10B981] font-medium whitespace-nowrap">
                Windows Bridge active · Direct cursor paste
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenBridgeSetup}
                className="text-[#9CA3AF] hover:text-[#F59E0B] transition-colors whitespace-nowrap cursor-pointer underline underline-offset-4 decoration-[#32384B] hover:decoration-[#F59E0B]"
              >
                Connect Windows Bridge for direct app paste
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Last Inserted Output & Optional Raw Comparison */}
      {lastEntry && (
        <section className="rounded-xl bg-[#12141A] border border-[#232734] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
              <span className="text-[#10B981] font-medium">
                {deliveryLabel(lastEntry.deliveryMethod)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{lastEntry.totalMs}ms</span>
              {lastEntry.fillersRemovedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {lastEntry.fillersRemovedCount}{' '}
                    {lastEntry.fillersRemovedCount === 1 ? 'filler removed' : 'fillers removed'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {lastEntry.rawText && lastEntry.rawText !== lastEntry.cleanedText && (
                <button
                  type="button"
                  onClick={() => setShowRawDiff((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] rounded-md hover:bg-[#181B23] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showRawDiff ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showRawDiff ? 'Hide raw' : 'Compare raw'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy(lastEntry.cleanedText, 'last')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E5E7EB] bg-[#181B23] hover:bg-[#232734] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === 'last' ? (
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
          </div>

          <p className="text-[15px] leading-relaxed text-[#F3F4F6]">{lastEntry.cleanedText}</p>

          {showRawDiff && lastEntry.rawText !== lastEntry.cleanedText && (
            <div className="pt-3 border-t border-[#1F2430] text-xs space-y-1">
              <span className="text-[#6B7280] block">Raw speech before cleanup</span>
              <p className="text-[#9CA3AF] leading-relaxed">{lastEntry.rawText}</p>
            </div>
          )}
        </section>
      )}

      {/* Live Insertion Test Field */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Live Insertion Test Field</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Click inside and use your shortcut to test direct cursor insertion right here.
            </p>
          </div>
          {scratchpadText.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCopy(scratchpadText, 'scratchpad')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#D1D5DB] hover:text-white bg-[#12141A] border border-[#232734] hover:border-[#32384B] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedId === 'scratchpad' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    Copied
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    Copy text
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onScratchpadChange('')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] rounded-md hover:bg-[#181B23] transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          )}
        </div>

        <textarea
          ref={scratchpadRef}
          value={scratchpadText}
          onChange={(e) => onScratchpadChange(e.target.value)}
          rows={4}
          placeholder={`Click here, then hold ${pttLabel} (or tap ${toggleLabel}) and speak naturally—stumbles and fillers will be stripped automatically.`}
          className="w-full rounded-xl bg-[#12141A] border border-[#232734] focus:border-[#F59E0B]/60 focus:outline-none px-4 py-3.5 text-[15px] leading-relaxed text-[#F3F4F6] placeholder:text-[#6B7280] resize-y transition-colors"
        />
      </section>

      {/* Transient Clipboard Ring (Dictation-only safety net, max 20) */}
      <section className="space-y-3 pt-2 border-t border-[#1D212C]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Recent Clipboard Ring</h2>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Last {clipboardRing.length} of 20 utterances</span>
          </div>
          {clipboardRing.length > 0 && (
            <button
              type="button"
              onClick={onClearRing}
              className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#EF4444] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear ring
            </button>
          )}
        </div>

        {clipboardRing.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#6B7280]">
            No recent dictations yet. Your last 20 utterances stay here temporarily for quick re-copy
            if you paste into the wrong window.
          </div>
        ) : (
          <ul className="divide-y divide-[#1D212C] border-y border-[#1D212C]">
            {clipboardRing.map((entry) => (
              <li
                key={entry.id}
                className="py-3 flex items-start justify-between gap-4 hover:bg-[#12141A]/70 px-2 -mx-2 rounded-lg transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm text-[#E5E7EB] leading-snug break-words">
                    {entry.cleanedText}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                    <span className="tabular-nums">{formatRelativeTime(entry.timestamp)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{deliveryLabel(entry.deliveryMethod)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{entry.totalMs}ms</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {bridgeStatus === 'connected' && (
                    <button
                      type="button"
                      onClick={() => onReinjectEntry(entry)}
                      title="Paste again into active Windows app"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#D1D5DB] hover:text-white bg-[#181B23] hover:bg-[#232734] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      Paste
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy(entry.cleanedText, entry.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#181B23] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedId === entry.id ? (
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
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
