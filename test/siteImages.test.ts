import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveSiteImage, siteImageRoute } from '../src/util/Film/siteImages';

const poster = 'https://static.hdrezka.ac/i/a%20b.jpg?q=10#tile';
const api = { getProvider: () => 'https://mirror.test:8443/home' };
const mirror = 'https://mirror.test:8443/i/a%20b.jpg?q=10#tile';

test('only static Rezka images use the current mirror origin', () => {
  assert.equal(resolveSiteImage(poster, api, true), mirror);
  assert.equal(resolveSiteImage('http://statichdrezka.ac/i.png', api, true), 'https://mirror.test:8443/i.png');
  for (const url of ['file:///poster.jpg', 'https://static.example.org/rezka.png', 'https://cdn.test/frame.jpg',
    'https://static.hdrezka.ac@other.test/img.jpg', 'data:image/png;base64,abc', '']) {
    assert.equal(resolveSiteImage(url, api, true), url);
  }
  assert.equal(resolveSiteImage(poster, { getProvider: () => 'bad' }, true), poster);
});

test('a failed or unresolved retry does not change preference, a working fallback does', () => {
  const route = siteImageRoute(poster, api, false)!;
  assert.equal(route.primary, poster);
  assert.equal(route.fallback, mirror);
  assert.equal(resolveSiteImage(poster, api, false), poster);
  route.rememberFallback();
  assert.equal(resolveSiteImage(poster, api, false), mirror);
  const reversed = siteImageRoute(poster, api, false)!;
  assert.equal(reversed.fallback, poster);
  reversed.rememberFallback();
  assert.equal(resolveSiteImage(poster, api, false), poster);
});

test('late fallback results cannot override a changed setting or provider', () => {
  const old = siteImageRoute(poster, api, true)!;
  old.rememberFallback();
  assert.equal(resolveSiteImage(poster, api, true), poster);
  assert.equal(resolveSiteImage(poster, api, false), poster);
  assert.equal(resolveSiteImage(poster, api, true), mirror);
  old.rememberFallback();
  assert.equal(resolveSiteImage(poster, api, true), mirror);
  siteImageRoute(poster, api, true)!.rememberFallback();
  assert.equal(resolveSiteImage(poster, { getProvider: () => 'https://new.test' }, true),
    'https://new.test/i/a%20b.jpg?q=10#tile');
});
