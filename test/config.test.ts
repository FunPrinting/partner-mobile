import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEB_URL,
  WEB_URLS,
  fetchWeb,
  getActiveWebUrl,
  resolveReachableWebUrl,
  setActiveWebUrl,
} from '../src/lib/config.ts';

beforeEach(() => {
  setActiveWebUrl(WEB_URL);
});

test('WEB_URLS defaults to funprintingstore.vercel.app first with fallbacks', () => {
  assert.equal(WEB_URL, 'https://funprintingstore.vercel.app');
  assert.deepEqual(WEB_URLS, [
    'https://funprintingstore.vercel.app',
    'https://fun-printing.vercel.app',
    'https://www.funprinting.store',
  ]);
});

test('fetchWeb fails over on network error and non-JSON 404 (e.g. parked domain nginx) and updates active URL', async () => {
  const calls: string[] = [];
  const res = await fetchWeb('/api/partner/device-auth/token', {
    fetchImpl: (async (url: RequestInfo | URL) => {
      const s = String(url);
      calls.push(s);
      if (s.startsWith('https://funprintingstore.vercel.app')) {
        throw new TypeError('network down');
      }
      if (s.startsWith('https://fun-printing.vercel.app')) {
        return new Response('<html>404 Not Found</html>', {
          status: 404,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(res.status, 200);
  assert.deepEqual(calls, [
    'https://funprintingstore.vercel.app/api/partner/device-auth/token',
    'https://fun-printing.vercel.app/api/partner/device-auth/token',
    'https://www.funprinting.store/api/partner/device-auth/token',
  ]);
  assert.equal(getActiveWebUrl(), 'https://www.funprinting.store');
});

test('fetchWeb does not fail over on JSON API error responses like 401 or 400', async () => {
  const calls: string[] = [];
  const res = await fetchWeb('/api/partner/v1/jobs', {
    fetchImpl: (async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch,
  });
  assert.equal(res.status, 401);
  assert.deepEqual(calls, ['https://funprintingstore.vercel.app/api/partner/v1/jobs']);
});

test('resolveReachableWebUrl skips non-JSON 404 responses and picks healthy JSON host', async () => {
  const active = await resolveReachableWebUrl(500, (async (url: RequestInfo | URL) => {
    const s = String(url);
    if (s.startsWith('https://funprintingstore.vercel.app')) {
      return new Response('<html>404</html>', { status: 404, headers: { 'content-type': 'text/html' } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch);

  assert.equal(active, 'https://fun-printing.vercel.app');
  assert.equal(getActiveWebUrl(), 'https://fun-printing.vercel.app');
});
