import { encodeQuery, fetchJson, RequestGate, withRetries } from '@/api/http';
import { MangaTopType, TopAnimeType } from '@/api/types';
import { cachedQuery } from '@/api/cache';

/**
 * Tenrai API — `https://api.tenrai.org/v1` (Jikan-shaped JSON).
 * Ports `MALClient.XShared/Comm/TenraiClient.cs`:
 *  - `MALClient/3.0` user agent
 *  - minimum 500ms between requests
 *  - 4 retries, honours 429/5xx backoff
 */
const BASE = 'https://api.tenrai.org/v1';

const gate = new RequestGate(500);
const episodeCountRequests = new Map<number, Promise<number | null>>();

export interface TenraiPagination {
  has_next_page?: boolean;
  current_page?: number;
  last_visible_page?: number;
  items?: { count?: number; total?: number; per_page?: number };
}

export interface TenraiResponse<T> {
  data: T;
  pagination?: TenraiPagination;
}

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<TenraiResponse<T>> {
  const url = `${BASE}${path}${encodeQuery(params)}`;
  return gate.run(() =>
    withRetries(
      () =>
        fetchJson<TenraiResponse<T>>(url, {
          headers: { 'User-Agent': 'MALClient/3.0', Accept: 'application/json' },
        }),
      4
    )
  );
}

/* ----------------------------- search ----------------------------- */

export function searchAnime(query: string, page = 1) {
  return get<unknown[]>('/anime', { q: query, sfw: 'true', page });
}

export function searchManga(query: string, page = 1) {
  return get<unknown[]>('/manga', { q: query, sfw: 'true', page });
}

export function animeByGenre(genreId: number, page = 1, orderBy: 'score' | 'members' = 'score') {
  return get<unknown[]>('/anime', { genres: genreId, page, order_by: orderBy, sort: 'desc' });
}

export function animeByStudio(studioId: number, page = 1) {
  return get<unknown[]>('/anime', { producers: studioId, page, order_by: 'score', sort: 'desc' });
}

const TOP_ANIME_FILTER: Partial<Record<TopAnimeType, string>> = {
  Airing: 'airing',
  Upcoming: 'upcoming',
  Tv: 'tv',
  Movies: 'movie',
  Ovas: 'ova',
  Popular: 'bypopularity',
  Favourited: 'favorite',
};

export function topAnime(type: TopAnimeType, page = 1) {
  return get<unknown[]>('/top/anime', { filter: TOP_ANIME_FILTER[type], page });
}

const TOP_MANGA_FILTER: Partial<Record<MangaTopType, string>> = {
  Manga: 'manga',
  Novels: 'novels',
  LightNovels: 'lightnovels',
  OneShots: 'oneshots',
  Doujinshi: 'doujin',
  Manhwa: 'manhwa',
  Manhua: 'manhua',
  Popular: 'bypopularity',
  Favourited: 'favorite',
};

export function topManga(type: MangaTopType, page = 1) {
  return get<unknown[]>('/top/manga', { filter: TOP_MANGA_FILTER[type], page });
}

/* ----------------------------- seasons ---------------------------- */

export interface SeasonEntry {
  year: number;
  season: string;
}

export function seasons() {
  return get<SeasonEntry[]>('/seasons');
}

export function season(year: number, seasonName: string, page = 1) {
  return get<unknown[]>(`/seasons/${year}/${seasonName}`, { page });
}

/* ----------------------------- details ---------------------------- */

export function animeDetails(id: number) {
  return get<TenraiMediaDetails>(`/anime/${id}`);
}

export function mangaDetails(id: number) {
  return get<TenraiMediaDetails>(`/manga/${id}`);
}

interface TenraiMediaDetails {
  images?: {
    jpg?: {
      image_url?: string;
      large_image_url?: string;
    };
  };
}

export function mediaThumbnail(kind: 'anime' | 'manga', id: number): Promise<string | undefined> {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('A valid MAL media ID is required to load its thumbnail.');
  }
  return cachedQuery(
    'tenrai',
    `history_thumbnail_v1_${kind}_${id}`,
    async () => {
      const response = await (kind === 'anime' ? animeDetails(id) : mangaDetails(id));
      return response.data.images?.jpg?.large_image_url ?? response.data.images?.jpg?.image_url;
    },
    { ttlDays: 30, staleWhenOffline: true },
  );
}

export function animeThemes(id: number) {
  return get<{ data?: { themes?: { mal_id: number; name: string }[] } }>(`/anime/${id}/themes`);
}

export function animeEpisodes(id: number, page = 1) {
  return get<{ mal_id: number; title: string; episode: string; aired: string; filler?: boolean; recap?: boolean }[]>(
    `/anime/${id}/episodes`,
    { page }
  );
}

/** Number of released episodes when the entire episode list fits on one page. */
export function availableEpisodeCount(id: number): Promise<number | null> {
  const pending = episodeCountRequests.get(id);
  if (pending) return pending;

  const request = cachedQuery(
    'tenrai',
    `released_episode_count_${id}`,
    async () => {
      const response = await get<unknown[]>(`/anime/${id}/episodes`, { page: 1 });
      return response.pagination?.has_next_page
        ? null
        : Array.isArray(response.data)
          ? response.data.length
          : null;
    },
    { ttlDays: 1, staleWhenOffline: true },
  ).finally(() => episodeCountRequests.delete(id));

  episodeCountRequests.set(id, request);
  return request;
}

export function reviews(kind: 'anime' | 'manga', id: number, page = 1) {
  return cachedQuery(
    'tenrai',
    `reviews_${kind}_${id}_${page}`,
    () => get<TenraiReview[]>(`/${kind}/${id}/reviews`, { page }),
    { ttlDays: 1 }
  );
}

export interface TenraiReview {
  mal_id: number;
  score?: number;
  review?: string;
  date?: string;
  user?: { username?: string };
  reactions?: { overall?: number };
}

export function recommendations(kind: 'anime' | 'manga', id: number) {
  return get<Record<string, unknown>[]>(`/${kind}/${id}/recommendations`);
}

export interface RelationEntry {
  mal_id: number;
  type: string;
  name: string;
  images?: { jpg?: { image_url?: string; large_image_url?: string; small_image_url?: string } };
}

export interface RelationGroup {
  relation?: string;
  entry?: RelationEntry[];
}

export function characters(kind: 'anime' | 'manga', id: number) {
  return get<Record<string, unknown>[]>(`/${kind}/${id}/characters`);
}

export function relations(kind: 'anime' | 'manga', id: number) {
  return get<RelationGroup[]>(`/${kind}/${id}/relations`);
}
