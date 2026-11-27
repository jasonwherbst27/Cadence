import type { ShortcutBinding } from '../types.ts';

const CODE_DISPLAY_MAP: Record<string, string> = {
  Space: 'Space',
  AltRight: 'Right Alt',
  AltLeft: 'Left Alt',
  ControlRight: 'Right Ctrl',
  ControlLeft: 'Left Ctrl',
  ShiftRight: 'Right Shift',
  ShiftLeft: 'Left Shift',
  MetaLeft: 'Win',
  MetaRight: 'Right Win',
  Backquote: '`',
  Enter: 'Enter',
  Tab: 'Tab',
};

const MODIFIER_ONLY_CODES = new Set([
  'AltLeft',
  'AltRight',
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'MetaLeft',
  'MetaRight',
]);

export function formatKeyCode(code: string, key: string): string {
  if (CODE_DISPLAY_MAP[code]) return CODE_DISPLAY_MAP[code];
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (/^F\d+$/.test(code)) return code;
  if (key && key.length === 1) return key.toUpperCase();
  return code;
}

export function buildShortcutFromEvent(e: KeyboardEvent): ShortcutBinding {
  const isMeta = e.code === 'MetaLeft' || e.code === 'MetaRight';
  const isCtrl = e.code === 'ControlLeft' || e.code === 'ControlRight';

  // Support Left Ctrl + Win modifier chord cleanly regardless of press order
  if ((isMeta && e.ctrlKey) || (e.code === 'ControlLeft' && e.metaKey)) {
    return {
      code: 'MetaLeft',
      key: 'Meta',
      ctrl: true,
      alt: false,
      shift: false,
      meta: true,
      label: 'Left Ctrl + Win',
    };
  }

  const isStandaloneModifier = MODIFIER_ONLY_CODES.has(e.code);
  const ctrl = (!isCtrl && e.ctrlKey) || (isCtrl && e.metaKey);
  const alt = !isStandaloneModifier && e.altKey;
  const shift = !isStandaloneModifier && e.shiftKey;
  const meta = (!isMeta && e.metaKey) || (isMeta && e.ctrlKey);

  const parts: string[] = [];
  if (ctrl) parts.push('Ctrl');
  if (alt) parts.push('Alt');
  if (shift) parts.push('Shift');
  if (meta && !isMeta) parts.push('Win');
  parts.push(formatKeyCode(e.code, e.key));

  return {
    code: e.code,
    key: e.key,
    ctrl,
    alt,
    shift,
    meta,
    label: parts.join(' + '),
  };
}

function isLeftCtrlWinBinding(binding: ShortcutBinding): boolean {
  return (
    binding.ctrl &&
    binding.meta &&
    !binding.alt &&
    !binding.shift &&
    (binding.code === 'MetaLeft' || binding.code === 'ControlLeft')
  );
}

export function matchesShortcutDown(e: KeyboardEvent, binding: ShortcutBinding): boolean {
  if (isLeftCtrlWinBinding(binding)) {
    const pressingWinWithCtrl =
      (e.code === 'MetaLeft' || e.code === 'MetaRight') && e.ctrlKey && !e.altKey && !e.shiftKey;
    const pressingLeftCtrlWithWin =
      e.code === 'ControlLeft' && e.metaKey && !e.altKey && !e.shiftKey;
    return pressingWinWithCtrl || pressingLeftCtrlWithWin;
  }

  if (e.code !== binding.code) return false;
  if (MODIFIER_ONLY_CODES.has(binding.code)) {
    return true;
  }
  return (
    e.ctrlKey === binding.ctrl &&
    e.altKey === binding.alt &&
    e.shiftKey === binding.shift &&
    e.metaKey === binding.meta
  );
}

export function matchesShortcutUp(e: KeyboardEvent, binding: ShortcutBinding): boolean {
  if (isLeftCtrlWinBinding(binding)) {
    return e.code === 'ControlLeft' || e.code === 'MetaLeft' || e.code === 'MetaRight';
  }
  if (e.code === binding.code) return true;
  if (binding.alt && (e.code === 'AltLeft' || e.code === 'AltRight')) return true;
  if (binding.ctrl && (e.code === 'ControlLeft' || e.code === 'ControlRight')) return true;
  if (binding.shift && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) return true;
  if (binding.meta && (e.code === 'MetaLeft' || e.code === 'MetaRight')) return true;
  return false;
}
