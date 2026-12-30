import { File } from 'expo-file-system';
import { t } from 'i18n/translate';
import webvtt from 'node-webvtt';
import { useEffect, useState } from 'react';
import NotificationStore from 'Store/Notification.store';
import { indexCues } from 'Util/Player/subtitles';

export interface DualCues {
  main: ReturnType<typeof indexCues>;
  second: ReturnType<typeof indexCues>;
}

export function useDualSubtitles(
  mainUrl: string | undefined,
  secondUrl: string | undefined,
  headers?: Record<string, string>,
  offline?: boolean,
) {
  const [loaded, setLoaded] = useState<{ key: string; cues: DualCues }>();
  const safeHeaders = Object.fromEntries(Object.entries(headers ?? {}).filter(
    ([name]) => /^(referer|origin|user-agent|accept)$/i.test(name),
  ));
  const key = JSON.stringify([mainUrl, secondUrl, offline, safeHeaders]);

  useEffect(() => {
    if (!secondUrl) {
      setLoaded(undefined);

      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    const load = async (url: string) => {
      let text;
      if (url.startsWith('file://') || (offline && !url.includes('://'))) {
        text = await new File(url.startsWith('file://') ? url : `file://${url}`).text();
      } else {
        const response = await fetch(url, { signal: controller.signal, credentials: 'omit', headers: JSON.parse(key)[3] ?? {} });
        if (!response.ok) throw new Error('Subtitle request failed');

        text = await response.text();
      }

      const { cues } = webvtt.parse(text);
      if (!cues.length) throw new Error('Empty subtitle file');

      return indexCues(cues);
    };

    Promise.all([mainUrl ? load(mainUrl) : [], load(secondUrl)]).then(([main, second]) => {
      if (!controller.signal.aborted) setLoaded({ key, cues: { main, second } });
    }).catch(() => {
      if (active) {
        setLoaded(undefined);
        NotificationStore.displayMessage(t('The second subtitles failed to load'));
      }
    }).finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [mainUrl, secondUrl, offline, key]);

  return loaded?.key === key ? loaded.cues : undefined;
}
