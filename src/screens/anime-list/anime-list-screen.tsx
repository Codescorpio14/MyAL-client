import { router, useLocalSearchParams, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Linking,
  RefreshControl,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/api/auth';
import {
  applyListUpdate,
  currentSeason,
  flushPendingUpdates,
  ListQuery,
  loadList,
  loadMore,
  sortItems,
} from '@/api/library';
import { statusFromInt, statusToInt, statusToString } from '@/api/status';
import {
  DisplayMode,
  LibraryItem,
  ListKind,
  MANGA_ADAPTED_TYPES,
  SORT_LABELS,
  SortOption,
  StatusKey,
  TOP_ANIME_TYPES,
  TOP_MANGA_TYPES,
  WorkMode,
} from '@/api/types';
import { FloatingSearchBar } from '@/components/shell/floating-search-bar';
import { Flyout, FlyoutRect } from '@/components/ui/flyout';
import { EmptyState, LoadingOverlay } from '@/components/ui/overlays';
import { AppText } from '@/components/ui/app-text';
import { Ripple } from '@/components/ui/ripple';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme/theme-context';
import { OptionsDialog, ProgressDialog } from '@/screens/anime-list/dialogs';
import { CompactRow, GridCell, ItemActions, ListRow, SwipeableCard } from '@/screens/anime-list/items';
import { defaultStatusInt, modeConfig } from '@/screens/anime-list/list-config';

const LOAD_MORE_PAGES = 10;

type ListParams = {
  mode?: string;
  status?: string;
  topType?: string;
  type?: string;
  genreId?: string;
  studioId?: string;
  label?: string;
  listSource?: string;
  username?: string;
};

/** `SortOptions.SetSortOrder` auto-direction rules (AutoDescendingSorting). */
function autoDescending(option: SortOption, isOwnList: boolean): boolean {
  switch (option) {
    case 'SortScore':
    case 'SortAirDay':
    case 'SortLastWatched':
      return true;
    case 'SortWatched':
      return isOwnList;
    default:
      return false;
  }
}

/** ints (1,2,3,4,6,7) → StatusKey respecting manga's plan_to_read. */
function statusKeyFor(statusInt: number, kind: ListKind): StatusKey | null {
  if (statusInt === 7 || statusInt === 8) return null;
  const key = statusFromInt(statusInt);
  if (!key || key === 'all') return null;
  return kind === 'manga' && key === 'plan_to_watch' ? 'plan_to_read' : key;
}

const STATUS_INT_OPTIONS = [1, 2, 3, 4, 6, 7];

const SCORE_OPTIONS: { key: string; label: string }[] = [
  { key: '10', label: '10 - Masterpiece' },
  { key: '9', label: '9 - Great' },
  { key: '8', label: '8 - Very Good' },
  { key: '7', label: '7 - Good' },
  { key: '6', label: '6 - Fine' },
  { key: '5', label: '5 - Average' },
  { key: '4', label: '4 - Bad' },
  { key: '3', label: '3 - Very Bad' },
  { key: '2', label: '2 - Horrible' },
  { key: '1', label: '1 - Appaling' },
  { key: '0', label: 'Unranked' },
];

type DialogState = { kind: 'status' | 'score' | 'progress'; item: LibraryItem } | null;

type DropdownSection = 'filters' | 'sorting' | 'top' | 'display';
type SeasonSelection = { year: number; name: 'winter' | 'spring' | 'summer' | 'fall' };

/** Port of `AnimeListPageFragment` + `AnimeListViewModel` (all work modes). */
export function AnimeListScreen({
  initialMode = 'Anime',
  season: selectedSeason,
  header,
}: {
  initialMode?: WorkMode;
  season?: SeasonSelection;
  header?: React.ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const auth = useAuth();
  const params = useLocalSearchParams<ListParams>();
  const pathname = usePathname();
  const detailsPath: '/anime/details' | '/manga/details' | '/details' =
    pathname === '/anime' || pathname.startsWith('/anime/')
      ? '/anime/details'
      : pathname === '/manga' || pathname.startsWith('/manga/')
        ? '/manga/details'
        : '/details';

  const mode = (params.mode as WorkMode) || initialMode;
  const config = useMemo(() => modeConfig(mode), [mode]);
  const kind = config.kind;

  /* ------------------------- list state ------------------------- */
  const statusParam = (params.status as StatusKey | 'all' | undefined) ?? undefined;
  const [statusInt, setStatusInt] = useState(() =>
    statusParam ? statusToInt(statusParam) : defaultStatusInt(config)
  );
  const [sortOption, setSortOption] = useState<SortOption>(config.defaultSort);
  const [descending, setDescending] = useState(() =>
    settings.listSortAscending ? false : autoDescending(config.defaultSort, config.isOwnList)
  );
  const [displayMode, setDisplayMode] = useState<DisplayMode>('IndefiniteGrid');
  const [query, setQuery] = useState('');

  const [topType, setTopType] = useState<string>(
    params.topType ?? params.type ?? (config.mode === 'TopAnime' ? 'General' : 'All')
  );
  const [localSeason] = useState<SeasonSelection>(() => {
    const { year, season: name } = currentSeason();
    return { year, name };
  });
  const season = selectedSeason ?? localSeason;
  const listSource =
    params.username?.trim() ||
    params.listSource ||
    (config.isOwnList ? auth.username : undefined);
  const isReadOnlyList = Boolean(
    listSource && listSource.toLowerCase() !== auth.username.toLowerCase()
  );
  const [stateMode, setStateMode] = useState(mode);
  const [stateStatusParam, setStateStatusParam] = useState(statusParam);

  const genreId = params.genreId ? Number(params.genreId) : undefined;
  const studioId = params.studioId ? Number(params.studioId) : undefined;
  /* ------------------------ fetch state ------------------------- */
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [canLoadMore, setCanLoadMore] = useState(
    config.mode === 'TopAnime' ||
      config.mode === 'TopManga' ||
      mode === 'AnimeByGenre' ||
      mode === 'AnimeByStudio'
  );

  if (stateMode !== mode) {
    setStateMode(mode);
    setStateStatusParam(statusParam);
    setStatusInt(statusParam ? statusToInt(statusParam) : defaultStatusInt(config));
    setTopType(params.topType ?? params.type ?? (mode === 'TopAnime' ? 'General' : 'All'));
    setSortOption(config.defaultSort);
    setDescending(
      settings.listSortAscending ? false : autoDescending(config.defaultSort, config.isOwnList)
    );
    setCanLoadMore(
      mode === 'TopAnime' ||
        mode === 'TopManga' ||
        mode === 'AnimeByGenre' ||
        mode === 'AnimeByStudio'
    );
  } else if (stateStatusParam !== statusParam) {
    setStateStatusParam(statusParam);
    setStatusInt(statusParam ? statusToInt(statusParam) : defaultStatusInt(config));
  }

  /* ------------------------- ui state --------------------------- */
  const [dropdown, setDropdown] = useState<{
    section: DropdownSection;
    anchor: FlyoutRect;
  } | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [progressValue, setProgressValue] = useState(0);
  const [progressTotal, setProgressTotal] = useState<number | undefined>(undefined);
  const [rowMenu, setRowMenu] = useState<{ item: LibraryItem; rect: FlyoutRect } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(t);
  }, [notice]);

  const listQuery = useMemo<ListQuery>(
    () => ({
      workMode: mode,
      kind,
      username: listSource || undefined,
      statusFilter: null,
      topAnimeType: mode === 'TopAnime' ? (topType as never) : undefined,
      topMangaType: mode === 'TopManga' ? (topType as never) : undefined,
      adaptedType: mode === 'MangaAdapted' ? (topType as never) : undefined,
      genreId,
      studioId,
      seasonYear: season.year,
      seasonName: season.name as 'winter' | 'spring' | 'summer' | 'fall',
    }),
    [mode, kind, topType, genreId, studioId, season.year, season.name, listSource]
  );

  /* --------------------------- load ----------------------------- */
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        await flushPendingUpdates();
        const loaded = await loadList(listQuery);
        if (alive) {
          setItems(loaded);
          setPage(1);
        }
      } catch (cause) {
        if (alive) {
          setItems([]);
          setLoadError(cause instanceof Error ? cause.message : 'Unable to load this list.');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, topType, genreId, studioId, season.year, season.name, listSource]);

  const onRefresh = useCallback(async () => {
    if (!settings.pullToRefreshEnabled) return;
    setRefreshing(true);
    setLoadError(null);
    try {
      await flushPendingUpdates();
      const loaded = await loadList({ ...listQuery, force: true });
      setItems(loaded);
      setPage(1);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to refresh this list.';
      setLoadError(message);
      setNotice(message);
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.pullToRefreshEnabled, mode, topType, genreId, studioId, season.year, season.name, listSource]);

  const onLoadMore = useCallback(async () => {
    if (loadingMore || !canLoadMore || page >= LOAD_MORE_PAGES) return;
    setLoadingMore(true);
    try {
      const more = await loadMore(listQuery, page + 1);
      if (more.length === 0) {
        setCanLoadMore(false);
      } else {
        setItems((prev) => [...prev, ...more]);
        setPage((p) => p + 1);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to load more items.';
      setNotice(message);
    } finally {
      setLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingMore, canLoadMore, page, mode, topType, genreId, studioId]);

  /* ---------------------- derived items ------------------------- */
  const filtered = useMemo(() => {
    let list = items;
    const key = config.isOwnList ? statusKeyFor(statusInt, kind) : null;
    if (key) list = list.filter((i) => i.myStatus === key);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          (i.altTitle ?? '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [items, statusInt, kind, config.isOwnList, query]);

  const displayItems = useMemo(() => {
    // naturalOrder + SortWatched = keep the API's index order
    if (config.naturalOrder && sortOption === 'SortWatched') return filtered;
    return sortItems(filtered, sortOption, !descending);
  }, [filtered, config.naturalOrder, sortOption, descending]);

  /* ------------------------ item actions ------------------------ */
  const updateItem = useCallback(async (item: LibraryItem, patch: Parameters<typeof applyListUpdate>[2]) => {
    const updated = await applyListUpdate(item.kind, item, patch);
    setItems((prev) => prev.map((i) => (i.id === updated.id && i.kind === updated.kind ? updated : i)));
  }, []);

  const updateProgress = useCallback(async (item: LibraryItem, progress: number) => {
    if (isReadOnlyList) return;
    const previous = item.myProgress ?? 0;
    setItems((prev) =>
      prev.map((current) =>
        current.id === item.id && current.kind === item.kind
          ? { ...current, myProgress: progress }
          : current
      )
    );
    try {
      await updateItem(item, { progress });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to update progress.';
      setNotice(message);
      setItems((prev) =>
        prev.map((current) =>
          current.id === item.id &&
          current.kind === item.kind &&
          current.myProgress === progress
            ? { ...current, myProgress: previous }
            : current
        )
      );
    }
  }, [isReadOnlyList, updateItem]);

  const openItem = useCallback((item: LibraryItem) => {
    router.push({
      pathname: detailsPath,
      params: { kind: item.kind, id: String(item.id), title: item.title },
    });
  }, [detailsPath]);

  const itemActions = useMemo<ItemActions>(
    () => ({
      readOnly: isReadOnlyList,
      onOpen: openItem,
      onMore: (item, rect) => setRowMenu({ item, rect }),
      onAdd: (item) => {
        if (!isReadOnlyList) {
          void updateItem(item, { status: item.kind === 'manga' ? 'plan_to_read' : 'plan_to_watch' });
        }
      },
      onStatusDialog: (item) => {
        if (!isReadOnlyList) setDialog({ kind: 'status', item });
      },
      onScoreDialog: (item) => {
        if (!isReadOnlyList) setDialog({ kind: 'score', item });
      },
      onWatchedDialog: (item) => {
        if (isReadOnlyList) return;
        setProgressValue(item.myProgress ?? 0);
        setProgressTotal(item.kind === 'anime' ? item.episodes : item.chapters);
        setDialog({ kind: 'progress', item });
      },
      onInc: (item) => {
        if (isReadOnlyList) return;
        const total = item.kind === 'anime' ? item.episodes : item.chapters;
        const current = item.myProgress ?? 0;
        const next = total && total > 0 ? Math.min(current + 1, total) : current + 1;
        void updateProgress(item, next);
      },
      onDec: (item) => {
        if (isReadOnlyList) return;
        void updateProgress(item, Math.max(0, (item.myProgress ?? 0) - 1));
      },
    }),
    [isReadOnlyList, openItem, updateItem, updateProgress]
  );

  /* -------------------------- FAB ------------------------------- */
  /* ------------------------- dialogs ---------------------------- */
  const statusDialogOptions = useMemo(
    () =>
      STATUS_INT_OPTIONS.slice(0, 5).map((i) => ({
        key: String(i),
        label: statusToString(i, kind),
      })),
    [kind]
  );
  const dialogStatusKey = dialog?.kind === 'status' && dialog.item.myStatus
    ? String(statusToInt(dialog.item.myStatus))
    : undefined;

  const rowMenuItems = useMemo(() => {
    const base = [
      { key: 'share', label: 'Share' },
      { key: 'browser', label: 'Open in browser' },
    ];
    if (config.isOwnList && !isReadOnlyList && rowMenu?.item.inList) {
      base.push(
        { key: 'priority_high', label: 'Priority high' },
        { key: 'priority_med', label: 'Priority medium' },
        { key: 'priority_low', label: 'Priority low' }
      );
    }
    return base;
  }, [config.isOwnList, isReadOnlyList, rowMenu?.item]);

  const malItemUrl = (item: LibraryItem) =>
    `https://myanimelist.net/${item.kind}/${item.id}`;

  /* -------------------------- render ---------------------------- */
  const widthDp = Dimensions.get('window').width;
  const listHorizontalPadding = 6;
  const gridCols = Math.max(3, Math.floor(widthDp / 133));
  const gridCellWidth = Math.min(133 * gridCols, widthDp - listHorizontalPadding * 2) / gridCols;

  const showEmpty = !loading && !loadError && displayItems.length === 0;
  const filterSection: DropdownSection | null = config.isOwnList
    ? 'filters'
    : mode === 'TopAnime' || mode === 'TopManga' || mode === 'MangaAdapted'
      ? 'top'
      : null;
  const menuItems = useMemo(() => {
    if (!dropdown) return [];
    if (dropdown.section === 'filters') {
      return STATUS_INT_OPTIONS.map((status) => ({
        key: `status:${status}`,
        label:
          status === 1
            ? config.filter1Label
            : status === 6
              ? config.filter5Label
              : statusToString(status, kind),
        selected: statusInt === status,
      }));
    }
    if (dropdown.section === 'top') {
      const topTypes =
        mode === 'TopAnime'
          ? TOP_ANIME_TYPES
          : mode === 'TopManga'
            ? TOP_MANGA_TYPES
            : MANGA_ADAPTED_TYPES;
      return topTypes.map((type) => ({
        key: `top:${type}`,
        label:
          type === 'AiringNow'
            ? 'Airing Now'
            : type === 'UpcomingAnime'
              ? 'Upcoming Anime'
              : type === 'All'
                ? 'All'
                : type,
        selected: topType === type,
      }));
    }
    if (dropdown.section === 'display') {
      return [
        { key: 'display:IndefiniteGrid', label: 'Grid', selected: displayMode === 'IndefiniteGrid' },
        { key: 'display:IndefiniteList', label: 'Detailed list', selected: displayMode === 'IndefiniteList' },
        { key: 'display:IndefiniteCompactList', label: 'Compact list', selected: displayMode === 'IndefiniteCompactList' },
      ];
    }

    const options = Object.entries(SORT_LABELS)
      .filter(([key]) => kind !== 'manga' || (key !== 'SortAirDay' && key !== 'SortSeason'))
      .map(([key, label]) => ({
        key: `sort:${key}`,
        label: key === 'SortWatched' ? config.sort3Label : label,
        selected: sortOption === key,
      }));
    return [
      ...options,
      {
        key: 'display:IndefiniteGrid',
        label: `Display: Grid${displayMode === 'IndefiniteGrid' ? ' ✓' : ''}`,
      },
      {
        key: 'display:IndefiniteList',
        label: `Display: Detailed list${displayMode === 'IndefiniteList' ? ' ✓' : ''}`,
      },
      {
        key: 'display:IndefiniteCompactList',
        label: `Display: Compact list${displayMode === 'IndefiniteCompactList' ? ' ✓' : ''}`,
      },
      {
        key: 'direction',
        label: descending ? 'Descending order: on' : 'Descending order: off',
        selected: descending,
      },
    ];
  }, [
    dropdown,
    config.filter1Label,
    config.filter5Label,
    config.sort3Label,
    kind,
    mode,
    statusInt,
    topType,
    displayMode,
    sortOption,
    descending,
  ]);

  const openDropdown = (section: DropdownSection, index: number, count: number) => {
    const width = Dimensions.get('window').width;
    setDropdown({
      section,
      anchor: {
        x: width - 4 - (count - index) * 40,
        y: insets.top,
        width: 40,
        height: 52,
      },
    });
  };

  const openLeadingDropdown = (section: DropdownSection) => {
    setDropdown({
      section,
      anchor: {
        x: 0,
        y: insets.top,
        width: 108,
        height: 52,
      },
    });
  };

  const selectDropdownItem = (key: string) => {
    if (key.startsWith('status:')) {
      setStatusInt(Number(key.slice('status:'.length)));
    } else if (key.startsWith('sort:')) {
      const option = key.slice('sort:'.length) as SortOption;
      setSortOption(option);
      setDescending(autoDescending(option, config.isOwnList));
    } else if (key.startsWith('top:')) {
      setTopType(key.slice('top:'.length));
    } else if (key.startsWith('display:')) {
      setDisplayMode(key.slice('display:'.length) as DisplayMode);
    } else if (key === 'direction') {
      setDescending((value) => !value);
    }
  };

  const renderItem = useCallback(
    ({ item }: { item: LibraryItem }) => {
      if (displayMode === 'IndefiniteGrid') {
        return (
          <SwipeableCard item={item} actions={itemActions}>
            <GridCell
              item={item}
              actions={itemActions}
              width={Math.floor(gridCellWidth)}
              allowAdd={config.isOwnList || mode === 'SeasonalAnime'}
            />
          </SwipeableCard>
        );
      }
      if (displayMode === 'IndefiniteCompactList') {
        return (
          <SwipeableCard item={item} actions={itemActions}>
            <CompactRow item={item} actions={itemActions} />
          </SwipeableCard>
        );
      }
      return (
        <SwipeableCard item={item} actions={itemActions}>
          <ListRow item={item} actions={itemActions} />
        </SwipeableCard>
      );
    },
    [config.isOwnList, displayMode, itemActions, gridCellWidth, mode]
  );

  const ListFooter =
    canLoadMore && !showEmpty ? (
      <Ripple
        onPress={onLoadMore}
        style={[styles.loadMore, { backgroundColor: theme.accentDark }]}>
        <AppText size={theme.fontSize.normal} color="#fff">
          {loadingMore ? 'Loading...' : 'Load more'}
        </AppText>
      </Ripple>
    ) : null;

  const currentFilterLabel =
    filterSection === 'filters'
      ? statusInt === 1
        ? config.filter1Label
        : statusInt === 6
          ? config.filter5Label
          : statusInt === 7
            ? config.statusAllLabel
            : statusToString(statusInt, kind)
      : topType;

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <FloatingSearchBar
        placeholder={`Search ${kind === 'anime' ? 'Anime' : 'Manga'}`}
        value={query}
        onChangeText={setQuery}
        flat
        leadingAction={filterSection ? {
          text: currentFilterLabel,
          label: `Filter: ${currentFilterLabel}`,
          onPress: () => openLeadingDropdown(filterSection),
        } : undefined}
        actions={[
          ...(config.sortingEnabled ? [{
            icon: 'sort' as const,
            label: 'Sort list',
            onPress: () => openDropdown('sorting', 0, 2),
          }] : []),
        ]}
      />
      {header}

      {displayMode === 'IndefiniteGrid' ? (
        <FlatList
          key={`grid-${gridCols}`}
          data={displayItems}
          renderItem={renderItem}
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          numColumns={gridCols}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[styles.listContent, { paddingBottom: 45 + Math.max(insets.bottom, 0) }]}
          refreshControl={
            settings.pullToRefreshEnabled ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[theme.accentColor]}
                tintColor={theme.accentColor}
              />
            ) : undefined
          }
          ListFooterComponent={ListFooter}
        />
      ) : (
        <FlatList
          data={displayItems}
          renderItem={renderItem}
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          contentContainerStyle={[styles.listContent, { paddingBottom: 45 + Math.max(insets.bottom, 0) }]}
          refreshControl={
            settings.pullToRefreshEnabled ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[theme.accentColor]}
                tintColor={theme.accentColor}
              />
            ) : undefined
          }
          ListFooterComponent={ListFooter}
        />
      )}

      {showEmpty ? (
        <View pointerEvents="none" style={styles.empty}>
          <AppText size={theme.fontSize.medium} color={theme.accentColor}>
            We have come up empty...
          </AppText>
        </View>
      ) : null}

      <LoadingOverlay visible={loading && !notice} />

      {loadError && !loading && displayItems.length === 0 ? (
        <View style={[styles.empty, { backgroundColor: theme.brush.deepBackground }]}>
          <EmptyState
            title="Could not load this list"
            message={loadError}
          />
        </View>
      ) : null}

      {notice ? (
        <View pointerEvents="none" style={[styles.notice, { backgroundColor: theme.accentDark }]}>
          <AppText size={theme.fontSize.normal} color="#fff">
            {notice}
          </AppText>
        </View>
      ) : null}

      {dropdown ? (
        <Flyout
          visible
          anchor={dropdown.anchor}
          items={menuItems}
          minWidth={170}
          onSelect={selectDropdownItem}
          onClose={() => setDropdown(null)}
        />
      ) : null}

      {/* Row long-press flyout */}
      <Flyout
        visible={rowMenu !== null}
        anchor={rowMenu?.rect ?? null}
        items={rowMenuItems}
        onSelect={(key) => {
          const item = rowMenu?.item;
          if (!item) return;
          if (key === 'share') {
            void Share.share({ title: item.title, message: `${item.title}\n${malItemUrl(item)}` });
          } else if (key === 'browser') {
            void Linking.openURL(malItemUrl(item));
          } else if (key === 'priority_high') {
            void updateItem(item, { priority: 2 });
          } else if (key === 'priority_med') {
            void updateItem(item, { priority: 1 });
          } else if (key === 'priority_low') {
            void updateItem(item, { priority: 0 });
          }
        }}
        onClose={() => setRowMenu(null)}
        alignEnd
      />

      {/* Status dialog */}
      <OptionsDialog
        visible={dialog?.kind === 'status'}
        title="Status"
        options={statusDialogOptions}
        selectedKey={dialogStatusKey}
        onSelect={(key) => {
          const item = dialog?.item;
          if (!item) return;
          void updateItem(item, { status: statusKeyFor(Number(key), item.kind) ?? undefined });
          setDialog(null);
        }}
        onCancel={() => setDialog(null)}
      />

      {/* Score dialog */}
      <OptionsDialog
        visible={dialog?.kind === 'score'}
        title="Score"
        options={SCORE_OPTIONS}
        selectedKey={dialog?.kind === 'score' ? String(dialog.item.myScore ?? 0) : undefined}
        onSelect={(key) => {
          const item = dialog?.item;
          if (!item) return;
          void updateItem(item, { score: Number(key) });
          setDialog(null);
        }}
        onCancel={() => setDialog(null)}
      />

      {/* Progress dialog */}
      {dialog?.kind === 'progress' ? (
        <ProgressDialog
          title={kind === 'anime' ? 'Watched episodes' : 'Read chapters'}
          value={progressValue}
          total={progressTotal}
          onConfirm={(value) => {
            const item = dialog.item;
            void updateItem(item, { progress: value });
            setDialog(null);
          }}
          onCancel={() => setDialog(null)}
        />
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  listContent: { flexGrow: 1, paddingHorizontal: 6, paddingTop: 6 },
  gridRow: { alignItems: 'flex-start' },
  loadMore: {
    height: 48,
    marginTop: 8,
    marginHorizontal: 16,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notice: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 90,
    paddingVertical: 10,
    alignItems: 'center',
    elevation: 6,
  },
});