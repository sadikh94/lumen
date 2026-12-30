import type { SubtitleInterface } from '../../type/FilmVideo.interface';

export function chooseMainSubtitle(
  subtitles: SubtitleInterface[] = [],
  dual: boolean,
  language: string,
  off: boolean,
) {
  if (dual && off) return undefined;

  const preferred = dual && language && subtitles.find((s) => s.languageCode === language && s.url);

  return preferred || subtitles.find((s) => s.isDefault);
}

export function chooseSecondSubtitle(
  subtitles: SubtitleInterface[] = [],
  dual: boolean,
  language: string,
  main?: SubtitleInterface,
) {
  if (!dual || !language || main?.languageCode === language) return undefined;

  return subtitles.find((s) => s.languageCode === language && s.url);
}

interface Cue {
  start: number;
  end: number;
  text: string;
}

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', '#39': "'", lrm: '\u200e', rlm: '\u200f',
};

// Keep a running maximum end time so overlapping cues survive seeks in either direction.
export function indexCues(cues: Cue[]) {
  let latestEnd = 0;

  return [...cues].sort((a, b) => a.start - b.start).map(({ start, end, text }) => {
    latestEnd = Math.max(latestEnd, end);

    return {
      start, end, latestEnd,
      text: text.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
        .replace(/&(amp|lt|gt|nbsp|quot|#39|lrm|rlm);/g, (_, name: string) => entities[name]),
    };
  });
}

export function subtitleAt(cues: ReturnType<typeof indexCues>, time: number) {
  let low = 0;
  let high = cues.length;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (cues[mid].latestEnd <= time) low = mid + 1;
    else high = mid;
  }

  const lines = [];
  for (let i = low; i < cues.length && cues[i].start <= time; i++) {
    if (cues[i].end > time) lines.push(cues[i].text);
  }

  return lines.join('\n');
}
