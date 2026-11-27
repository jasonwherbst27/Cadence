import {
  DEFAULT_PREFERENCES,
  type DictationEntry,
  type UserPreferences,
  type VoiceSnippet,
} from '../types.ts';

const PREFS_KEY = 'cadence.preferences.v1';
const DICT_KEY = 'cadence.dictionary.v1';
const SNIPPETS_KEY = 'cadence.snippets.v1';
const RING_KEY = 'cadence.clipboardRing.v1';

export const DEFAULT_DICTIONARY: string[] = [
  'Cadence',
  'PostgreSQL',
  'TypeScript',
  'Kubernetes',
];

export const DEFAULT_SNIPPETS: VoiceSnippet[] = [
  {
    id: 'snip-signoff',
    triggerPhrase: 'my sign off',
    replacementText: 'Best regards,',
  },
];

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;

    const migratedPttShortcut =
      !parsed.pttShortcut || parsed.pttShortcut.label === 'Alt + Space'
        ? DEFAULT_PREFERENCES.pttShortcut
        : parsed.pttShortcut;

    const parsedBridge = parsed.bridge ?? DEFAULT_PREFERENCES.bridge;
    const migratedGlobalPttKey =
      !parsedBridge.globalPttKey || parsedBridge.globalPttKey === 'RightAlt'
        ? DEFAULT_PREFERENCES.bridge.globalPttKey
        : parsedBridge.globalPttKey;

    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      pttShortcut: migratedPttShortcut,
      toggleShortcut: parsed.toggleShortcut ?? DEFAULT_PREFERENCES.toggleShortcut,
      bridge: {
        ...DEFAULT_PREFERENCES.bridge,
        ...parsedBridge,
        globalPttKey: migratedGlobalPttKey,
      },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDictionary(): string[] {
  try {
    const raw = localStorage.getItem(DICT_KEY);
    if (!raw) return DEFAULT_DICTIONARY;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : DEFAULT_DICTIONARY;
  } catch {
    return DEFAULT_DICTIONARY;
  }
}

export function saveDictionary(terms: string[]): void {
  try {
    localStorage.setItem(DICT_KEY, JSON.stringify(terms));
  } catch {
    // Ignore
  }
}

export function loadSnippets(): VoiceSnippet[] {
  try {
    const raw = localStorage.getItem(SNIPPETS_KEY);
    if (!raw) return DEFAULT_SNIPPETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VoiceSnippet[]) : DEFAULT_SNIPPETS;
  } catch {
    return DEFAULT_SNIPPETS;
  }
}

export function saveSnippets(snippets: VoiceSnippet[]): void {
  try {
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify(snippets));
  } catch {
    // Ignore
  }
}

export function loadClipboardRing(): DictationEntry[] {
  try {
    const raw = localStorage.getItem(RING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DictationEntry[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function saveClipboardRing(entries: DictationEntry[]): void {
  try {
    localStorage.setItem(RING_KEY, JSON.stringify(entries.slice(0, 20)));
  } catch {
    // Ignore
  }
}
