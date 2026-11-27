import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Mic,
  Monitor,
  PictureInPicture2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BRIDGE_KEY_LABELS,
  type BridgeConnectionStatus,
  type DeliveryMethod,
  type DictateApiResponse,
  type DictationEntry,
  type DictationStatus,
  type StudioView,
  type TriggerMode,
  type UserPreferences,
  type VoiceSnippet,
} from './types.ts';
import { AudioCaptureController, playEarcon } from './lib/audioEngine.ts';
import {
  checkBridgeStatus,
  injectTextViaBridge,
  subscribeBridgeEvents,
  type BridgeStatusInfo,
} from './lib/bridgeClient.ts';
import { matchesShortcutDown, matchesShortcutUp } from './lib/shortcuts.ts';
import {
  loadClipboardRing,
  loadDictionary,
  loadPreferences,
  loadSnippets,
  saveClipboardRing,
  saveDictionary,
  savePreferences,
  saveSnippets,
} from './lib/storage.ts';
import { DictateView } from './components/DictateView.tsx';
import { WindowsBridgeView } from './components/WindowsBridgeView.tsx';
import { AudioShortcutsView } from './components/AudioShortcutsView.tsx';
import { VocabularyView } from './components/VocabularyView.tsx';
import { SpeakingIndicator } from './components/SpeakingIndicator.tsx';

const IDLE_BARS = [0.22, 0.3, 0.42, 0.56, 0.68, 0.78, 0.68, 0.56, 0.42, 0.3, 0.22];

const NAV_ITEMS: Array<{ id: StudioView; label: string; icon: typeof Mic }> = [
  { id: 'dictate', label: 'Dictate', icon: Mic },
  { id: 'bridge', label: 'Windows Bridge', icon: Monitor },
  { id: 'audio', label: 'Shortcuts & Audio', icon: SlidersHorizontal },
  { id: 'vocabulary', label: 'Vocabulary', icon: BookOpen },
];

const VIEW_TITLES: Record<StudioView, string> = {
  dictate: 'Dictate',
  bridge: 'Windows Bridge',
  audio: 'Shortcuts & Audio',
  vocabulary: 'Vocabulary',
};

interface DocumentPiPWindow extends Window {
  document: Document;
}

interface DocumentPiPApi {
  requestWindow: (opts: { width: number; height: number }) => Promise<DocumentPiPWindow>;
}

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('dictate');
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [dictionaryTerms, setDictionaryTerms] = useState<string[]>(() => loadDictionary());
  const [snippets, setSnippets] = useState<VoiceSnippet[]>(() => loadSnippets());
  const [clipboardRing, setClipboardRing] = useState<DictationEntry[]>(() => loadClipboardRing());

  const [status, setStatus] = useState<DictationStatus>('idle');
  const [activeMode, setActiveMode] = useState<TriggerMode>('toggle');
  const [bars, setBars] = useState<number[]>(IDLE_BARS);
  const [gateOpen, setGateOpen] = useState(false);
  const [liveDb, setLiveDb] = useState(-72);
  const [liveNormalized, setLiveNormalized] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [scratchpadText, setScratchpadText] = useState('');

  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [isMonitoringMic, setIsMonitoringMic] = useState(false);
  const [isCapturingKeybind, setIsCapturingKeybind] = useState(false);

  const [bridgeStatus, setBridgeStatus] = useState<BridgeConnectionStatus>('disconnected');
  const [bridgeInfo, setBridgeInfo] = useState<BridgeStatusInfo | null>(null);

  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const [inPageMiniOpen, setInPageMiniOpen] = useState(false);

  const audioControllerRef = useRef<AudioCaptureController | null>(null);
  const scratchpadRef = useRef<HTMLTextAreaElement | null>(null);
  const pipWindowRef = useRef<DocumentPiPWindow | null>(null);
  const statusRef = useRef<DictationStatus>(status);
  const activeModeRef = useRef<TriggerMode>(activeMode);
  const prefsRef = useRef<UserPreferences>(preferences);
  const dictRef = useRef<string[]>(dictionaryTerms);
  const snippetsRef = useRef<VoiceSnippet[]>(snippets);
  const bridgeStatusRef = useRef<BridgeConnectionStatus>(bridgeStatus);
  const pttHeldRef = useRef(false);
  const deliveredResetTimerRef = useRef<number | null>(null);

  statusRef.current = status;
  activeModeRef.current = activeMode;
  prefsRef.current = preferences;
  dictRef.current = dictionaryTerms;
  snippetsRef.current = snippets;
  bridgeStatusRef.current = bridgeStatus;

  if (!audioControllerRef.current) {
    audioControllerRef.current = new AudioCaptureController();
  }

  // Persist user settings and data locally
  useEffect(() => savePreferences(preferences), [preferences]);
  useEffect(() => saveDictionary(dictionaryTerms), [dictionaryTerms]);
  useEffect(() => saveSnippets(snippets), [snippets]);
  useEffect(() => saveClipboardRing(clipboardRing), [clipboardRing]);

  // Update live audio DSP options immediately when toggled
  useEffect(() => {
    audioControllerRef.current?.updateOptions({
      deviceId: preferences.deviceId,
      highPassEnabled: preferences.highPassEnabled,
      noiseGateLevel: preferences.noiseGateLevel,
      silenceTrimEnabled: preferences.silenceTrimEnabled,
    });
  }, [
    preferences.deviceId,
    preferences.highPassEnabled,
    preferences.noiseGateLevel,
    preferences.silenceTrimEnabled,
  ]);

  // Dispose audio hardware cleanly on unmount
  useEffect(() => {
    return () => {
      audioControllerRef.current?.dispose();
      pipWindowRef.current?.close();
    };
  }, []);

  // Elapsed speaking timer
  useEffect(() => {
    if (status !== 'recording') {
      setElapsedSeconds(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [status]);

  // Enumerate microphones
  const refreshAudioDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
    } catch {
      // Ignore permission restrictions prior to mic prompt
    }
  }, []);

  useEffect(() => {
    void refreshAudioDevices();
  }, [refreshAudioDevices]);

  // Insert text into the focused scratchpad at caret position if focused
  const insertIntoScratchpadIfFocused = useCallback((text: string): boolean => {
    const el = scratchpadRef.current;
    if (!el || document.activeElement !== el) return false;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const before = el.value.slice(0, start);
    const after = el.value.slice(end);
    const needsLeadingSpace = before.length > 0 && !/[\s\n]$/.test(before);
    const insertion = (needsLeadingSpace ? ' ' : '') + text;
    const nextValue = before + insertion + after;
    setScratchpadText(nextValue);
    const nextCursor = start + insertion.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
    return true;
  }, []);

  // Deliver polished text to Windows Bridge, scratchpad, and/or clipboard
  const dispatchDictatedText = useCallback(
    async (text: string): Promise<DeliveryMethod> => {
      const prefs = prefsRef.current;
      let method: DeliveryMethod = 'clipboard';

      const insertedInScratchpad = insertIntoScratchpadIfFocused(text);
      if (insertedInScratchpad) {
        method = 'scratchpad';
      } else if (bridgeStatusRef.current === 'connected') {
        const pasted = await injectTextViaBridge(
          prefs.bridge.port,
          text,
          prefs.bridge.restoreClipboard
        );
        if (pasted) {
          method = 'windows-bridge';
        }
      }

      if (prefs.autoCopyClipboard && method !== 'windows-bridge') {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          // Browser may block background clipboard write without focus; ring still retains it
        }
      }

      return method;
    },
    [insertIntoScratchpadIfFocused]
  );

  // Start recording immediately (0ms arming when mic is warm)
  const startDictation = useCallback(
    async (mode: TriggerMode) => {
      if (statusRef.current === 'recording' || statusRef.current === 'polishing') return;
      if (deliveredResetTimerRef.current) {
        window.clearTimeout(deliveredResetTimerRef.current);
        deliveredResetTimerRef.current = null;
      }

      setErrorMessage(null);
      setNoticeMessage(null);
      setActiveMode(mode);
      activeModeRef.current = mode;

      try {
        const prefs = prefsRef.current;
        await audioControllerRef.current!.startRecording({
          deviceId: prefs.deviceId,
          highPassEnabled: prefs.highPassEnabled,
          noiseGateLevel: prefs.noiseGateLevel,
          silenceTrimEnabled: prefs.silenceTrimEnabled,
          onMetrics: (m) => {
            setBars(m.bars);
            setGateOpen(m.gateOpen);
            setLiveDb(m.db);
            setLiveNormalized(m.normalizedLevel);
          },
        });
        setStatus('recording');
        statusRef.current = 'recording';
        if (prefs.earconsEnabled) {
          playEarcon('start');
        }
        void refreshAudioDevices();
      } catch (err) {
        const message =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone access was blocked. Allow microphone permission in your browser bar and try again.'
            : err instanceof Error
              ? err.message
              : 'Unable to access microphone.';
        setErrorMessage(message);
        setStatus('error');
        statusRef.current = 'error';
        if (prefsRef.current.earconsEnabled) {
          playEarcon('error');
        }
      }
    },
    [refreshAudioDevices]
  );

  // Cancel active recording without sending
  const cancelDictation = useCallback(() => {
    if (statusRef.current !== 'recording') return;
    pttHeldRef.current = false;
    audioControllerRef.current?.cancelRecording();
    setBars(IDLE_BARS);
    setGateOpen(false);
    setStatus('idle');
    statusRef.current = 'idle';
    if (prefsRef.current.earconsEnabled) {
      playEarcon('cancel');
    }
  }, []);

  // Stop recording, send compact binary Opus clip for single-pass transcription + cleanup, and insert
  const finishDictation = useCallback(async () => {
    if (statusRef.current !== 'recording') return;
    pttHeldRef.current = false;

    const capture = await audioControllerRef.current?.stopRecording();
    setBars(IDLE_BARS);
    setGateOpen(false);

    if (!capture || capture.durationMs < 180) {
      setStatus('idle');
      statusRef.current = 'idle';
      setNoticeMessage('Held too briefly—hold your shortcut slightly longer while speaking.');
      return;
    }

    if (!capture.hadVoiceActivity) {
      setStatus('idle');
      statusRef.current = 'idle';
      setNoticeMessage(
        'Only ambient noise detected below your noise gate. Speak closer to the mic or lower the noise gate.'
      );
      return;
    }

    setStatus('polishing');
    statusRef.current = 'polishing';

    try {
      const prefs = prefsRef.current;
      const metaHeader = encodeURIComponent(
        JSON.stringify({
          cleanupMode: prefs.cleanupMode,
          speedProfile: prefs.speedProfile,
          dictionaryTerms: dictRef.current,
          snippets: snippetsRef.current.map((s) => ({
            triggerPhrase: s.triggerPhrase,
            replacementText: s.replacementText,
          })),
        })
      );

      const response = await fetch('/api/dictate', {
        method: 'POST',
        headers: {
          'Content-Type': capture.mimeType,
          'X-Cadence-Meta': metaHeader,
        },
        body: capture.audioBlob,
      });

      const payload = (await response.json()) as DictateApiResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || `Dictation failed (${response.status})`);
      }

      if (payload.emptySpeech || !payload.cleanedText.trim()) {
        setStatus('idle');
        statusRef.current = 'idle';
        setNoticeMessage('No intelligible speech detected in that clip.');
        return;
      }

      const deliveryMethod = await dispatchDictatedText(payload.cleanedText);
      const entry: DictationEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        rawText: payload.rawText,
        cleanedText: payload.cleanedText,
        deliveryMethod,
        totalMs: payload.totalMs,
        fillersRemovedCount: payload.fillersRemovedCount,
        cleanupMode: prefs.cleanupMode,
      };

      setClipboardRing((prev) => [entry, ...prev].slice(0, 20));
      setStatus('delivered');
      statusRef.current = 'delivered';
      if (prefs.earconsEnabled) {
        playEarcon('delivered');
      }

      deliveredResetTimerRef.current = window.setTimeout(() => {
        if (statusRef.current === 'delivered') {
          setStatus('idle');
          statusRef.current = 'idle';
        }
      }, 2200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to transcribe speech.';
      setErrorMessage(msg);
      setStatus('error');
      statusRef.current = 'error';
      if (prefsRef.current.earconsEnabled) {
        playEarcon('error');
      }
    }
  }, [dispatchDictatedText]);

  const handlePrimaryIndicatorAction = useCallback(() => {
    if (statusRef.current === 'recording') {
      void finishDictation();
    } else if (statusRef.current !== 'polishing') {
      void startDictation('toggle');
    }
  }, [finishDictation, startDictation]);

  // Windows Bridge live status check & SSE global hotkey listener
  const checkBridge = useCallback(async () => {
    setBridgeStatus('checking');
    const info = await checkBridgeStatus(prefsRef.current.bridge.port);
    if (info) {
      setBridgeInfo(info);
      setBridgeStatus('connected');
    } else {
      setBridgeInfo(null);
      setBridgeStatus('disconnected');
    }
  }, []);

  useEffect(() => {
    void checkBridge();
    const interval = window.setInterval(() => {
      if (bridgeStatusRef.current !== 'connected') {
        void checkBridgeStatus(prefsRef.current.bridge.port).then((info) => {
          if (info) {
            setBridgeInfo(info);
            setBridgeStatus('connected');
          }
        });
      }
    }, 6000);
    return () => window.clearInterval(interval);
  }, [checkBridge, preferences.bridge.port]);

  useEffect(() => {
    if (bridgeStatus !== 'connected') return;
    const unsubscribe = subscribeBridgeEvents(
      preferences.bridge.port,
      (evt) => {
        if (evt === 'ptt-down') {
          pttHeldRef.current = true;
          void startDictation('ptt');
        } else if (evt === 'ptt-up') {
          if (statusRef.current === 'recording' && activeModeRef.current === 'ptt') {
            void finishDictation();
          }
          pttHeldRef.current = false;
        } else if (evt === 'toggle') {
          if (statusRef.current === 'recording') {
            void finishDictation();
          } else {
            void startDictation('toggle');
          }
        }
      },
      () => {
        setBridgeStatus('connected');
      },
      () => {
        setBridgeStatus('disconnected');
        setBridgeInfo(null);
      }
    );
    return unsubscribe;
  }, [bridgeStatus, preferences.bridge.port, startDictation, finishDictation]);

  // In-browser Push-to-Talk + Tap-to-Toggle + Escape keyboard listener
  useEffect(() => {
    if (isCapturingKeybind) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && statusRef.current === 'recording') {
        e.preventDefault();
        cancelDictation();
        return;
      }

      if (e.repeat) return;

      const prefs = prefsRef.current;

      if (matchesShortcutDown(e, prefs.toggleShortcut)) {
        e.preventDefault();
        if (statusRef.current === 'recording') {
          void finishDictation();
        } else {
          void startDictation('toggle');
        }
        return;
      }

      if (matchesShortcutDown(e, prefs.pttShortcut)) {
        e.preventDefault();
        if (!pttHeldRef.current && statusRef.current !== 'recording') {
          pttHeldRef.current = true;
          void startDictation('ptt');
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const prefs = prefsRef.current;
      if (
        pttHeldRef.current &&
        statusRef.current === 'recording' &&
        activeModeRef.current === 'ptt' &&
        matchesShortcutUp(e, prefs.pttShortcut)
      ) {
        e.preventDefault();
        void finishDictation();
      }
    };

    const handleWindowBlur = () => {
      if (
        pttHeldRef.current &&
        statusRef.current === 'recording' &&
        activeModeRef.current === 'ptt' &&
        bridgeStatusRef.current !== 'connected'
      ) {
        void finishDictation();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isCapturingKeybind, startDictation, finishDictation, cancelDictation]);

  // Mic live calibration toggle for Shortcuts & Audio view
  const handleToggleMonitor = useCallback(async () => {
    if (isMonitoringMic) {
      audioControllerRef.current?.stopMonitoring();
      setIsMonitoringMic(false);
      setLiveDb(-72);
      setLiveNormalized(0);
      setGateOpen(false);
      return;
    }

    try {
      const prefs = prefsRef.current;
      await audioControllerRef.current!.startMonitoring({
        deviceId: prefs.deviceId,
        highPassEnabled: prefs.highPassEnabled,
        noiseGateLevel: prefs.noiseGateLevel,
        silenceTrimEnabled: prefs.silenceTrimEnabled,
        onMetrics: (m) => {
          setLiveDb(m.db);
          setLiveNormalized(m.normalizedLevel);
          setGateOpen(m.gateOpen);
          if (statusRef.current === 'recording') {
            setBars(m.bars);
          }
        },
      });
      setIsMonitoringMic(true);
      void refreshAudioDevices();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to start microphone monitor.'
      );
    }
  }, [isMonitoringMic, refreshAudioDevices]);

  // Stop mic monitor when leaving Audio view
  useEffect(() => {
    if (activeView !== 'audio' && isMonitoringMic) {
      audioControllerRef.current?.stopMonitoring();
      setIsMonitoringMic(false);
    }
  }, [activeView, isMonitoringMic]);

  // Launch always-on-top Document Picture-in-Picture mini pill (with in-page fallback)
  const handleLaunchMiniPill = useCallback(async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
      setPipContainer(null);
      return;
    }

    const docPiP = (window as unknown as { documentPictureInPicture?: DocumentPiPApi })
      .documentPictureInPicture;

    if (docPiP && typeof docPiP.requestWindow === 'function') {
      try {
        const pipWin = await docPiP.requestWindow({ width: 120, height: 48 });
        pipWindowRef.current = pipWin;

        // Copy styles into PiP window
        for (const sheet of Array.from(document.styleSheets)) {
          try {
            const cssText = Array.from(sheet.cssRules)
              .map((rule) => rule.cssText)
              .join('\n');
            const styleEl = pipWin.document.createElement('style');
            styleEl.textContent = cssText;
            pipWin.document.head.appendChild(styleEl);
          } catch {
            if (sheet.href) {
              const link = pipWin.document.createElement('link');
              link.rel = 'stylesheet';
              link.href = sheet.href;
              pipWin.document.head.appendChild(link);
            }
          }
        }

        pipWin.document.title = 'Cadence';
        pipWin.document.body.className =
          'bg-[#0A0B0E] text-[#F3F4F6] m-0 p-1.5 min-h-screen flex items-center justify-center overflow-hidden';

        const root = pipWin.document.createElement('div');
        root.className = 'flex items-center justify-center';
        pipWin.document.body.appendChild(root);

        pipWin.addEventListener('pagehide', () => {
          pipWindowRef.current = null;
          setPipContainer(null);
        });

        setPipContainer(root);
        setInPageMiniOpen(false);
        return;
      } catch {
        // Embedded iframe or browser policy denied Document PiP -> use in-page floating pill
      }
    }

    setInPageMiniOpen((prev) => !prev);
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleCopyText = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard write may fail if unfocused
    }
  }, []);

  const handleReinjectEntry = useCallback(async (entry: DictationEntry) => {
    const ok = await injectTextViaBridge(
      prefsRef.current.bridge.port,
      entry.cleanedText,
      prefsRef.current.bridge.restoreClipboard
    );
    if (!ok) {
      setErrorMessage('Windows Bridge did not respond. Verify Start-CadenceBridge.bat is running.');
    }
  }, []);

  const handleSendTestPaste = useCallback(async (): Promise<boolean> => {
    return injectTextViaBridge(
      prefsRef.current.bridge.port,
      'Cadence Windows Bridge is connected and pasting cleanly.',
      prefsRef.current.bridge.restoreClipboard
    );
  }, []);

  const handleAddTerm = useCallback((term: string) => {
    setDictionaryTerms((prev) => {
      if (prev.some((t) => t.toLowerCase() === term.toLowerCase())) return prev;
      return [term, ...prev];
    });
  }, []);

  const handleRemoveTerm = useCallback((term: string) => {
    setDictionaryTerms((prev) => prev.filter((t) => t !== term));
  }, []);

  const handleAddSnippet = useCallback((triggerPhrase: string, replacementText: string) => {
    setSnippets((prev) => [
      {
        id: `snip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        triggerPhrase,
        replacementText,
      },
      ...prev,
    ]);
  }, []);

  const handleRemoveSnippet = useCallback((id: string) => {
    setSnippets((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const lastEntry = clipboardRing[0] ?? null;
  const miniPillActive = pipContainer !== null || inPageMiniOpen;

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#F3F4F6] flex flex-col md:flex-row">
      {/* Left Studio Sidebar (240px desktop) */}
      <aside className="w-full md:w-[240px] shrink-0 bg-[#12141A] border-b md:border-b-0 md:border-r border-[#232734] flex flex-col justify-between">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-[#1D212C]">
            <span className="font-display text-lg font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap shrink-0">
              Cadence
            </span>
          </div>

          <nav
            aria-label="Primary studio navigation"
            className="p-3 flex md:flex-col gap-1 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#181B23] text-[#F3F4F6]'
                      : 'text-[#9CA3AF] hover:text-[#E5E7EB] hover:bg-[#161922]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#F59E0B]' : 'text-[#6B7280]'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quiet Sidebar Footer — real live bridge status & active shortcut summary */}
        <div className="hidden md:block p-5 border-t border-[#1D212C] space-y-2.5 text-xs">
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>Windows Bridge</span>
            <span
              className={
                bridgeStatus === 'connected' ? 'text-[#10B981] font-medium' : 'text-[#6B7280]'
              }
            >
              {bridgeStatus === 'connected' ? 'Connected' : 'Standby'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>Push-to-Talk</span>
            <kbd className="font-mono text-[#E5E7EB]">
              {bridgeStatus === 'connected'
                ? (BRIDGE_KEY_LABELS[preferences.bridge.globalPttKey] ??
                  preferences.bridge.globalPttKey)
                : preferences.pttShortcut.label}
            </kbd>
          </div>
          <div className="flex items-center justify-between text-[#9CA3AF]">
            <span>Toggle</span>
            <kbd className="font-mono text-[#E5E7EB]">
              {bridgeStatus === 'connected'
                ? (BRIDGE_KEY_LABELS[preferences.bridge.globalToggleKey] ??
                  preferences.bridge.globalToggleKey)
                : preferences.toggleShortcut.label}
            </kbd>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Single-Row Top Bar Contract */}
        <header className="h-16 px-6 lg:px-10 border-b border-[#232734] bg-[#0A0B0E] flex items-center justify-between gap-8 shrink-0">
          <h1 className="text-base font-semibold text-[#F3F4F6] whitespace-nowrap shrink-0">
            {VIEW_TITLES[activeView]}
          </h1>

          <button
            type="button"
            onClick={() => void handleLaunchMiniPill()}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              miniPillActive
                ? 'bg-[#181B23] text-[#F59E0B] border border-[#F59E0B]/40 hover:bg-[#232734]'
                : 'bg-[#F59E0B] text-[#0A0B0E] hover:bg-[#FBBF24]'
            }`}
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            {miniPillActive ? 'Close Mini Pill' : 'Launch Mini Pill'}
          </button>
        </header>

        <main className="flex-1 overflow-y-auto">
          {activeView === 'dictate' && (
            <DictateView
              status={status}
              bars={bars}
              gateOpen={gateOpen}
              elapsedSeconds={elapsedSeconds}
              activeMode={activeMode}
              pttLabel={
                bridgeStatus === 'connected'
                  ? (BRIDGE_KEY_LABELS[preferences.bridge.globalPttKey] ??
                    preferences.bridge.globalPttKey)
                  : preferences.pttShortcut.label
              }
              toggleLabel={
                bridgeStatus === 'connected'
                  ? (BRIDGE_KEY_LABELS[preferences.bridge.globalToggleKey] ??
                    preferences.bridge.globalToggleKey)
                  : preferences.toggleShortcut.label
              }
              cleanupMode={preferences.cleanupMode}
              noiseGateLevel={preferences.noiseGateLevel}
              bridgeStatus={bridgeStatus}
              errorMessage={errorMessage}
              noticeMessage={noticeMessage}
              lastEntry={lastEntry}
              clipboardRing={clipboardRing}
              scratchpadText={scratchpadText}
              scratchpadRef={scratchpadRef}
              onPrimaryAction={handlePrimaryIndicatorAction}
              onCancel={cancelDictation}
              onCleanupModeChange={(mode) => updatePreferences({ cleanupMode: mode })}
              onNoiseGateChange={(level) => updatePreferences({ noiseGateLevel: level })}
              onScratchpadChange={setScratchpadText}
              onCopyText={(text) => void handleCopyText(text)}
              onReinjectEntry={(entry) => void handleReinjectEntry(entry)}
              onClearRing={() => setClipboardRing([])}
              onOpenBridgeSetup={() => setActiveView('bridge')}
              onDismissError={() => setErrorMessage(null)}
            />
          )}

          {activeView === 'bridge' && (
            <WindowsBridgeView
              config={preferences.bridge}
              bridgeStatus={bridgeStatus}
              bridgeInfo={bridgeInfo}
              onConfigChange={(bridge) => updatePreferences({ bridge })}
              onCheckConnection={() => void checkBridge()}
              onSendTestPaste={handleSendTestPaste}
            />
          )}

          {activeView === 'audio' && (
            <AudioShortcutsView
              preferences={preferences}
              audioDevices={audioDevices}
              isMonitoringMic={isMonitoringMic}
              liveDb={liveDb}
              liveNormalized={liveNormalized}
              liveGateOpen={gateOpen}
              onUpdatePreferences={updatePreferences}
              onRefreshDevices={() => void refreshAudioDevices()}
              onToggleMonitor={() => void handleToggleMonitor()}
              onCaptureKeybindStateChange={setIsCapturingKeybind}
            />
          )}

          {activeView === 'vocabulary' && (
            <VocabularyView
              dictionaryTerms={dictionaryTerms}
              snippets={snippets}
              onAddTerm={handleAddTerm}
              onRemoveTerm={handleRemoveTerm}
              onAddSnippet={handleAddSnippet}
              onRemoveSnippet={handleRemoveSnippet}
            />
          )}
        </main>
      </div>

      {/* Document Picture-in-Picture Always-On-Top Mini Pill Portal */}
      {pipContainer &&
        createPortal(
          <SpeakingIndicator
            status={status}
            bars={bars}
            gateOpen={gateOpen}
            elapsedSeconds={elapsedSeconds}
            activeMode={activeMode}
            pttLabel={preferences.pttShortcut.label}
            toggleLabel={preferences.toggleShortcut.label}
            size="mini"
            onPrimaryAction={handlePrimaryIndicatorAction}
            onCancel={cancelDictation}
          />,
          pipContainer
        )}

      {/* In-Page Compact Floating Corner Pill Fallback (when Document PiP isn't active) */}
      {inPageMiniOpen && !pipContainer && (
        <div className="fixed bottom-5 right-5 z-50 group flex items-center gap-1.5">
          <SpeakingIndicator
            status={status}
            bars={bars}
            gateOpen={gateOpen}
            elapsedSeconds={elapsedSeconds}
            activeMode={activeMode}
            pttLabel={preferences.pttShortcut.label}
            toggleLabel={preferences.toggleShortcut.label}
            size="mini"
            onPrimaryAction={handlePrimaryIndicatorAction}
            onCancel={cancelDictation}
          />
          <button
            type="button"
            onClick={() => setInPageMiniOpen(false)}
            aria-label="Close floating mini pill"
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center w-5 h-5 rounded-full text-[#9CA3AF] hover:text-[#F3F4F6] bg-[#141720]/90 border border-white/15 transition-opacity duration-150 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
