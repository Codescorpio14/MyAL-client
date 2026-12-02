import { cachedQuery } from '@/api/cache';
import * as tenrai from '@/api/tenrai';
import { jikanToLibrary } from '@/api/library';
import { LibraryItem, ListKind } from '@/api/types';

export interface DiscoverShelf {
  key: string;
  title: string;
  kind: ListKind;
  items: LibraryItem[];
  error?: string;
}

type TenraiListResponse = Awaited<ReturnType<typeof tenrai.topAnime>>;

async function loadCachedList(
  key: string,
  kind: ListKind,
  request: () => Promise<TenraiListResponse>,
  force: boolean,
): Promise<LibraryItem[]> {
  return cachedQuery(
    'tenrai',
    `discover_${key}_v1`,
    async () => {
      const response = await request();
      return jikanToLibrary(response.data, kind).slice(0, 12);
    },
    { ttlDays: 0.25, force, staleWhenOffline: true },
  );
}

async function buildShelf(
  key: string,
  title: string,
  kind: ListKind,
  load: () => Promise<LibraryItem[]>,
): Promise<DiscoverShelf> {
  try {
    return { key, title, kind, items: await load() };
  } catch (cause) {
    return {
      key,
      title,
      kind,
      items: [],
      error: cause instanceof Error ? cause.message : 'Unable to load this section.',
    };
  }
}

export function fetchDiscoverShelves(force = false): Promise<DiscoverShelf[]> {
  return Promise.all([
    buildShelf('trending', 'Trending this week', 'anime', () =>
      loadCachedList('trending_airing', 'anime', () => tenrai.topAnime('Airing'), force),
    ),
    buildShelf('drama', 'Popular Drama', 'anime', () =>
      loadCachedList('popular_drama', 'anime', () => tenrai.animeByGenre(8, 1, 'members'), force),
    ),
    buildShelf('popular', 'Most Popular', 'anime', () =>
      loadCachedList('popular_anime', 'anime', () => tenrai.topAnime('Popular'), force),
    ),
    buildShelf('upcoming', 'Coming Soon', 'anime', () =>
      loadCachedList('upcoming_anime', 'anime', () => tenrai.topAnime('Upcoming'), force),
    ),
    buildShelf('manga', 'Popular Manga', 'manga', () =>
      loadCachedList('popular_manga', 'manga', () => tenrai.topManga('Popular'), force),
    ),
  ]);
}
