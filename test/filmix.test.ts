import assert from 'node:assert/strict';
import test from 'node:test';
import { filmixStreams, withFilmix } from '../src/source/playback/Filmix';
import type { SourcePlaybackAdapter } from '../src/source/playback/SourcePlaybackAdapter';
import type { FilmInterface } from '../src/type/Film.interface';

const movie = { title: 'Test', year: 2024, hasSeasons: false } as FilmInterface;
const base = { getFilmVoices: async () => [{ id: 'zona' }] } as unknown as SourcePlaybackAdapter;
const track = { link: 'https://nl1.werkecdn.me/[720,480,].mp4', translation: 'Original' };
const post = { id: 3, title: 'Test', year: 2024, player_links: { movie: [track] } };

test('Filmix rights notices are not audio tracks even if they point to MP4 files', async t => {
  const notice = { ...track, translation: 'Заблокировано правообладателем!' };
  assert.deepEqual(filmixStreams(notice), []);
  const blocked = { ...post, id: 85571, player_links: { movie: [notice] } };
  t.mock.method(globalThis, 'fetch', async () => Response.json(blocked));
  const native = withFilmix(base, () => true);
  await assert.rejects(native.getFilmVoices({ ...movie, link: 'https://filmixapp.cyou/post/85571' }), /rights holder/);
  const merged = withFilmix(base, () => true, () => '85571');
  assert.deepEqual(await merged.getFilmVoices(movie), [{ id: 'zona' }]);
});

test('Filmix only allows HTTPS media on known hosts and expands quality templates', () => {
  assert.deepEqual(filmixStreams({ link: 'https://nl1.werkecdn.me.example.com/file.mp4' }), []);
  assert.deepEqual(filmixStreams(track).map(s => s.quality), ['480p', '720p']);
});

test('Filmix and Rezka can be selected before Zona finishes discovery', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string) => Response.json(url.includes('/search?') ? [post] : post));
  let finish!: () => void;
  const slow = new Promise<void>(resolve => { finish = resolve; });
  let received!: () => void;
  const early = new Promise<void>(resolve => { received = resolve; });
  const adapter = withFilmix({ ...base, async getFilmVoices(film, publish) {
    const [voice] = await base.getFilmVoices(film);
    publish?.([{ ...voice, id: 'rezka:1' }]);
    await slow;
    return [voice];
  } }, () => true);
  const ids: string[][] = [];
  const result = adapter.getFilmVoices(movie, tracks => {
    ids.push(tracks.map(v => v.id));
    if (tracks.length === 2) received();
  });
  await early;
  assert.deepEqual(ids, [['rezka:1'], ['rezka:1', 'filmix:3:0']]);
  finish();
  assert.deepEqual((await result).map(v => v.id), ['zona', 'filmix:3:0']);
});

test('Filmix disabled, failure and ambiguous results preserve native voices', async t => {
  let enabled = false;
  const adapter = withFilmix(base, () => enabled);
  const mock = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  assert.deepEqual(await adapter.getFilmVoices(movie), [{ id: 'zona' }]);
  assert.equal(mock.mock.callCount(), 0);
  enabled = true;
  assert.deepEqual(await adapter.getFilmVoices(movie), [{ id: 'zona' }]);
  mock.mock.mockImplementation(async () => Response.json([post, post]));
  assert.deepEqual(await adapter.getFilmVoices(movie), [{ id: 'zona' }]);
  assert.equal(mock.mock.callCount(), 2);
});

test('Filmix discovery shares requests and routes selected movie', async t => {
  const adapter = withFilmix(base, () => true);
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const params = new URL(url).searchParams;
    assert.ok(params.get('user_dev_id'));
    assert.equal(params.get('user_dev_token'), '');
    return Response.json(url.includes('/search?') ? [post] : post);
  });
  const [voices] = await Promise.all([adapter.getFilmVoices(movie), adapter.getFilmVoices(movie)]);
  assert.equal(voices[1].title, 'Original (Filmix)');
  assert.equal((await adapter.getFilmStreamsByVoice(movie, voices[1])).streams.length, 2);
  assert.equal(mock.mock.callCount(), 2);
});

test('Filmix can provide episodes when native playback fails', async t => {
  const adapter = withFilmix({ ...base, getFilmVoices: async () => { throw new Error('offline'); } }, () => true);
  const serial = { ...movie, hasSeasons: true };
  const entry = { ...post, player_links: { playlist: { 2: { Studio: {
    3: { link: 'https://nl1.cdnsqu.com/%s.mp4', qualities: [480] },
  } } } } };
  t.mock.method(globalThis, 'fetch', async (url: string) => Response.json(url.includes('/search?') ? [entry] : entry));
  const [voice] = await adapter.getFilmVoices(serial);
  assert.equal(voice.seasons?.[0].episodes[0].episodeId, '3');
  assert.equal((await adapter.getFilmStreamsByEpisodeId(serial, voice, '2', '3')).streams[0].url,
    'https://nl1.cdnsqu.com/480.mp4');
  await assert.rejects(adapter.getFilmStreamsByEpisodeId(serial, voice, '2', '4'));
});
