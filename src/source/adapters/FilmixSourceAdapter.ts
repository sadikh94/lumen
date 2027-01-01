import type { FilmCardInterface } from '../../type/FilmCard.interface';
import type { FilmInterface } from '../../type/Film.interface';
import { FilmType } from '../../type/FilmType.type';
import { ContentSource } from '../types/ContentSource';
import type { SourceAdapter } from '../types/SourceAdapter';
import { createUnifiedFilmId, UnifiedFilm } from '../types/UnifiedFilm';
import { Post, request, voices, loadFilmixPost } from '../playback/Filmix';

const source = ContentSource.FILMIX;
const root = 'https://filmixapp.cyou';
const rows = new Map<string, Post>();
const strings = (value?: string[]) => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
const nativeId = (link: string) => link.match(/^(?:https:\/\/filmixapp\.cyou\/post\/|FILMIX:)?(\d+)$/)?.[1];
const titleType = (item: Post) => {
  const categories = strings(item.categories);
  if (categories.includes('Аниме')) return strings(item.countries).includes('Китай') ? FilmType.DONGHUA : FilmType.ANIME;
  if (item.section === 93 || categories.some(c => /^мульт/i.test(c))) return FilmType.CARTOON;
  if (categories.some(c => /^(ТВ-шоу|Телешоу|Передачи)$/i.test(c))) return FilmType.TV_SHOW;
  return Number(item.section) === 7 || categories.includes('Сериалы') || item.last_episode?.season
    || Object.keys(item.player_links?.playlist ?? {}).length ? FilmType.SERIES : FilmType.FILM;
};
const ratings = (item: Post) => ({
  imdb: Number(item.imdb_rating) || undefined, kinopoisk: Number(item.kp_rating) || undefined,
});
const card = (item: Post): FilmCardInterface => {
  const id = String(item.id);
  const link = root + '/post/' + id;
  const type = titleType(item);
  const ep = item.last_episode;
  const isEpisodic = type === FilmType.SERIES || !!ep?.season || !!Object.keys(item.player_links?.playlist ?? {}).length;
  return {
    id: 'FILMIX:' + id, link, type, title: item.title, originalTitle: item.original_title || undefined,
    poster: /^https?:\/\/thumbs\.filmixapp\.cyou\/posters\//i.test(item.poster ?? '') ? item.poster! : '',
    subtitle: [item.year, ...strings(item.countries).slice(0, 2), ...strings(item.categories).slice(0, 2)].filter(Boolean).join(', '),
    isEpisodic, isPendingRelease: strings(item.categories).includes('Трейлеры'),
    info: isEpisodic ? [ep?.season && ep.episode ? ep.season + ' сезон ' + ep.episode + ' серия' : '',
      item.serial_stats?.status_text].filter(Boolean).join(' ') || undefined : undefined,
    ratings: ratings(item), ratingSourceType: source, ratingFilmId: id,
    sources: [{ source, link, nativeId: id, externalIds: [] }],
  };
};
function normalize(input: FilmCardInterface): UnifiedFilm {
  const year = Number(input.subtitle.match(/\b(?:18|19|20)\d{2}\b/)?.[0]) || undefined;
  const id = createUnifiedFilmId([], input.originalTitle, input.title, year, input.type, input.link);
  return { ...input, year, id, sources: [{ source, link: input.link, nativeId: nativeId(input.link), externalIds: [] }] };
}
function details(item: Post): FilmInterface {
  const c = card(item);
  const list = (values?: string[]) => strings(values).map(name => ({ name, link: '' }));
  const people = (values?: string[]) => strings(values).map(name => ({ name, photo: '' }));
  const tracks = voices(item, !!c.isEpisodic);
  return {
    ...c, year: Number(item.year) || undefined, seriesInfo: c.info, description: item.short_story,
    countries: list(item.countries), genres: list(item.categories), actors: people(item.actors),
    directors: people(item.directors).map(person => ({ ...person, isDirector: true })),
    related: Array.isArray(item.relates) ? item.relates.filter(valid).map(card) : [],
    ratings: [
      { name: 'IMDb', text: 'IMDb', rating: Number(item.imdb_rating), votes: Number(item.imdb_votes) || undefined },
      { name: 'Кинопоиск', text: 'Кинопоиск', rating: Number(item.kp_rating), votes: Number(item.kp_votes) || undefined },
    ].filter(r => r.rating > 0 && r.rating <= 10),
    hasSeasons: !!c.isEpisodic, hasVoices: true, voices: tracks,
  };
}
const valid = (row: Post) => /^\d+$/.test(String(row?.id)) && typeof row.title === 'string' && !!row.title.trim();
const catalogs = new Map<string, { until: number; result: Promise<Post[]> }>();
function catalog(path: string) {
  const hit = catalogs.get(path);
  if (hit && hit.until > Date.now()) return hit.result;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  const result = request<Post[]>(path, controller.signal).then(items => {
    if (!Array.isArray(items)) throw new Error('Invalid Filmix catalog');
    return items;
  }).finally(() => clearTimeout(timer));
  if (path.startsWith('catalog')) {
    if (catalogs.size >= 12) catalogs.delete(catalogs.keys().next().value!);
    catalogs.set(path, { result, until: Date.now() + 60000 });
    void result.catch(() => { if (catalogs.get(path)?.result === result) catalogs.delete(path); });
  }
  return result;
}
async function list(path: string, page: number, type?: FilmType) {
  const result = await catalog(path);
  const films = result.filter(valid).map(item => {
    const c = card(item);
    if (rows.size >= 600) rows.delete(rows.keys().next().value!);
    rows.set(c.link, item);
    return c;
  }).filter(c => !type || c.type === type);
  return { films, totalPages: path.startsWith('catalog') && result.length >= 50 ? page + 1 : page };
}
export const filmixFilterData = (link: string) => {
  const row = rows.get(link);
  return row && details(row);
};
const FilmixSourceAdapter: SourceAdapter = {
  source, name: 'Filmix',
  async search(query, page) {
    if (page !== 1 || !query.trim()) return { films: [], totalPages: 1 };
    return list('search?story=' + encodeURIComponent(query.trim()), 1);
  },
  async getFilms(link, page) {
    const type = link.includes('genre-multfilm') ? FilmType.CARTOON : link.endsWith('/movies') ? FilmType.FILM
      : link.endsWith('/tvseries') ? FilmType.SERIES : undefined;
    const order = link.includes('popular') ? 'rating' : 'date';
    return list('catalog?orderby=' + order + '&orderdir=desc&page=' + page, page, type);
  },
  async getFilm(link) {
    const id = nativeId(link);
    return id ? details(await loadFilmixPost(id)) : null;
  },
  async getFilmRatings(key) {
    const id = nativeId(key);
    return id ? ratings(await loadFilmixPost(id)) : {};
  },
  normalizeFilmCard: normalize,
  normalizeFilm(film) {
    return normalize({ ...film, subtitle: String(film.year ?? ''), info: film.seriesInfo,
      ratings: { imdb: film.ratings?.find(r => r.name === 'IMDb')?.rating,
        kinopoisk: film.ratings?.find(r => r.name === 'Кинопоиск')?.rating } });
  },
  getExternalIds: () => [],
};
export default FilmixSourceAdapter;
