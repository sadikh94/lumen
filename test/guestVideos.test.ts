import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

test('guest playback uses an isolated session and leaves account operations signed in', async () => {
  const native = Module as unknown as { _load: (...args: unknown[]) => unknown };
  const original = native._load;
  const originalFetch = global.fetch;
  const config = { guestVideos: true };
  const storage = new Map();
  const mocks: Record<string, unknown> = {
    'expo-device': {},
    'i18n/translate': { t: (key: string) => key },
    'Store/Notification.store': {},
    'Context/ConfigContext': { getGlobalConfig: () => config },
    'Util/Anubis': { isAnubisChallenge: () => false },
    'Util/Cloudflare': {
      getClearanceUserAgent: () => null, isSolvingCloudflare: () => false, isCloudflareChallenge: () => false,
    },
    'Util/Storage': { storage: {
      getCookiesStorage: () => ({ load: storage.get.bind(storage), save: storage.set.bind(storage) }),
      getConfigStorage: () => ({ load: () => ({ provider: 'https://guest.test' }) }),
    } },
  };
  native._load = function(request, ...args) {
    return mocks[String(request)] ?? original.call(this, request, ...args);
  };
  const calls: { url: string; headers: Headers }[] = [];
  global.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, headers: new Headers(init?.headers) });
    return new Response('{"success":false,"message":"premium required"}', {
      headers: url.startsWith('https://guest.test') ? { 'Set-Cookie': 'session=guest' } : {},
    });
  };
  try {
    const { default: api } = await import('../src/api/RezkaApi');
    const { cookiesManager } = await import('../src/util/Cookies');
    for (const host of ['guest.test', 'hdrzk.org']) {
      cookiesManager.set(host, {
        dle_password: { name: 'dle_password', value: 'account' },
        cf_clearance: { name: 'cf_clearance', value: 'clearance' },
      });
    }
    await api.validateGuest();
    assert.equal(calls[0].url, 'https://guest.test');
    assert.equal(calls[0].headers.get('Cookie'), 'cf_clearance=clearance');
    assert.equal(calls[0].headers.has('X-Hdrezka-Android-App'), false);
    assert.match(api.getHeaders(true).Cookie, /session=guest/);
    assert.doesNotMatch(api.getHeaders(true).Cookie, /account/);
    assert.equal(storage.get('guest.test').session, undefined);

    await assert.rejects(api.getFilmStreamsByVoice({ id: '1' } as never, { id: '2' } as never), /premium required/);
    assert.match(calls[1].url, /^https:\/\/guest\.test\/ajax\/get_cdn_series/);
    assert.doesNotMatch(calls[1].headers.get('Cookie')!, /account/);
    await api.postRequest('/ajax/send_save');
    assert.match(calls[2].headers.get('Cookie')!, /dle_password=account/);
    assert.equal(calls[2].headers.get('X-Hdrezka-Android-App'), '1');
    assert.equal(api.isSignedIn(), true);
    let attempts = 0;
    global.fetch = async () => ++attempts === 1
      ? new Response('gateway', { status: 504, statusText: 'Gateway Timeout' })
      : new Response('recovered');
    assert.equal(await api.postRequest('/ajax/get_cdn_series', { action: 'get_stream' }), 'recovered');
    assert.equal(attempts, 2);
    for (const path of ['/ajax/send_save', '/ajax/get_cdn_series']) {
      attempts = 0;
      await assert.rejects(api.postRequest(path, { action: 'save' }), /504/);
      assert.equal(attempts, 1);
    }
    let requested = '';
    global.fetch = async input => { requested = String(input); return new Response('ok'); };
    await api.getRequest('https://previous.test/films/42.html?season=2&episode=1', {}, { video: true });
    assert.equal(requested, 'https://guest.test/films/42.html?season=2&episode=1');
    const probes: string[] = [];
    global.fetch = async (input, init) => {
      probes.push(String(input));
      assert.equal(new Headers(init?.headers).has('X-Hdrezka-Android-App'), false);
      return String(input).endsWith('/new')
        ? new Response('<div class="b-content__inline_item"></div>')
        : new Response('temporary failure', { status: 500 });
    };
    await api.validateUrl('https://mirror.test/', false, true);
    assert.deepEqual(probes, ['https://mirror.test', 'https://mirror.test', 'https://mirror.test/new']);
    global.fetch = async () => new Response('too many requests', { status: 429 });
    await assert.rejects(api.validateUrl('https://mirror.test', false, true), /429/);
    await assert.rejects(api.validateUrl('file:///invalid'), /Invalid URL/);
    const request = api.getRequest;
    try {
      api.getRequest = async (_url, _params, options) => {
        if (!options?.video) throw new Error('HTTP 500: Internal Server Error');
        return '<div class="b-post__title"><h1>Example</h1></div><div class="b-translator__item active" data-translator_id="3" title="Studio"></div>';
      };
      const film = await api.getFilm('https://hdrzk.org/films/drama/1-example.html');
      assert.equal(film.voices[0]?.id, '3');
    } finally {
      api.getRequest = request;
    }
    config.guestVideos = false;
    assert.match(api.getHeaders(true).Cookie, /dle_password=account/);
  } finally {
    native._load = original;
    global.fetch = originalFetch;
  }
});
