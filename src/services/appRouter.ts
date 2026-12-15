export type AppRoute = 'home' | 'maps' | 'secrets' | 'news' | 'settings';

export const APP_ROUTE_PATHS: Record<AppRoute, string> = {
  home: '/',
  maps: '/maps',
  secrets: '/secrets',
  news: '/news',
  settings: '/settings',
};

const ROUTE_LIST: readonly AppRoute[] = ['home', 'maps', 'secrets', 'news', 'settings'];

export function isValidAppRoute(value: string | null | undefined): value is AppRoute {
  if (!value) return false;
  return (ROUTE_LIST as readonly string[]).includes(value);
}

/**
 * Resolves the active 5-section route from URL path, query params (?route= or ?tab=),
 * supporting both root-hosted servers (/maps, /secrets, /news, /settings)
 * and relative subpath hosting (GitHub Pages ./?route=maps).
 */
export function resolveRouteFromLocation(
  pathnameInput?: string,
  searchInput?: string,
): AppRoute {
  const pathname =
    pathnameInput !== undefined
      ? pathnameInput
      : typeof window !== 'undefined' && window.location
        ? window.location.pathname
        : '/';
  const search =
    searchInput !== undefined
      ? searchInput
      : typeof window !== 'undefined' && window.location
        ? window.location.search
        : '';

  const params = new URLSearchParams(search);
  const queryRoute = (params.get('route') || '').trim().toLowerCase();
  if (isValidAppRoute(queryRoute)) {
    return queryRoute;
  }

  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const lastSegment = normalizedPath.split('/').filter(Boolean).pop() || '';
  if (lastSegment === 'maps') return 'maps';
  if (lastSegment === 'secrets') return 'secrets';
  if (lastSegment === 'news') return 'news';
  if (lastSegment === 'settings') return 'settings';

  // Legacy query parameter support (?game=...&tab=secrets or ?tab=news or ?map=...)
  const legacyTab = (params.get('tab') || '').trim().toLowerCase();
  if (legacyTab === 'secrets') return 'secrets';
  if (legacyTab === 'news') return 'news';
  if (legacyTab === 'settings') return 'settings';
  if (legacyTab === 'maps') return 'maps';

  if (params.get('game') || params.get('map') || params.get('q') || params.get('marker')) {
    return 'maps';
  }

  return 'home';
}

function getBaseUrl(): string {
  try {
    return (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  } catch {
    return '/';
  }
}

export function buildRouteUrl(
  route: AppRoute,
  options?: {
    gameId?: string;
    mapId?: string;
    lang?: string;
    markerId?: string;
    extraSearch?: Record<string, string | undefined>;
  },
): string {
  if (typeof window === 'undefined' || !window.location) {
    return APP_ROUTE_PATHS[route];
  }

  const baseUrl = getBaseUrl();
  const useRelativeQueryRouting =
    baseUrl === './' &&
    window.location.pathname !== '/' &&
    !window.location.pathname.endsWith('/maps') &&
    !window.location.pathname.endsWith('/secrets') &&
    !window.location.pathname.endsWith('/news') &&
    !window.location.pathname.endsWith('/settings');

  const url = new URL(window.location.href);

  if (useRelativeQueryRouting) {
    if (route === 'home') {
      url.searchParams.delete('route');
    } else {
      url.searchParams.set('route', route);
    }
  } else {
    const cleanBase = baseUrl.startsWith('/') ? baseUrl.replace(/\/+$/, '') : '';
    const targetPath =
      route === 'home' ? `${cleanBase || '/'}` : `${cleanBase}${APP_ROUTE_PATHS[route]}`;
    url.pathname = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
    url.searchParams.delete('route');
  }

  url.searchParams.delete('tab');

  if (options?.lang) {
    url.searchParams.set('lang', options.lang);
  }

  if (route === 'home' || route === 'settings' || route === 'news') {
    url.searchParams.delete('map');
    url.searchParams.delete('x');
    url.searchParams.delete('z');
    url.searchParams.delete('zoom');
    url.searchParams.delete('marker');
    if (route !== 'news') {
      url.searchParams.delete('game');
    }
  }

  if (options?.gameId && (route === 'maps' || route === 'secrets')) {
    url.searchParams.set('game', options.gameId);
  }
  if (options?.mapId && route === 'maps') {
    url.searchParams.set('map', options.mapId);
  }
  if (options?.markerId && route === 'maps') {
    url.searchParams.set('marker', options.markerId);
  }
  if (options?.extraSearch) {
    for (const [key, val] of Object.entries(options.extraSearch)) {
      if (val === undefined || val === '') {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, val);
      }
    }
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

export function pushAppRoute(
  route: AppRoute,
  options?: {
    gameId?: string;
    mapId?: string;
    lang?: string;
    markerId?: string;
    replace?: boolean;
  },
): void {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  try {
    const nextUrl = buildRouteUrl(route, options);
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl === currentUrl) return;
    if (options?.replace) {
      window.history.replaceState({ atlasRoute: route }, '', nextUrl);
    } else {
      window.history.pushState({ atlasRoute: route }, '', nextUrl);
    }
  } catch {
    // ignore History API restrictions
  }
}
