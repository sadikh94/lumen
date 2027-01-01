import FilmixSourceAdapter from './adapters/FilmixSourceAdapter';
import { getRegisteredUnifiedFilm } from './search/UnifiedFilmRegistry';
import { ContentSource } from './types/ContentSource';
import { withFilmix } from './playback/Filmix';
import RezkaApi from 'Api/RezkaApi';
import { getGlobalConfig } from 'Context/ConfigContext';
import { setSourceSelection } from './types/SourceSelection';

const filmixEnabled = () => getGlobalConfig().filmixEnabled;
const filmixId = (link: string) => getRegisteredUnifiedFilm(link)?.sources.find(s => s.source === ContentSource.FILMIX)?.nativeId;
setSourceSelection(() => filmixEnabled() ? [...getGlobalConfig().enabledSources, ContentSource.FILMIX] : getGlobalConfig().enabledSources);
import AnixartSourceAdapter from './adapters/AnixartSourceAdapter';
import AnixartPlaybackAdapter from './playback/AnixartPlaybackAdapter';
import { createSupplementedPlaybackAdapter } from './playback/createSupplementedPlaybackAdapter';
import ZonaSourceAdapter from './adapters/ZonaSourceAdapter';
import { setZonaDesktopOptions } from './adapters/ZonaDesktopCatalog';
setZonaDesktopOptions(() => ({ enabled: true, adult: getGlobalConfig().zonaShowAdult, torrents: getGlobalConfig().zonaTorrentsEnabled }));
import RezkaSourceAdapter from './adapters/RezkaSourceAdapter';
import ZonaPlaybackAdapter from './playback/ZonaPlaybackAdapter';
import { createZonaTorrentPlaybackAdapter } from './playback/ZonaTorrentPlaybackAdapter';
import { startTorrentEngine } from '../util/TorrentEngine';
import { SourcePlaybackRouter } from './playback/SourcePlaybackRouter';
import { SourceResolver } from './resolver/SourceResolver';
import { SourceRouter } from './resolver/SourceRouter';
import { createUnifiedSearchService } from './search';
import { createUnifiedCollectionsService } from './search/UnifiedCollectionsService';

export const sourceAdapters = [
  AnixartSourceAdapter,
  ZonaSourceAdapter,
  RezkaSourceAdapter,
  FilmixSourceAdapter,
];

export const sourceResolver = new SourceResolver(sourceAdapters);
export const sourceRouter = new SourceRouter(sourceAdapters);
export const unifiedCollectionsService = createUnifiedCollectionsService(sourceAdapters);

export const unifiedSearchService = createUnifiedSearchService(
  sourceAdapters,
  sourceResolver,
);

export const sourcePlaybackAdapters = [
  withFilmix(createSupplementedPlaybackAdapter(createZonaTorrentPlaybackAdapter(ZonaPlaybackAdapter, startTorrentEngine,
    () => getGlobalConfig().zonaTorrentsEnabled), RezkaApi, 'Zona',
    () => String(getGlobalConfig().zonaTorrentsEnabled)), filmixEnabled, filmixId),
  withFilmix(createSupplementedPlaybackAdapter(AnixartPlaybackAdapter, RezkaApi, 'Anixart'), filmixEnabled, filmixId),
  ...[ContentSource.REZKA, ContentSource.FILMIX].map(source => withFilmix({
    source,
    getFilmVoices: async film => film.voices.filter(v => !v.id.startsWith('filmix:')),
    getFilmSeasons: (film, voice) => RezkaApi.getFilmSeasons(film, voice),
    getFilmStreamsByVoice: (film, voice) => RezkaApi.getFilmStreamsByVoice(film, voice),
    getFilmStreamsByEpisodeId: (film, voice, season, episode) => RezkaApi.getFilmStreamsByEpisodeId(film, voice, season, episode),
  }, filmixEnabled, filmixId)),
];

export const sourcePlaybackRouter = new SourcePlaybackRouter(
  sourcePlaybackAdapters,
);

export * from './types/ContentSource';
export * from './types/SourceAdapter';
export * from './types/UnifiedFilm';
export { SourceResolver } from './resolver/SourceResolver';
export { SourceRouter } from './resolver/SourceRouter';
export { SourcePlaybackRouter } from './playback/SourcePlaybackRouter';
export * from './playback/SourcePlaybackAdapter';
export * from './playback/ZonaStreamBridge';
export * from './search';

