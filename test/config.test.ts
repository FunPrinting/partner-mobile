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

test('WEB_URLS keeps funprinting.store primary with Vercel domains as fallbacks', () => {
  assert.equal(WEB_URL, 'https://www.funprinting.store');
  assert.deepEqual(WEB_URLS, [
    'https://www.funprinting.store',
    'https://funprintingstore.vercel.app',
    'https://fun-printing.vercel.app',
  ]);
});

test('fetchWeb fails over on network error and updates active URL', async () => {
  const calls: string[] = [];
  const res = await fetchWeb('/api/partner/v1/jobs', {
    fetchImpl: (async (url: RequestInfo | URL) => {
      const s = String(url);
      calls.push(s);
      if (s.startsWith('https://www.funprinting.store')) {
        throw new TypeError('network down');
      }
      if (s.startsWith('https://funprintingstore.vercel.app')) {
        return new Response('', { status: 522 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(res.status, 200);
  assert.deepEqual(calls, [
    'https://www.funprinting.store/api/partner/v1/jobs',
    'https://funprintingstore.vercel.app/api/partner/v1/jobs',
    'https://fun-printing.vercel.app/api/partner/v1/jobs',
  ]);
  assert.equal(getActiveWebUrl(), 'https://fun-printing.vercel.app');
});

test('resolveReachableWebUrl returns first healthy host without retrying 401/200', async () => {
  const active = await resolveReachableWebUrl(500, (async (url: RequestInfo | URL) => {
    const s = String(url);
    if (s.startsWith('https://www.funprinting.store')) throw new Error('dns fail');
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch);

  assert.equal(active, 'https://funprintingstore.vercel.app');
  assert.equal(getActiveWebUrl(), 'https://funprintingstore.vercel.app');
});
