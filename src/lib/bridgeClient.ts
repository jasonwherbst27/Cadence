export interface BridgeStatusInfo {
  status: string;
  version: string;
  port: number;
  pttKey: string;
  toggleKey: string;
  restoreClipboard: boolean;
}

export type BridgeHotkeyEvent = 'ptt-down' | 'ptt-up' | 'toggle' | 'connected';

export async function checkBridgeStatus(port: number): Promise<BridgeStatusInfo | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1400);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/status`, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as BridgeStatusInfo;
    return data && data.status === 'ready' ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function injectTextViaBridge(
  port: number,
  text: string,
  restoreClipboard: boolean
): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/inject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, restoreClipboard }),
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function subscribeBridgeEvents(
  port: number,
  onEvent: (event: BridgeHotkeyEvent) => void,
  onOpen: () => void,
  onError: () => void
): () => void {
  const source = new EventSource(`http://127.0.0.1:${port}/events`);

  source.onopen = () => {
    onOpen();
  };

  source.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as { type?: BridgeHotkeyEvent };
      if (parsed.type) {
        onEvent(parsed.type);
      }
    } catch {
      // Ignore malformed SSE lines
    }
  };

  source.onerror = () => {
    onError();
  };

  return () => {
    source.close();
  };
}
