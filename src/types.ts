export type StudioView = 'dictate' | 'bridge' | 'audio' | 'vocabulary';

export type DictationStatus =
  | 'idle'
  | 'recording'
  | 'polishing'
  | 'delivered'
  | 'error';

export type TriggerMode = 'ptt' | 'toggle';

export type CleanupMode = 'smart' | 'light' | 'verbatim';

export type SpeedProfile = 'fast' | 'precision';

export type NoiseGateLevel = 'low' | 'medium' | 'high';

export type DeliveryMethod = 'windows-bridge' | 'clipboard' | 'scratchpad';

export type BridgeConnectionStatus = 'disconnected' | 'checking' | 'connected';

export interface ShortcutBinding {
  code: string;
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  label: string;
}

export interface VoiceSnippet {
  id: string;
  triggerPhrase: string;
  replacementText: string;
}

export interface DictationEntry {
  id: string;
  timestamp: number;
  rawText: string;
  cleanedText: string;
  deliveryMethod: DeliveryMethod;
  totalMs: number;
  fillersRemovedCount: number;
  cleanupMode: CleanupMode;
}

export interface BridgeConfig {
  port: number;
  globalPttKey: 'LeftCtrlWin' | 'RightAlt' | 'F9' | 'CtrlAltSpace' | 'RightControl';
  globalToggleKey: 'CtrlShiftSpace' | 'F10' | 'AltShiftD';
  restoreClipboard: boolean;
}

export const BRIDGE_KEY_LABELS: Record<string, string> = {
  LeftCtrlWin: 'Left Ctrl + Win',
  RightAlt: 'Right Alt',
  F9: 'F9',
  CtrlAltSpace: 'Ctrl + Alt + Space',
  RightControl: 'Right Ctrl',
  CtrlShiftSpace: 'Ctrl + Shift + Space',
  F10: 'F10',
  AltShiftD: 'Alt + Shift + D',
};

export interface UserPreferences {
  deviceId: string;
  noiseGateLevel: NoiseGateLevel;
  highPassEnabled: boolean;
  silenceTrimEnabled: boolean;
  earconsEnabled: boolean;
  cleanupMode: CleanupMode;
  speedProfile: SpeedProfile;
  autoCopyClipboard: boolean;
  pttShortcut: ShortcutBinding;
  toggleShortcut: ShortcutBinding;
  bridge: BridgeConfig;
}

export interface DictateApiResponse {
  rawText: string;
  cleanedText: string;
  fillersRemovedCount: number;
  transcribeMs: number;
  cleanupMs: number;
  totalMs: number;
  emptySpeech?: boolean;
}

export const NOISE_GATE_THRESHOLDS_DB: Record<NoiseGateLevel, number> = {
  low: -52,
  medium: -42,
  high: -32,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  deviceId: 'default',
  noiseGateLevel: 'medium',
  highPassEnabled: true,
  silenceTrimEnabled: true,
  earconsEnabled: true,
  cleanupMode: 'smart',
  speedProfile: 'fast',
  autoCopyClipboard: true,
  pttShortcut: {
    code: 'MetaLeft',
    key: 'Meta',
    ctrl: true,
    alt: false,
    shift: false,
    meta: true,
    label: 'Left Ctrl + Win',
  },
  toggleShortcut: {
    code: 'Space',
    key: ' ',
    ctrl: true,
    alt: false,
    shift: true,
    meta: false,
    label: 'Ctrl + Shift + Space',
  },
  bridge: {
    port: 47821,
    globalPttKey: 'LeftCtrlWin',
    globalToggleKey: 'CtrlShiftSpace',
    restoreClipboard: true,
  },
};
