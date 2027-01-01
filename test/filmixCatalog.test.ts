import test from 'node:test';
import assert from 'node:assert/strict';
import filmix from '../src/source/adapters/FilmixSourceAdapter';
import { ContentSource } from '../src/source/types/ContentSource';
import { sourceForLink, setSourceSelection } from '../src/source/types/SourceSelection';
import { SourceResolver } from '../src/source/resolver/SourceResolver';
import { createUnifiedSearchService } from '../src/source/search/UnifiedSearchService';
import { getRegisteredUnifiedFilm } from '../src/source/search/UnifiedFilmRegistry';
import { withFilmix } from '../src/source/playback/Filmix';
import type { SourcePlaybackAdapter } from '../src/source/playback/SourcePlaybackAdapter';
import type { SourceAdapter } from '../src/source/types/SourceAdapter';

const row = { id: 901, title: 'Example', year: 2024, section: 0, original_title: 'Example',
  poster: 'http://thumbs.filmixapp.cyou/posters/thumb.jpg', categories: ['Комедия'] };
const post = { ...row, imdb_rating: 7.5, kp_rating: 8, player_links: { movie: [
  { translation: 'Studio', link: 'https://nl1.cdnsqu.com/[480,720,].mp4' },
] } };
const service = (sources: SourceAdapter[]) => createUnifiedSearchService(sources, new SourceResolver(sources));

test('standalone Filmix search, ratings and direct playback share the native post', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async (url: string) => Response.json(url.includes('/search?') ? [row] : post));
  const unavailable = { ...filmix, source: ContentSource.ZONA, search: async () => { throw new Error('offline'); } };
  const result = await service([unavailable, filmix]).search('Example', 1);
  const [card] = result.films;
  assert.equal(sourceForLink(card.link), ContentSource.FILMIX);
  assert.equal(card.ratingFilmId, '901');
  const film = (await filmix.getFilm(card.link))!;
  assert.equal(film.ratings?.length, 2);
  const player = withFilmix({ source: ContentSource.FILMIX } as SourcePlaybackAdapter, () => true);
  const [voice] = await player.getFilmVoices(film);
  const video = await player.getFilmStreamsByVoice(film, voice);
  assert.equal(video.directPlayback, true);
  assert.equal(video.streams.at(-1)?.quality, '720p');
  assert.equal(mock.mock.callCount(), 2);
});

test('unified Filmix card keeps both higher-priority links and separates different releases', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([row, { ...row, id: 902, year: 2018 },
    { ...row, id: 903, section: 7 }]));
  const other = (source: ContentSource, link: string): SourceAdapter => ({
    ...filmix, source,
    search: async () => ({ totalPages: 1, films: [{ id: '42', title: 'Example', originalTitle: 'Example',
      type: 'FILM' as const, subtitle: '2024', poster: '', link }] }),
    normalizeFilmCard: card => ({ ...filmix.normalizeFilmCard(card),
      sources: [{ source, link, nativeId: '42', externalIds: [] }] }),
  } as SourceAdapter);
  const zona = other(ContentSource.ZONA, 'https://w1.zona.im/movies/example');
  const rezka = other(ContentSource.REZKA, 'https://rezka.ag/42-example');
  const result = await service([filmix, rezka, zona]).search('Example', 1);
  assert.equal(result.films.length, 3);
  const main = result.films.find(item => item.link === 'https://w1.zona.im/movies/example')!;
  assert.equal(main.sources?.length, 3);
  assert.equal(main.poster, row.poster);
  assert.equal(getRegisteredUnifiedFilm(main.link)?.sources.find(s => s.source === ContentSource.FILMIX)?.nativeId, '901');
  const second = await service([filmix, rezka]).search('Example', 1);
  assert.ok(second.films.some(item => item.link === 'https://rezka.ag/42-example' && item.sources?.length === 2));
});

test('disabled Filmix never queries the catalog and text search does not repeat page one', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json([row]));
  setSourceSelection(() => [ContentSource.ZONA]);
  try {
    assert.equal((await service([filmix]).search('Example', 1)).films.length, 0);
    assert.equal((await filmix.search('Example', 2)).films.length, 0);
    assert.equal(mock.mock.callCount(), 0);
  } finally { setSourceSelection(() => Object.values(ContentSource)); }
});
