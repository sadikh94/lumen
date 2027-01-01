export enum ContentSource {
  ZONA = 'ZONA',
  ANIXART = 'ANIXART',
  REZKA = 'REZKA',
  FILMIX = 'FILMIX',
}

export const CONTENT_SOURCE_PRIORITY = {
  DEFAULT: [
    ContentSource.ZONA,
    ContentSource.REZKA,
    ContentSource.FILMIX,
  ],
  ANIME: [
    ContentSource.ANIXART,
    ContentSource.REZKA,
    ContentSource.FILMIX,
  ],
} as const;

export const CONTENT_SOURCE_URLS: Record<ContentSource, string> = {
  [ContentSource.ZONA]: 'https://w1.zona.im',
  [ContentSource.ANIXART]: 'https://anixart-app.com',
  [ContentSource.FILMIX]: 'https://filmixapp.cyou',
  [ContentSource.REZKA]: '',
};
