type Provider = { getProvider(): string };
type Preference = { origin: string; setting: boolean; mirrorFirst: boolean };
let preference: Preference | undefined;

export const FIRST_IMAGE_TIMEOUT = 5000;

export function siteImageRoute(url: string, api: Provider, setting: boolean) {
  if (!/^https?:\/\/static[.\w-]*rezka[.\w-]*(?=[:/?#]|$)/i.test(url)) return;

  let mirror: string;
  let origin: string;
  try {
    const source = new URL(url);
    const provider = new URL(api.getProvider());
    if (!/^https?:$/.test(provider.protocol) || source.username || source.password) return;
    origin = provider.origin;
    if (origin === source.origin) return;
    mirror = origin + source.pathname + source.search + source.hash;
  } catch {
    return;
  }

  if (preference?.origin !== origin || preference.setting !== setting) {
    preference = { origin, setting, mirrorFirst: setting };
  }
  const session = preference;
  const first = session.mirrorFirst;
  return {
    primary: first ? mirror : url,
    fallback: first ? url : mirror,
    mirror,
    // Only a decoded fallback proves the other host works. Late loads from
    // another provider or setting retain their own detached session.
    rememberFallback: () => { session.mirrorFirst = !first; },
  };
}

export function resolveSiteImage(url: string, api: Provider, setting: boolean) {
  return siteImageRoute(url, api, setting)?.primary ?? url;
}
