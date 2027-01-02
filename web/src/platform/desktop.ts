/**
 * Lightweight runtime bridge between Browser Web and Tauri 2 Windows Desktop.
 * Safely no-ops or falls back to standard Web APIs when running in a normal browser.
 */

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

interface MiniWindowGlobals {
  __EA_MINI_WINDOW__?: boolean;
  __EA_MINI_SESSION_ID__?: string | null;
  __TAURI_INTERNALS__?: {
    metadata?: {
      currentWindow?: {
        label?: string;
      };
    };
  };
}

export function isMiniCompanionWindow(): boolean {
  if (typeof window === 'undefined') return false;
  const g = window as unknown as MiniWindowGlobals;
  if (g.__EA_MINI_WINDOW__ === true) return true;
  if (g.__TAURI_INTERNALS__?.metadata?.currentWindow?.label === 'mini') return true;
  if (new URLSearchParams(window.location.search).get('window') === 'mini') return true;
  if (window.location.hash.includes('window=mini')) return true;
  return false;
}

export function getInitialSessionParam(): string | null {
  if (typeof window === 'undefined') return null;
  const g = window as unknown as MiniWindowGlobals;
  if (typeof g.__EA_MINI_SESSION_ID__ === 'string' && g.__EA_MINI_SESSION_ID__.trim()) {
    return g.__EA_MINI_SESSION_ID__.trim();
  }
  return new URLSearchParams(window.location.search).get('session');
}

/**
 * Returns Tauri's native Rust HTTP fetch when running inside the Windows desktop app
 * (eliminating all browser CORS restrictions), falling back to standard fetch on Web.
 */
export function getPlatformFetch(): typeof fetch {
  if (!isTauriRuntime()) {
    return globalThis.fetch.bind(globalThis);
  }

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const { fetch: tauriFetch } = await import('@tauri-apps/plugin-http');
    return tauriFetch(input, init);
  };
}

interface CapacitorBridgeGlobals {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      App?: {
        addListener: (
          eventName: 'backButton',
          cb: (data: { canGoBack?: boolean }) => void
        ) =>
          | Promise<{ remove: () => Promise<void> | void }>
          | { remove: () => Promise<void> | void };
        exitApp: () => Promise<void> | void;
      };
      CapacitorHttp?: {
        request: (opts: {
          url: string;
          method?: string;
          headers?: Record<string, string>;
          data?: unknown;
          connectTimeout?: number;
          readTimeout?: number;
        }) => Promise<{ status: number; data: unknown; headers?: Record<string, string> }>;
      };
    };
  };
}

export function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as CapacitorBridgeGlobals).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * Intercepts the Android hardware/gesture back button via `@capacitor/app`.
 * `onBack` returns `true` when the back action was handled in-app (closing a modal,
 * popping a view, or double-back guard), or `false` to exit the app natively.
 */
export function subscribeAndroidBackButton(onBack: () => boolean): () => void {
  if (typeof window === 'undefined' || !isCapacitorNativeRuntime()) {
    return () => {};
  }
  const appPlugin = (window as unknown as CapacitorBridgeGlobals).Capacitor?.Plugins?.App;
  if (!appPlugin?.addListener) {
    return () => {};
  }

  let disposed = false;
  let removeFn: (() => Promise<void> | void) | null = null;

  const maybeHandle = appPlugin.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      void appPlugin.exitApp?.();
    }
  });

  if (maybeHandle && typeof (maybeHandle as Promise<unknown>).then === 'function') {
    void (maybeHandle as Promise<{ remove: () => Promise<void> | void }>).then((handle) => {
      if (disposed) {
        void handle?.remove?.();
      } else {
        removeFn = handle?.remove?.bind(handle) ?? null;
      }
    });
  } else if (maybeHandle && 'remove' in maybeHandle) {
    removeFn = maybeHandle.remove.bind(maybeHandle);
  }

  return () => {
    disposed = true;
    if (removeFn) {
      void removeFn();
    }
  };
}

/**
 * Search-specific fetch adapter:
 * - Tauri desktop -> Rust HTTP plugin (no CORS)
 * - Android Capacitor -> standard WebView fetch for all CORS-enabled APIs (DeepSeek, Tavily, Bocha,
 *   Wikipedia, OpenAlex) so it shares Chromium's proven network/VPN stack and AbortController timeouts;
 *   only non-CORS RSS feeds (news.google.com) go through CapacitorHttp with strict timeouts.
 * - Web -> standard browser fetch
 */
export function getWebSearchFetch(): typeof fetch {
  if (isTauriRuntime()) {
    return getPlatformFetch();
  }
  const capHttp =
    typeof window !== 'undefined'
      ? (window as unknown as CapacitorBridgeGlobals).Capacitor?.Plugins?.CapacitorHttp
      : undefined;
  const nativeFetch = globalThis.fetch.bind(globalThis);

  if (isCapacitorNativeRuntime() && capHttp?.request) {
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      let needsNativeCorsBypass = false;
      try {
        const host = new URL(url).hostname.toLowerCase();
        needsNativeCorsBypass = host === 'news.google.com';
      } catch {
        needsNativeCorsBypass = false;
      }

      if (!needsNativeCorsBypass) {
        return nativeFetch(input, init);
      }

      const headers: Record<string, string> = {};
      if (init?.headers) {
        new Headers(init.headers).forEach((value, key) => {
          headers[key] = value;
        });
      }
      const timeoutMs = 4800;
      const res = await new Promise<{ status: number; data: unknown }>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error('Native HTTP search timeout'));
        }, timeoutMs);
        capHttp
          .request({
            url,
            method: (init?.method || 'GET').toUpperCase(),
            headers,
            connectTimeout: 4000,
            readTimeout: 4500,
          })
          .then((r) => {
            window.clearTimeout(timer);
            resolve(r);
          })
          .catch((err) => {
            window.clearTimeout(timer);
            reject(err);
          });
      });

      const bodyStr = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
      const safeStatus =
        typeof res.status === 'number' && res.status >= 200 && res.status <= 599 ? res.status : 502;
      return new Response(bodyStr, { status: safeStatus });
    };
  }
  return nativeFetch;
}

export async function setDesktopAlwaysOnTop(pinned: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('set_always_on_top', { pinned });
  return true;
}

/**
 * Toggles the dedicated translucent floating Mini Companion window.
 * Returns true if the mini window was opened, false if it was closed.
 */
export async function toggleDesktopMiniWindow(
  activeSessionId?: string | null
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<boolean>('toggle_mini_window', {
    activeSessionId: activeSessionId ?? null,
  });
}

export async function closeDesktopMiniWindow(): Promise<void> {
  if (!isTauriRuntime()) {
    window.close();
    return;
  }
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('close_mini_window');
}

export async function startCurrentWindowDrag(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().startDragging();
}

export async function setDesktopZoom(mode: 'auto' | 'manual', factor: number): Promise<number> {
  if (!isTauriRuntime()) return 1;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<number>('set_desktop_zoom', { mode, factor });
}

export async function getDesktopZoom(): Promise<number> {
  if (!isTauriRuntime()) return 1;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<number>('get_desktop_zoom');
}

export function subscribeDesktopZoomChanged(onChange: (zoom: number) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let disposed = false;
  let unlistenFn: (() => void) | null = null;
  void import('@tauri-apps/api/event').then(async ({ listen }) => {
    if (disposed) return;
    unlistenFn = await listen<number>('ea-desktop-zoom-changed', (event) => {
      if (typeof event.payload === 'number' && Number.isFinite(event.payload)) {
        onChange(event.payload);
      }
    });
    if (disposed && unlistenFn) {
      unlistenFn();
    }
  });
  return () => {
    disposed = true;
    if (unlistenFn) unlistenFn();
  };
}

const SYNC_CHANNEL_NAME = 'ea-cross-window-sync';
const WINDOW_INSTANCE_ID = `win_${Math.random().toString(36).slice(2, 10)}`;

export async function broadcastCrossWindowSync(): Promise<void> {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ source: WINDOW_INSTANCE_ID, ts: Date.now() });
      ch.close();
    } catch {
      // ignore channel errors
    }
  }
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('broadcast_sync', { sourceWindow: WINDOW_INSTANCE_ID });
    } catch {
      // ignore if outside desktop runtime
    }
  }
}

export function subscribeCrossWindowSync(onSync: () => void): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.onmessage = (event: MessageEvent<{ source?: string }>) => {
        if (event.data?.source !== WINDOW_INSTANCE_ID) {
          onSync();
        }
      };
      cleanups.push(() => ch.close());
    } catch {
      // ignore
    }
  }

  let disposed = false;
  if (isTauriRuntime()) {
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      if (disposed) return;
      const unlisten = await listen<string>('ea-store-sync', (event) => {
        if (event.payload !== WINDOW_INSTANCE_ID) {
          onSync();
        }
      });
      if (disposed) {
        unlisten();
      } else {
        cleanups.push(unlisten);
      }
    });
  }

  const onFocus = () => onSync();
  window.addEventListener('focus', onFocus);
  cleanups.push(() => window.removeEventListener('focus', onFocus));

  return () => {
    disposed = true;
    for (const fn of cleanups) fn();
  };
}

export function subscribeMiniWindowClosed(onClosed: () => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let disposed = false;
  let unlistenFn: (() => void) | null = null;
  void import('@tauri-apps/api/event').then(async ({ listen }) => {
    if (disposed) return;
    unlistenFn = await listen('ea-mini-closed', () => onClosed());
    if (disposed && unlistenFn) {
      unlistenFn();
    }
  });
  return () => {
    disposed = true;
    if (unlistenFn) unlistenFn();
  };
}

export interface OllamaDetectResult {
  ok: boolean;
  models: string[];
  message: string;
}

/**
 * Probes local Ollama (`http://localhost:11434/v1/models`) using the platform HTTP adapter.
 */
export async function detectLocalOllama(lang: 'zh' | 'en' = 'zh'): Promise<OllamaDetectResult> {
  const isEn = lang === 'en';
  try {
    const fetchFn = getPlatformFetch();
    const res = await fetchFn('http://localhost:11434/v1/models', { method: 'GET' });
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        message: isEn ? `Ollama not ready (${res.status})` : `Ollama 未就绪 (${res.status})`,
      };
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (data.data ?? []).map((m) => m.id).filter((id): id is string => Boolean(id));
    if (models.length === 0) {
      return {
        ok: false,
        models: [],
        message: isEn
          ? 'Connected to Ollama, but no models pulled yet (run `ollama pull`).'
          : '已连上 Ollama，但未拉取模型（请先执行 ollama pull）',
      };
    }
    return {
      ok: true,
      models,
      message: isEn
        ? `Detected ${models.length} local model(s); selected ${models[0]}.`
        : `检测到 ${models.length} 个本地模型，已选中 ${models[0]}`,
    };
  } catch {
    return {
      ok: false,
      models: [],
      message: isEn
        ? isTauriRuntime()
          ? 'Local Ollama not detected (make sure Ollama is running).'
          : 'Local Ollama not detected (start Ollama with OLLAMA_ORIGINS=* or use the Desktop app).'
        : isTauriRuntime()
          ? '未检测到本地 Ollama（请确认 Ollama 已启动）'
          : '未检测到本地 Ollama（请启动并配置 OLLAMA_ORIGINS=*，或使用 Windows 桌面端）',
    };
  }
}
