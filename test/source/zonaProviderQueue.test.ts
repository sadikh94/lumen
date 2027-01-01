import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  registerZonaProviderBridge, requestZonaStreamsFromProvider, rejectActiveZonaStreamRequest,
  setZonaStreamWebViewReady, setZonaStreamWebViewSender, resolveZonaStreamRequest,
} from '../../src/component/ZonaStreamProvider/ZonaStreamProvider.container';
test('a request waiting for Zona runtime readiness times out instead of hanging forever', async () => {
  const set = globalThis.setTimeout, clear = globalThis.clearTimeout;
  const callbacks = new Map<number, () => void>();
  let id = 0;
  globalThis.setTimeout = ((callback: () => void) => { callbacks.set(++id, callback); return id; }) as typeof set;
  globalThis.clearTimeout = ((timer: number) => { callbacks.delete(timer); }) as typeof clear;
  const unregister = registerZonaProviderBridge();
  try {
    setZonaStreamWebViewReady(false);
    const waiting = requestZonaStreamsFromProvider({ kinopoiskId: 430, episodeKey: null });
    const assertion = assert.rejects(waiting, /did not become available/);
    callbacks.values().next().value!();
    await assertion;
  } finally { unregister(); globalThis.setTimeout = set; globalThis.clearTimeout = clear; }
});
test('failed Zona loader releases the pending selector before the timeout', async () => {
  const unregister = registerZonaProviderBridge();
  try {
    setZonaStreamWebViewReady(false);
    const result = requestZonaStreamsFromProvider({ kinopoiskId: 430, episodeKey: null });
    rejectActiveZonaStreamRequest('loader failed');
    await assert.rejects(result, /loader failed/);
  } finally { unregister(); }
});

test('dispatch clears the waiting timer and native stream result still resolves normally', async () => {
  const set = globalThis.setTimeout, clear = globalThis.clearTimeout;
  const callbacks = new Map<number, () => void>();
  let id = 0, requestId = '';
  globalThis.setTimeout = ((callback: () => void) => { callbacks.set(++id, callback); return id; }) as typeof set;
  globalThis.clearTimeout = ((timer: number) => { callbacks.delete(timer); }) as typeof clear;
  const unregister = registerZonaProviderBridge();
  try {
    setZonaStreamWebViewSender((request) => { requestId = request.requestId; });
    setZonaStreamWebViewReady(true);
    const pending = requestZonaStreamsFromProvider({ kinopoiskId: 430, episodeKey: null });
    assert.equal(callbacks.size, 1, 'only active request timer remains');
    assert.ok(requestId);
    resolveZonaStreamRequest(requestId, []);
    assert.deepEqual(await pending, []);
    assert.equal(callbacks.size, 0);
  } finally { unregister(); globalThis.setTimeout = set; globalThis.clearTimeout = clear; }
});

test('a new request reloads the provider after a readiness timeout', async () => {
  const set = globalThis.setTimeout;
  const clear = globalThis.clearTimeout;
  const callbacks = new Map<number, () => void>();
  let id = 0;
  let requestId = '';
  let reloads = 0;
  globalThis.setTimeout = ((callback: () => void) => {
    const timer = ++id;
    callbacks.set(timer, () => {
      callbacks.delete(timer);
      callback();
    });
    return timer;
  }) as typeof set;
  globalThis.clearTimeout = ((timer: number) => { callbacks.delete(timer); }) as typeof clear;
  const unregister = registerZonaProviderBridge(() => {
    reloads++;
    setZonaStreamWebViewReady(true);
  });
  try {
    setZonaStreamWebViewSender((request) => { requestId = request.requestId; });
    const request = { kinopoiskId: 430, episodeKey: null };
    const waiting = assert.rejects(requestZonaStreamsFromProvider(request), /did not become available/);
    callbacks.values().next().value!();
    await waiting;

    const retry = requestZonaStreamsFromProvider(request);
    assert.equal(reloads, 1);
    resolveZonaStreamRequest(requestId, []);
    await retry;
    assert.equal(callbacks.size, 0);
  } finally {
    unregister();
    globalThis.setTimeout = set;
    globalThis.clearTimeout = clear;
  }
});

test('a stalled first load recovers before the queue deadline', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let requestId = '';
  let reloads = 0;
  const unregister = registerZonaProviderBridge(() => {
    reloads++;
    setZonaStreamWebViewReady(true);
  });
  try {
    setZonaStreamWebViewSender((request) => { requestId = request.requestId; });
    const pending = requestZonaStreamsFromProvider({ kinopoiskId: 430, episodeKey: null });
    context.mock.timers.tick(8_000);
    assert.equal(reloads, 1);
    assert.ok(requestId);
    resolveZonaStreamRequest(requestId, []);
    assert.deepEqual(await pending, []);
    context.mock.timers.tick(30_000);
    assert.equal(reloads, 1);
  } finally {
    unregister();
  }
});

test('a queued movie survives a renderer failure near the previous deadline', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const sent: string[] = [];
  let reloads = 0;
  const unregister = registerZonaProviderBridge(() => { reloads++; });
  try {
    setZonaStreamWebViewSender(request => { sent.push(request.requestId); });
    setZonaStreamWebViewReady(true);
    const first = requestZonaStreamsFromProvider({ kinopoiskId: 1, episodeKey: null });
    const second = requestZonaStreamsFromProvider({ kinopoiskId: 2, episodeKey: null });
    context.mock.timers.tick(29_000);
    setZonaStreamWebViewReady(false);
    rejectActiveZonaStreamRequest('renderer stopped');
    await assert.rejects(first, /renderer stopped/);
    context.mock.timers.tick(2_000);
    setZonaStreamWebViewReady(true);
    resolveZonaStreamRequest(sent[1], []);
    assert.deepEqual(await second, []);
    assert.equal(reloads, 1);
  } finally {
    unregister();
  }
});
