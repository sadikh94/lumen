import { DEFAULT_SERVICE, services } from 'Api/index';
import { useImagesFromMirror } from 'Context/ConfigContext';
import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { FIRST_IMAGE_TIMEOUT, siteImageRoute } from 'Util/Film/siteImages';

import { ThemedImageProps } from './ThemedImage.type';

export function useSiteImage(src: string, onLoad: ThemedImageProps['onLoad']) {
  const setting = useImagesFromMirror();
  const api = services[DEFAULT_SERVICE];
  const provider = api.getProvider();
  const route = useMemo(() => siteImageRoute(src, { getProvider: () => provider }, setting), [src, provider, setting]);
  const [failed, setFailed] = useState<typeof route>();
  const retry = route && route === failed;
  const uri = route ? (retry ? route.fallback : route.primary) : src;
  const source = useMemo(() => {
    // On web a normal <img> uses the browser cookie jar without a CORS fetch.
    if (Platform.OS === 'web') return uri?.startsWith('file:') ? 'lumen-file://app/?path=' + encodeURIComponent(uri) : uri;
    if (!route) return src;
    return { uri, cacheKey: src, headers: uri === route.mirror ? api.getHeaders(true, false) : undefined };
  }, [api, route, src, uri]);

  const attempt = useMemo(() => ({ finished: false, missing: false }), [route]);
  useEffect(() => {
    if (!route || retry || attempt.finished) return;
    const timer = setTimeout(() => {
      if (!attempt.finished) setFailed(route);
    }, FIRST_IMAGE_TIMEOUT);
    return () => clearTimeout(timer);
  }, [attempt, route, retry]);

  return {
    source,
    onError: ({ error }: { error: string }) => {
      if (!route || retry) return;
      attempt.finished = true;
      attempt.missing = /\b404\b/.test(error);
      if (!attempt.missing || uri === route.mirror) setFailed(route);
    },
    onLoad: (event: Parameters<NonNullable<typeof onLoad>>[0]) => {
      attempt.finished = true;
      if (retry && !attempt.missing) route.rememberFallback();
      onLoad?.(event);
    },
  };
}
