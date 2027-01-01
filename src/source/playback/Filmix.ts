import { matchingOriginalTitles } from '../resolver/titleCandidates';
import type { FilmInterface } from '../../type/Film.interface';
import type { FilmVoiceInterface } from '../../type/FilmVoice.interface';
import type { SourcePlaybackAdapter } from './SourcePlaybackAdapter';

type Track = { link: string; translation?: string; qualities?: number[] };
export type Post = {
  categories?: string[]; countries?: string[]; poster?: string; section?: number;
  kp_rating?: number; imdb_rating?: number; kp_votes?: number; imdb_votes?: number;
  actors?: string[]; directors?: string[]; short_story?: string; relates?: Post[];
  last_episode?: { season?: string; episode?: string }; serial_stats?: { status_text?: string };
  id: number; title: string; original_title?: string; year: number;
  player_links?: { movie?: Track[]; playlist?: Record<string, Record<string, Record<string, Track>>> };
};

const sessionId = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const normalize = (s = '') => s.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const matches = (film: FilmInterface, item: Post) => {
  const original = normalize(film.originalTitle);
  const other = normalize(item.original_title);
  if (item.categories?.length && film.type) {
    const animated = item.categories.some(name => /^(мульт|аниме)/i.test(name));
    if (animated !== ['CARTOON', 'ANIME', 'DONGHUA'].includes(film.type)) return false;
    if (item.categories.includes('Аниме') && film.type === 'CARTOON') return false;
  }
  return Number(item.year) === Number(film.year) && (original && other
    ? original === other || matchingOriginalTitles(film.originalTitle!, item.original_title!)
    : normalize(film.title) === normalize(item.title));
};

export async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const query = 'app_lang=ru_RU&user_dev_apk=2.5&user_dev_name=Lumen&user_dev_os='
    + (typeof document === 'undefined' ? 'Android' : 'Windows')
    + '&user_dev_token=&user_dev_vendor=Lumen&user_dev_id=' + sessionId;
  const response = await fetch('http://filmixapp.cyou/api/v2/' + path + (path.includes('?') ? '&' : '?') + query,
    { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('Filmix HTTP ' + response.status);
  return response.json();
}

const blocked = (label?: string) => /(?:заблокирован|заблокован|blocked).{0,32}(?:правообладател|правовласник|rights? holder|copyright)/i.test(label ?? '');
function rightsBlocked(post: Post) {
  const links = post.player_links;
  return links?.movie?.some(track => blocked(track.translation))
    || Object.values(links?.playlist ?? {}).some(season => Object.entries(season)
      .some(([name, episodes]) => blocked(name) || Object.values(episodes).some(track => blocked(track.translation))));
}

export function filmixStreams(track?: Track) {
  if (blocked(track?.translation)) return [];
  if (!track?.link || !/^https:\/\/[\w-]+\.(cdnsqu\.com|werkecdn\.me)\//i.test(track.link)) return [];
  const template = /%s|\[([\d,]+)\]/;
  const match = track.link.match(template);
  if (!match) return [{ url: track.link, quality: 'auto' }];
  const values = match[1]?.split(',') ?? track.qualities ?? [];
  return [...new Set(values.map(Number))].filter(q => q >= 144 && q <= 4320 && Number.isInteger(q))
    .sort((a, b) => a - b).map(q => ({ quality: q + 'p', url: track.link.replace(template, String(q)) }));
}

export function voices(post: Post, serial: boolean) {
  const result = new Map<string, FilmVoiceInterface>();
  const add = (key: string, name: string) => {
    const id = 'filmix:' + post.id + ':' + key;
    const voice: FilmVoiceInterface = { id, identifier: id, title: name + ' (Filmix)',
      isCamrip: '0', isDirector: '0', isAds: '0', isPremium: false, isActive: false };
    result.set(key, voice);
    return voice;
  };
  if (!serial) {
    post.player_links?.movie?.forEach((track, index) => {
      if (filmixStreams(track).length) add(String(index), track.translation || '№' + (index + 1));
    });
  } else {
    for (const [seasonId, tracks] of Object.entries(post.player_links?.playlist ?? {})) {
      if (!/^\d+$/.test(seasonId)) continue;
      for (const [name, items] of Object.entries(tracks)) {
        if (blocked(name)) continue;
        const episodes = Object.entries(items).filter(([id, track]) => /^\d+$/.test(id) && filmixStreams(track).length)
          .map(([episodeId]) => ({ episodeId, name: episodeId }));
        if (!episodes.length) continue;
        const voice = result.get(name) ?? add(name, name);
        (voice.seasons ??= []).push({ seasonId, name: seasonId, episodes });
      }
    }
  }
  return [...result.values()];
}

const posts = new Map<string, { until: number; value: Promise<Post> }>();
export function loadFilmixPost(id: string) {
  if (!/^\d+$/.test(id)) throw new Error('Invalid Filmix ID');
  const cached = posts.get(id);
  if (cached && cached.until > Date.now()) return cached.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const value = request<Post>('post/' + id, controller.signal).then(item => {
    if (String(item.id) !== id || typeof item.title !== 'string') throw new Error('Invalid Filmix response');
    return item;
  }).finally(() => clearTimeout(timer));
  if (posts.size >= 48) posts.delete(posts.keys().next().value!);
  posts.set(id, { until: Date.now() + 60000, value });
  void value.catch(() => { if (posts.get(id)?.value === value) posts.delete(id); });
  return value;
}

export function withFilmix(base: SourcePlaybackAdapter, enabled: () => boolean,
  registered?: (link: string) => string | undefined): SourcePlaybackAdapter {
  const cache = new Map<string, { until: number; value: Promise<Post> }>();
  const load = (film: FilmInterface) => {
    if (!enabled()) throw new Error('Filmix unavailable');
    const native = film.link?.match(/^https:\/\/filmixapp\.cyou\/post\/(\d+)$/)?.[1];
    if (native) return loadFilmixPost(native);
    const known = registered?.(film.link);
    if (known) return loadFilmixPost(known).then(post => {
      if (film.year && !matches(film, post)) throw new Error('Filmix mismatch');
      return post;
    });
    const key = JSON.stringify([film.link, film.title, film.originalTitle, film.year, film.hasSeasons]);
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const value = (async () => {
      const search = async (title: string) => {
        const rows = await request<Post[]>('search?story=' + encodeURIComponent(title), controller.signal);
        return rows.filter(row => matches(film, row));
      };
      let candidates = await search(film.title);
      const original = film.originalTitle?.split(/\s+[\/|]\s+/)[0]?.trim();
      if (!candidates.length && original && normalize(original) !== normalize(film.title)) {
        candidates = await search(original);
      }
      if (candidates.length !== 1 || !/^\d+$/.test(String(candidates[0].id))) throw new Error('No unique Filmix match');
      const post = await request<Post>('post/' + candidates[0].id, controller.signal);
      if (!matches(film, post) || String(post.id) !== String(candidates[0].id)) throw new Error('Filmix mismatch');
      return post;
    })().finally(() => clearTimeout(timer));
    if (cache.size >= 12) cache.delete(cache.keys().next().value!);
    cache.set(key, { until: Date.now() + 60000, value });
    void value.catch(() => { if (cache.get(key)?.value === value) cache.delete(key); });
    return value;
  };
  const video = async (film: FilmInterface, voice: FilmVoiceInterface, season?: string, episode?: string) => {
    const post = await load(film);
    const key = voice.id.slice(('filmix:' + post.id + ':').length);
    const current = voices(post, film.hasSeasons).find(v => v.id === voice.id && v.title === voice.title);
    const streams = current && filmixStreams(season && episode
      ? post.player_links?.playlist?.[season]?.[key]?.[episode] : post.player_links?.movie?.[Number(key)]);
    if (!streams?.length) throw new Error('Filmix stream unavailable');
    return { streams, directPlayback: true };
  };
  return {
    source: base.source,
    async getFilmVoices(film, onProgress) {
      if (!enabled()) return base.getFilmVoices(film, onProgress);
      if (film.link?.startsWith('https://filmixapp.cyou/post/')) {
        const post = await load(film);
        const result = voices(post, film.hasSeasons);
        if (!result.length) throw new Error(rightsBlocked(post) ? 'Filmix: blocked by the rights holder.' : 'Filmix: no playable tracks');
        return result;
      }
      if ((!film.year || !film.title) && !registered?.(film.link)) return base.getFilmVoices(film, onProgress);
      let main: FilmVoiceInterface[] = [];
      let extra: FilmVoiceInterface[] = [];
      let restricted = false;
      const combined = () => enabled() ? [...main, ...extra] : main;
      const publish = (tracks: FilmVoiceInterface[]) => {
        main = tracks;
        if (main.length) onProgress?.(combined());
      };
      const [primary, secondary] = await Promise.allSettled([
        base.getFilmVoices(film, publish).then(publish),
        load(film).then(post => {
          extra = voices(post, film.hasSeasons);
          restricted = !extra.length && !!rightsBlocked(post);
          if (extra.length && enabled()) onProgress?.(combined());
        }),
      ]);
      const result = combined();
      if (!result.length && restricted) throw new Error('Filmix: blocked by the rights holder.');
      if (!result.length && primary.status === 'rejected') throw primary.reason;
      if (!result.length && secondary.status === 'rejected' && !film.voices?.length && film.link) {
        throw new Error('No playable voices found');
      }
      return result;
    },
    async getFilmSeasons(film, voice) {
      if (!voice.id.startsWith('filmix:')) return base.getFilmSeasons(film, voice);
      const current = voices(await load(film), true).find(v => v.id === voice.id);
      if (!current) throw new Error('Filmix episodes unavailable');
      return { ...voice, seasons: current.seasons };
    },
    getFilmStreamsByVoice: (film, voice) => voice.id.startsWith('filmix:')
      ? video(film, voice) : base.getFilmStreamsByVoice(film, voice),
    getFilmStreamsByEpisodeId: (film, voice, season, episode) => voice.id.startsWith('filmix:')
      ? video(film, voice, season, episode) : base.getFilmStreamsByEpisodeId(film, voice, season, episode),
  };
}
