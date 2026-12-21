/**
 * Server addresses. Defaults to https://funprintingstore.vercel.app while
 * https://funprinting.store is inactive/parked, with automatic failover across
 * https://fun-printing.vercel.app and https://www.funprinting.store.
 * Override for staging or local development with EXPO_PUBLIC_WEB_URL / EXPO_PUBLIC_WSS_URL.
 */
const trim = (u: string) => u.trim().replace(/\/+$/, '');

const DEFAULT_WEB_URLS = [
  'https://funprintingstore.vercel.app',
  'https://fun-printing.vercel.app',
  'https://www.funprinting.store',
];

const GATEWAY_DOWN_STATUSES = new Set([521, 522, 523, 525, 526, 530]);

function isJsonResponse(res: Response): boolean {
  const ct = res.headers?.get?.('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

function isWrongHostResponse(res: Response): boolean {
  if (GATEWAY_DOWN_STATUSES.has(res.status)) return true;
  // Parked/wrong origin servers (e.g. nginx 404 HTML) don't return JSON API responses
  if (!isJsonResponse(res) && (res.status === 404 || res.status >= 500)) return true;
  return false;
}

function buildWebUrls(): string[] {
  const listEnv = (process.env.EXPO_PUBLIC_WEB_URLS || '')
    .split(',')
    .map(trim)
    .filter(Boolean);
  if (listEnv.length) return Array.from(new Set(listEnv));
  if (process.env.EXPO_PUBLIC_WEB_URL) return [trim(process.env.EXPO_PUBLIC_WEB_URL)];
  return [...DEFAULT_WEB_URLS];
}

export const WEB_URLS = buildWebUrls();
export const WEB_URL = WEB_URLS[0];
export const WSS_URL = trim(process.env.EXPO_PUBLIC_WSS_URL || 'https://funprinting-wss.onrender.com');
export const RELEASES_URL = 'https://api.github.com/repos/FunPrinting/partner-mobile/releases/latest';

let activeWebUrl = WEB_URL;

export function getActiveWebUrl(): string {
  return activeWebUrl;
}

export function setActiveWebUrl(url: string): void {
  const clean = trim(url);
  if (WEB_URLS.includes(clean)) activeWebUrl = clean;
}

function orderedCandidates(): string[] {
  return [activeWebUrl, ...WEB_URLS.filter((u) => u !== activeWebUrl)];
}

export async function fetchWeb(
  path: string,
  init: RequestInit & { timeoutMs?: number; fetchImpl?: typeof fetch } = {}
): Promise<Response> {
  const { timeoutMs = 20_000, fetchImpl = globalThis.fetch, ...reqInit } = init;
  const candidates = orderedCandidates();
  let lastErr: unknown;
  let lastRes: Response | undefined;

  for (let i = 0; i < candidates.length; i++) {
    const base = candidates[i];
    try {
      const res = await fetchImpl(`${base}${path}`, {
        ...reqInit,
        signal: reqInit.signal || AbortSignal.timeout(timeoutMs),
      });
      if (isWrongHostResponse(res) && i < candidates.length - 1) {
        lastRes = res;
        continue;
      }
      activeWebUrl = base;
      return res;
    } catch (err) {
      if (reqInit.signal?.aborted) throw err;
      lastErr = err;
    }
  }
  if (lastRes) return lastRes;
  throw lastErr;
}

export async function resolveReachableWebUrl(timeoutMs = 4_000, fetchImpl: typeof fetch = globalThis.fetch): Promise<string> {
  for (const base of orderedCandidates()) {
    try {
      const res = await fetchImpl(`${base}/api/pricing`, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok && isJsonResponse(res)) {
        activeWebUrl = base;
        return base;
      }
    } catch {
      // try next domain
    }
  }
  return activeWebUrl;
}
