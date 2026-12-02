import { router, useLocalSearchParams, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, PanResponder, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { applyListUpdate, removeEntry } from '@/api/library';
import { fetchDetails, ListStatusUpdate, MalDetails } from '@/api/mal';
import { statusToInt, statusToString } from '@/api/status';
import { useAuth } from '@/api/auth';
import { isProfileFavorite } from '@/api/scrape';
import { availableEpisodeCount, RelationGroup, relations, reviews, TenraiReview } from '@/api/tenrai';
import {
  ANIME_STATUS_LIST,
  LibraryItem,
  ListKind,
  MANGA_STATUS_LIST,
  STATUS_DESCRIPTORS,
  StatusKey,
} from '@/api/types';
import { AppIcon } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/buttons';
import { Flyout, FlyoutRect, measureAnchor } from '@/components/ui/flyout';
import { EmptyState, LoadingOverlay } from '@/components/ui/overlays';
import { RemoteImage } from '@/components/ui/remote-image';
import { Ripple } from '@/components/ui/ripple';
import { TabDef, TabStrip } from '@/components/ui/tab-strip';
import { OptionsDialog, ProgressDialog } from '@/screens/anime-list/dialogs';
import { useTheme } from '@/theme/theme-context';

import {
  CharacterActorPair,
  EpisodeRowData,
  fetchCast,
  fetchEpisodes,
  fetchStaff,
  fetchThemes,
  StaffGroup,
  ThemeList,
} from '@/api/tenrai-details';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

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

/** MAL `my_list_status.status` → shared `StatusKey`. */
function myStatusKey(raw: string | undefined, kind: ListKind): StatusKey | undefined {
  switch (raw) {
    case 'watching':
    case 'reading':
      return 'watching';
    case 'completed':
      return 'completed';
    case 'on_hold':
      return 'on_hold';
    case 'dropped':
      return 'dropped';
    case 'plan_to_watch':
      return kind === 'manga' ? 'plan_to_read' : 'plan_to_watch';
    case 'plan_to_read':
      return 'plan_to_read';
    default:
      return undefined;
  }
}

function detailsToItem(kind: ListKind, details: MalDetails): LibraryItem {
  const s = details.my_list_status;
  return {
    id: details.id,
    title: details.title,
    altTitle: details.alternative_titles?.en || details.alternative_titles?.synonyms?.[0],
    imageUrl: details.main_picture?.large || details.main_picture?.medium,
    mediaType: details.media_type,
    entryStatus: details.status,
    kind,
    episodes: details.num_episodes,
    chapters: details.num_chapters,
    volumes: details.num_volumes,
    score: details.mean,
    genres: details.genres?.map((g) => g.name),
    inList: Boolean(s),
    myStatus: myStatusKey(s?.status, kind),
    myScore: s?.score ?? 0,
    myProgress: kind === 'anime' ? s?.num_episodes_watched ?? 0 : s?.num_chapters_read ?? 0,
    myVolumes: kind === 'manga' ? s?.num_volumes_read ?? 0 : undefined,
    isRewatching: s ? (kind === 'anime' ? s.is_rewatching : s.is_rereading) : undefined,
    startDate: s?.start_date,
    finishDate: s?.finish_date,
    tags: s?.tags?.join(', '),
    rewatchCount: kind === 'anime' ? s?.num_times_rewatched : s?.num_times_reread,
  };
}

function prettyDate(raw?: string): string {
  if (!raw) return '—';
  return raw.slice(0, 10);
}

function titleCase(value?: string): string {
  if (!value) return '—';
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function capitalizeWords(value?: string): string {
  if (!value) return '—';
  return value.replace(/(^|[\s-])([a-z])/g, (_match, prefix: string, letter: string) =>
    `${prefix}${letter.toUpperCase()}`
  );
}

function mediaTypeLabel(value?: string): string {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (['tv', 'ova', 'ona'].includes(normalized)) return normalized.toUpperCase();
  return titleCase(normalized);
}

function ratingLabel(value?: string): string {
  if (!value) return '—';
  return titleCase(value).replace(/\b(Pg|Tv|R|M|G)\b/g, (code) => code.toUpperCase());
}

type InfoCell = [label: string, value: string, onPress?: () => void];

function isValidOptionalDate(value: string): boolean {
  if (!value.trim()) return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

type DialogKind = 'status' | 'score' | 'progress' | 'volumes' | 'dates' | null;
type DetailsRoute = '/anime/details' | '/manga/details' | '/details';
type CharacterDetailsRoute = '/anime/character-details' | '/manga/character-details' | '/character-details';
type PersonDetailsRoute = '/anime/person-details' | '/manga/person-details' | '/person-details';

/** `?kind=anime|manga&id=…&title=…` (`AnimeDetailsPageNavigationArgs`). */
export function DetailsScreen() {
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const kind: ListKind = params.kind === 'manga' ? 'manga' : 'anime';
  const id = Number(params.id);

  return <DetailsScreenContent key={`${kind}-${id}`} kind={kind} id={id} />;
}

function DetailsScreenContent({ kind, id }: { kind: ListKind; id: number }) {
  const theme = useTheme();
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const stackBase = pathname.startsWith('/anime/') ? '/anime' : pathname.startsWith('/manga/') ? '/manga' : '';
  const detailsPath: DetailsRoute =
    stackBase === '/anime'
      ? '/anime/details'
      : stackBase === '/manga'
        ? '/manga/details'
        : '/details';
  const characterDetailsPath: CharacterDetailsRoute =
    stackBase === '/anime' ? '/anime/character-details' : stackBase === '/manga' ? '/manga/character-details' : '/character-details';
  const personDetailsPath: PersonDetailsRoute =
    stackBase === '/anime' ? '/anime/person-details' : stackBase === '/manga' ? '/manga/person-details' : '/person-details';
  const isAnime = kind === 'anime';

  /* ------------------------- details state ------------------------ */
  const [details, setDetails] = useState<MalDetails | null>(null);
  const [item, setItem] = useState<LibraryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  /* --------------------------- ui state --------------------------- */
  const [tab, setTab] = useState('general');
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [progressValue, setProgressValue] = useState(0);
  const [volumeValue, setVolumeValue] = useState(0);
  const [startDateValue, setStartDateValue] = useState('');
  const [finishDateValue, setFinishDateValue] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [favourite, setFavourite] = useState(false);
  const [favoriteStatusError, setFavoriteStatusError] = useState<string | null>(null);
  const [moreAnchor, setMoreAnchor] = useState<FlyoutRect | null>(null);
  const moreRef = useRef<View | null>(null);

  /* --------------------- lazily loaded sections -------------------- */
  const [cast, setCast] = useState<CharacterActorPair[] | null>(null);
  const [staff, setStaff] = useState<StaffGroup | null>(null);
  const [episodes, setEpisodes] = useState<EpisodeRowData[] | null>(null);
  const [themes, setThemes] = useState<ThemeList | null>(null);
  const [relatedRows, setRelatedRows] = useState<RelationGroup[] | null>(null);
  const [reviewRows, setReviewRows] = useState<TenraiReview[] | null>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const [releasedEpisodeCount, setReleasedEpisodeCount] = useState<number | null | undefined>(undefined);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<string, string>>>({});

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!id) return;
      setLoading(true);
      setReleasedEpisodeCount(undefined);
      try {
        const data = await fetchDetails(kind, id);
        if (!alive) return;
        setDetails(data);
        setItem(detailsToItem(kind, data));
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [kind, id]);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (!auth.username) throw new Error('Sign in to load MAL favorites.');
        return isProfileFavorite(auth.username, kind, id);
      })
      .then((value) => {
        if (active) {
          setFavourite(value);
          setFavoriteStatusError(null);
        }
      })
      .catch((cause) => {
        if (active) {
          setFavoriteStatusError(cause instanceof Error ? cause.message : 'Unable to check MAL favorites.');
        }
      });
    return () => {
      active = false;
    };
  }, [auth.username, kind, id]);

  useEffect(() => {
    if (
      !isAnime ||
      details?.id !== id ||
      details.status?.toLowerCase().replace(/_/g, ' ') !== 'currently airing' ||
      releasedEpisodeCount !== undefined
    ) {
      return;
    }
    let alive = true;
    availableEpisodeCount(id)
      .then((count) => {
        if (alive) setReleasedEpisodeCount(count);
      })
      .catch((cause) => {
        if (!alive) return;
        setReleasedEpisodeCount(null);
        setSectionErrors((current) => ({
          ...current,
          releasedCount: cause instanceof Error ? cause.message : 'Unable to load released episode count.',
        }));
      });
    return () => {
      alive = false;
    };
  }, [details, id, isAnime, releasedEpisodeCount]);

  useEffect(() => {
    if (tab === 'cast' && cast === null && !sectionErrors.cast) {
      fetchCast(kind, id)
        .then(setCast)
        .catch((cause) =>
          setSectionErrors((current) => ({
            ...current,
            cast: cause instanceof Error ? cause.message : 'Unable to load cast.',
          }))
        );
    } else if (tab === 'staff' && staff === null && !sectionErrors.staff) {
      fetchStaff(kind, id)
        .then(setStaff)
        .catch((cause) =>
          setSectionErrors((current) => ({
            ...current,
            staff: cause instanceof Error ? cause.message : 'Unable to load staff.',
          }))
        );
    } else if (tab === 'episodes' && episodes === null && !sectionErrors.episodes) {
      fetchEpisodes(id)
        .then(setEpisodes)
        .catch((cause) =>
          setSectionErrors((current) => ({
            ...current,
            episodes: cause instanceof Error ? cause.message : 'Unable to load episodes.',
          }))
        );
    } else if (tab === 'details' && isAnime) {
      if (themes === null && !sectionErrors.themes) {
        fetchThemes(id)
          .then(setThemes)
          .catch((cause) =>
            setSectionErrors((current) => ({
              ...current,
              themes: cause instanceof Error ? cause.message : 'Unable to load themes.',
            }))
          );
      }
    } else if (tab === 'reviews' && reviewRows === null && !sectionErrors.reviews) {
      reviews(kind, id, 1)
        .then((response) => setReviewRows(Array.isArray(response.data) ? response.data : []))
        .catch((cause) =>
          setSectionErrors((current) => ({
            ...current,
            reviews: cause instanceof Error ? cause.message : 'Unable to load reviews.',
          }))
        );
    } else if (tab === 'related') {
      if (relatedRows === null && !sectionErrors.related) {
        relations(kind, id)
          .then((response) => setRelatedRows(Array.isArray(response.data) ? response.data : []))
          .catch((cause) =>
            setSectionErrors((current) => ({
              ...current,
              related: cause instanceof Error ? cause.message : 'Unable to load related entries.',
            }))
          );
      }
    }
  }, [tab, kind, id, isAnime, cast, staff, episodes, themes, reviewRows, relatedRows, sectionErrors]);

  /* --------------------------- mutations -------------------------- */
  const update = useCallback(
    async (patch: ListStatusUpdate) => {
      if (!item) return;
      const updated = await applyListUpdate(kind, item, patch);
      setItem(updated);
    },
    [kind, item]
  );

  const totalProgress = item
    ? kind === 'anime'
      ? item.episodes
      : item.chapters
    : undefined;

  const statusOptions = useMemo(
    () =>
      (isAnime ? ANIME_STATUS_LIST : MANGA_STATUS_LIST).map((key) => {
        const d = STATUS_DESCRIPTORS[key];
        return { key, label: d.label, apiValue: d.apiValue };
      }),
    [isAnime]
  );

  const malUrl = `https://myanimelist.net/${kind}/${id}`;

  const moreItems = useMemo(() => {
    const base = [
      { key: 'share', label: 'Share' },
      { key: 'browser', label: 'Open in browser' },
    ];
    if (item?.inList) base.push({ key: 'remove', label: 'Remove from list' });
    return base;
  }, [item?.inList]);

  const tabDefs = useMemo<TabDef[]>(() => {
    const defs: TabDef[] = [
      { key: 'general', label: 'General' },
      { key: 'details', label: 'Details' },
    ];
    if (isAnime) {
      defs.push({ key: 'episodes', label: 'Episodes' });
    }
    defs.push({ key: 'reviews', label: 'Reviews' }, { key: 'related', label: 'Related' });
    if (isAnime) defs.push({ key: 'cast', label: 'Cast' }, { key: 'staff', label: 'Staff' });
    return defs;
  }, [isAnime]);

  const tabSwipeResponder = useMemo(
    () => {
      const horizontalSwipe = (_event: unknown, gesture: { dx: number; dy: number }) =>
        Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3;
      const changeTabFromSwipe = (distance: number) => {
        if (Math.abs(distance) < 55) return;
        const currentIndex = tabDefs.findIndex((definition) => definition.key === tab);
        const direction = distance > 0 ? 1 : -1;
        const next = tabDefs[currentIndex + direction];
        if (next) setTab(next.key);
      };
      return PanResponder.create({
        onMoveShouldSetPanResponderCapture: horizontalSwipe,
        onMoveShouldSetPanResponder: horizontalSwipe,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_event, gesture) => changeTabFromSwipe(gesture.dx),
        onPanResponderTerminate: (_event, gesture) => changeTabFromSwipe(gesture.dx),
      });
    },
    [tab, tabDefs]
  );

  /* ----------------------------- render --------------------------- */
  const statusKey = item?.myStatus;
  const statusLabel = statusKey
    ? statusToString(statusToInt(statusKey), kind, item?.isRewatching)
    : isAnime
      ? 'Plan to watch'
      : 'Plan to read';
  const progressLabel = isAnime ? 'Watched' : 'Read';
  const changeProgress = (amount: number) => {
    if (!item) return;
    const next = Math.max(0, (item.myProgress ?? 0) + amount);
    void update({ progress: totalProgress ? Math.min(next, totalProgress) : next });
  };
  const retrySection = (section: 'episodes' | 'reviews') => {
    if (section === 'episodes') setEpisodes(null);
    else setReviewRows(null);
    setSectionErrors((current) => {
      const next = { ...current };
      delete next[section];
      return next;
    });
  };

  return (
    <View
      style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}
      {...tabSwipeResponder.panHandlers}>
      {details && item ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 45 + insets.bottom }}>
          <View
            style={[
              styles.header,
              {
                backgroundColor: theme.brush.detailsUpperBackground,
                elevation: 2,
                paddingTop: insets.top + 10,
              },
            ]}>
            <View style={styles.headerRow}>
              <Ripple
                accessibilityRole="button"
                accessibilityLabel="View poster full screen"
                onPress={() => setCoverOpen(true)}
                style={styles.coverButton}>
                <RemoteImage uri={item.imageUrl} style={styles.cover} />
              </Ripple>

              <View style={styles.detailContent}>
                <View style={styles.detailFields}>
                  <AppText size={theme.fontSize.big} weight="medium" color={theme.brush.text} numberOfLines={3}>
                    {details.title}
                  </AppText>
                  <Ripple
                    accessibilityRole="button"
                    accessibilityLabel={`Edit status: ${statusLabel}`}
                    onPress={() => setDialog('status')}
                    style={styles.statusLine}>
                    <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>Status</AppText>
                    <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text} numberOfLines={1}>
                      {statusLabel}
                    </AppText>
                  </Ripple>
                  <Ripple
                    accessibilityRole="button"
                    accessibilityLabel="Edit score"
                    onPress={() => setDialog('score')}
                    style={styles.scoreLine}>
                    <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>Rating</AppText>
                    <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
                      {item.myScore ? `${item.myScore}/10` : '—/10'}
                    </AppText>
                  </Ripple>
                  <View style={styles.progressRow}>
                    <Ripple
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${progressLabel.toLowerCase()} progress`}
                      onPress={() => {
                        setProgressValue(item.myProgress ?? 0);
                        setDialog('progress');
                      }}
                      style={styles.progressValue}>
                      <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                        {progressLabel}
                      </AppText>
                      <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
                        {`${item.myProgress ?? 0}/${totalProgress ?? '?'}`}
                      </AppText>
                    </Ripple>
                    <View style={styles.progressButtons}>
                      <Ripple
                        accessibilityRole="button"
                        accessibilityLabel={`Decrease ${progressLabel.toLowerCase()}`}
                        onPress={() => changeProgress(-1)}
                        style={[styles.progressStep, { backgroundColor: theme.accentColor, borderColor: theme.accentColor }]}>
                        <AppIcon name="minus" size={16} color="#fff" />
                      </Ripple>
                      <Ripple
                        accessibilityRole="button"
                        accessibilityLabel={`Increase ${progressLabel.toLowerCase()}`}
                        onPress={() => changeProgress(1)}
                        style={styles.progressStep}>
                        <AppIcon name="add" size={16} color={theme.brush.text} />
                      </Ripple>
                    </View>
                  </View>
                  {kind === 'manga' && item.inList ? (
                    <Ripple
                      onPress={() => {
                        setVolumeValue(item.myVolumes ?? 0);
                        setDialog('volumes');
                      }}
                      style={styles.volumesLine}>
                      <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>Volumes</AppText>
                      <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
                        {`${item.myVolumes ?? 0}/${item.volumes ?? '?'}`}
                      </AppText>
                    </Ripple>
                  ) : null}
                  {!item.inList ? (
                    <Ripple
                      onPress={() => void update({ status: isAnime ? 'plan_to_watch' : 'plan_to_read' })}
                      style={[styles.addButton, { backgroundColor: theme.accentColor }]}>
                      <AppIcon name="add" size={18} color="#fff" />
                      <AppText size={theme.fontSize.small} weight="medium" color="#fff">Add to my list</AppText>
                    </Ripple>
                  ) : null}
                </View>
                <View style={styles.favMore}>
                  <IconButton
                    icon={favourite ? 'favourite' : 'unfavourite'}
                    color={favourite ? '#FFD54F' : theme.brush.settingsSubtitle}
                    onPress={() =>
                      setFavoriteStatusError(
                        'MAL requires website verification to change favorites. No changes were made.',
                      )
                    }
                  />
                  <View ref={moreRef} collapsable={false}>
                    <IconButton
                      icon="more_vertical"
                      onPress={() => {
                        void measureAnchor(moreRef).then((rect) => rect && setMoreAnchor(rect));
                      }}
                    />
                  </View>
                </View>
                {favoriteStatusError ? (
                  <AppText size={theme.fontSize.small} color={theme.semantic.notificationRed}>
                    {favoriteStatusError}
                  </AppText>
                ) : null}
              </View>
            </View>
          </View>

          <View>
            <TabStrip tabs={tabDefs} activeKey={tab} onChange={setTab} height={25} />
            <View style={{ backgroundColor: theme.brush.detailsBackground }}>
              {tab === 'general' ? (
                <GeneralTab
                  details={details}
                  item={item}
                  kind={kind}
                  releasedEpisodeCount={releasedEpisodeCount}
                  releasedCountError={sectionErrors.releasedCount}
                  onEditDates={() => {
                    setStartDateValue(item.startDate ?? '');
                    setFinishDateValue(item.finishDate ?? '');
                    setDateError(null);
                    setDialog('dates');
                  }}
                />
              ) : null}
              {tab === 'details' ? (
                <DetailsTab details={details} kind={kind} themes={themes} themesError={sectionErrors.themes} />
              ) : null}
              {tab === 'episodes' ? (
                <EpisodesTab
                  episodes={episodes}
                  error={sectionErrors.episodes}
                  onRetry={() => retrySection('episodes')}
                />
              ) : null}
              {tab === 'reviews' ? (
                <ReviewsTab
                  rows={reviewRows}
                  title={details.title}
                  error={sectionErrors.reviews}
                  onRetry={() => retrySection('reviews')}
                />
              ) : null}
              {tab === 'related' ? (
                <RelatedTab
                  rows={relatedRows}
                  details={details}
                  kind={kind}
                  detailsPath={detailsPath}
                  characterDetailsPath={characterDetailsPath}
                  personDetailsPath={personDetailsPath}
                  relationError={sectionErrors.related}
                />
              ) : null}
              {tab === 'cast' ? (
                <CastTab
                  cast={cast}
                  personDetailsPath={personDetailsPath}
                  characterDetailsPath={characterDetailsPath}
                  error={sectionErrors.cast}
                />
              ) : null}
              {tab === 'staff' ? <StaffTab staff={staff} personDetailsPath={personDetailsPath} error={sectionErrors.staff} /> : null}
            </View>
          </View>
        </ScrollView>
      ) : null}

      <Modal
        visible={coverOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setCoverOpen(false)}>
        <View style={styles.coverModal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close full-screen poster"
            onPress={() => setCoverOpen(false)}
            style={styles.coverClose}>
            <AppIcon name="close" size={26} color="#fff" />
          </Pressable>
          <RemoteImage uri={item?.imageUrl} style={styles.fullCover} contentFit="contain" />
        </View>
      </Modal>

      {failed ? (
        <EmptyState
          icon="eye_cross"
          title="Could not load details"
          message={`${kind} #${id}`}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <LoadingOverlay visible={loading} />

      <Flyout
        visible={moreAnchor !== null}
        anchor={moreAnchor}
        items={moreItems}
        alignEnd
        onSelect={(key) => {
          if (key === 'share') {
            void Share.share({ title: details?.title, message: `${details?.title ?? ''}\n${malUrl}` });
          } else if (key === 'browser') {
            void Linking.openURL(malUrl);
          } else if (key === 'remove' && item) {
            void (async () => {
              const cleared = await removeEntry(kind, item);
              setItem(cleared);
            })();
          }
        }}
        onClose={() => setMoreAnchor(null)}
      />

      <OptionsDialog
        visible={dialog === 'status'}
        title="Status"
        options={statusOptions.map((o) => ({ key: o.key, label: o.label }))}
        selectedKey={statusKey}
        onSelect={(key) => {
          const opt = statusOptions.find((o) => o.key === key);
          setDialog(null);
          if (opt) void update({ status: opt.apiValue });
        }}
        onCancel={() => setDialog(null)}
      />

      <OptionsDialog
        visible={dialog === 'score'}
        title="Score"
        options={SCORE_OPTIONS}
        selectedKey={item ? String(item.myScore ?? 0) : undefined}
        onSelect={(key) => {
          setDialog(null);
          void update({ score: Number(key) });
        }}
        onCancel={() => setDialog(null)}
      />

      <ProgressDialog
        visible={dialog === 'progress'}
        title={isAnime ? 'Watched episodes' : 'Read chapters'}
        value={progressValue}
        total={totalProgress}
        onChange={setProgressValue}
        onConfirm={() => {
          setDialog(null);
          void update({ progress: progressValue });
        }}
        onCancel={() => setDialog(null)}
      />

      <ProgressDialog
        visible={dialog === 'volumes'}
        title="Read volumes"
        value={volumeValue}
        total={item?.volumes}
        onChange={setVolumeValue}
        onConfirm={() => {
          setDialog(null);
          void update({ volumes: volumeValue });
        }}
        onCancel={() => setDialog(null)}
      />

      <Modal
        transparent
        visible={dialog === 'dates'}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setDialog(null)}
      >
        <View style={styles.dateModalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDialog(null)} />
          <View style={[styles.dateModal, { backgroundColor: theme.brush.flyoutBackground }]}>
            <AppText size={theme.fontSize.dialogTitle} color={theme.brush.text}>
              My dates
            </AppText>
            <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
              Enter dates as YYYY-MM-DD. Leave blank to clear a date.
            </AppText>
            <TextInput
              accessibilityLabel="My start date"
              value={startDateValue}
              onChangeText={setStartDateValue}
              placeholder="Start date (YYYY-MM-DD)"
              placeholderTextColor={theme.brush.settingsSubtitle}
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              style={[styles.dateInput, { color: theme.brush.text, borderColor: theme.brush.detailsGeneralBorder }]}
            />
            <TextInput
              accessibilityLabel="My end date"
              value={finishDateValue}
              onChangeText={setFinishDateValue}
              placeholder="End date (YYYY-MM-DD)"
              placeholderTextColor={theme.brush.settingsSubtitle}
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              style={[styles.dateInput, { color: theme.brush.text, borderColor: theme.brush.detailsGeneralBorder }]}
            />
            {dateError ? (
              <AppText size={theme.fontSize.small} color={theme.accentDark}>
                {dateError}
              </AppText>
            ) : null}
            <View style={styles.dateActions}>
              <Ripple onPress={() => setDialog(null)} style={styles.dateAction}>
                <AppText size={theme.fontSize.normal} color={theme.accentColor}>
                  CANCEL
                </AppText>
              </Ripple>
              <Ripple
                onPress={() => {
                  const start = startDateValue.trim();
                  const finish = finishDateValue.trim();
                  if (!isValidOptionalDate(start) || !isValidOptionalDate(finish)) {
                    setDateError('Use a valid YYYY-MM-DD date, or leave the field blank.');
                    return;
                  }
                  if (start && finish && start > finish) {
                    setDateError('The start date must be on or before the end date.');
                    return;
                  }
                  setDialog(null);
                  void update({ startDate: start, finishDate: finish });
                }}
                style={styles.dateAction}
              >
                <AppText size={theme.fontSize.normal} color={theme.accentColor} weight="medium">
                  SAVE
                </AppText>
              </Ripple>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Tabs                                                                */
/* ------------------------------------------------------------------ */

/** Two-column alternating info rows with accent rail (GeneralTab.xml). */
function InfoGrid({ left, right }: { left: InfoCell[]; right: InfoCell[] }) {
  const theme = useTheme();
  const row = (cell: InfoCell, idx: number, railSide: 'left' | 'right') => {
    const [label, value, onPress] = cell;
    const style = [
      styles.infoRow,
      {
        backgroundColor: idx % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2,
        borderColor: theme.brush.detailsGeneralBorder,
        borderLeftWidth: 2,
        borderLeftColor: railSide === 'left' ? theme.accentColor : theme.brush.detailsGeneralBorder,
      },
    ];
    const content = (
      <>
        <AppText size={theme.fontSize.tiny} color={theme.brush.settingsSubtitle}>
          {label}
        </AppText>
        <AppText size={theme.fontSize.small} color={theme.brush.text} weight="medium" numberOfLines={2}>
          {value}
        </AppText>
      </>
    );
    return onPress ? (
      <Ripple key={label} onPress={onPress} style={style}>{content}</Ripple>
    ) : (
      <View key={label} style={style}>{content}</View>
    );
  };
  return (
    <View style={styles.infoGrid}>
      <View style={{ flex: 1 }}>{left.map((cell, i) => row(cell, i, 'left'))}</View>
      <View style={{ flex: 1 }}>{right.map((cell, i) => row(cell, i, 'right'))}</View>
    </View>
  );
}

function GeneralTab({
  details,
  item,
  kind,
  releasedEpisodeCount,
  releasedCountError,
  onEditDates,
}: {
  details: MalDetails;
  item: LibraryItem;
  kind: ListKind;
  releasedEpisodeCount: number | null | undefined;
  releasedCountError?: string;
  onEditDates: () => void;
}) {
  const theme = useTheme();
  const isAnime = kind === 'anime';
  const rawStatus = details.status?.toLowerCase().replace(/_/g, ' ');
  const status =
    isAnime && rawStatus === 'currently airing'
      ? `Currently Airing (${releasedEpisodeCount ?? '?'} out)`
      : titleCase(details.status);
  const left: InfoCell[] = [
    [isAnime ? 'Episodes' : 'Chapters', isAnime ? String(details.num_episodes ?? '?') : String(details.num_chapters ?? '?')],
    ['Score', details.mean != null ? String(details.mean) : '—'],
    ['Start', prettyDate(details.start_date)],
  ];
  const right: InfoCell[] = [
    ['Type', mediaTypeLabel(details.media_type)],
    ['Status', status],
    ['End', prettyDate(details.end_date)],
  ];
  if (!isAnime && details.num_volumes != null) {
    left.push(['Volumes', String(details.num_volumes)]);
  }
  if (item.inList) {
    left.push(['My Start', prettyDate(item.startDate), onEditDates]);
    right.push(['My End', prettyDate(item.finishDate), onEditDates]);
  }
  return (
    <View style={styles.tabContent}>
      <InfoGrid left={left} right={right} />
      {releasedCountError ? (
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          Could not load the current episode count: {releasedCountError}
        </AppText>
      ) : null}
      <View style={[styles.contentCard, { backgroundColor: theme.brush.rowAlternate1 }]}>
        <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.sectionHeading}>
          Synopsis
        </AppText>
        <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.synopsisText}>
          {details.synopsis ?? 'No synopsis available.'}
        </AppText>
      </View>
    </View>
  );
}

function DetailsTab({
  details,
  kind,
  themes,
  themesError,
}: {
  details: MalDetails;
  kind: ListKind;
  themes: ThemeList | null;
  themesError?: string;
}) {
  const theme = useTheme();
  const isAnime = kind === 'anime';
  const left: [string, string][] = [
    ['Rank', details.rank != null ? `#${details.rank}` : '—'],
    ['Popularity', details.popularity != null ? `#${details.popularity}` : '—'],
    ['Members', details.num_list_users != null ? String(details.num_list_users) : '—'],
    ...(isAnime ? [['Episodes', String(details.num_episodes ?? '?')] as [string, string]] : []),
  ];
  const right: [string, string][] = [
    ['Source', capitalizeWords(details.source)],
    ['Duration', details.duration ?? '—'],
    ['Rating', ratingLabel(details.rating)],
    ['Studios', details.studios?.map((s) => s.name).join(', ') || '—'],
  ];
  return (
    <View style={styles.tabContent}>
      <InfoGrid left={left} right={right} />

      {details.genres && details.genres.length > 0 ? (
        <View style={[styles.contentCard, { backgroundColor: theme.brush.rowAlternate1 }]}>
          <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.sectionHeading}>
            Genres
          </AppText>
          <View style={styles.genresRow}>
            {details.genres.map((g) => (
              <View key={g.id} style={[styles.genreChip, { backgroundColor: theme.accentDark }]}>
                <AppText size={theme.fontSize.small} color="#fff">
                  {g.name}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {isAnime && themesError ? (
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          Could not load opening and ending themes: {themesError}
        </AppText>
      ) : null}
      {isAnime && themes ? (
        <View style={styles.themesRow}>
          <ThemeSection title="Opening themes" entries={themes.openings} />
          <ThemeSection title="Ending themes" entries={themes.endings} />
        </View>
      ) : null}

    </View>
  );
}

function ThemeSection({ title, entries }: { title: string; entries: string[] }) {
  const theme = useTheme();
  return (
    <View style={styles.themeSection}>
      <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.sectionHeading}>
        {title}
      </AppText>
      {entries.length === 0 ? (
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>No theme information available.</AppText>
      ) : entries.map((entry, index) => (
        <AppText
          key={`${index}-${entry}`}
          size={theme.fontSize.small}
          color={theme.brush.text}
          style={styles.themeEntry}>
          {entry}
        </AppText>
      ))}
    </View>
  );
}

function EpisodesTab({
  episodes,
  error,
  onRetry,
}: {
  episodes: EpisodeRowData[] | null;
  error?: string;
  onRetry: () => void;
}) {
  const theme = useTheme();
  if (error) {
    return (
      <View style={styles.sectionError}>
        <EmptyState icon="list" title="Could not load episodes" message={error} />
        <RetryButton onPress={onRetry} />
      </View>
    );
  }
  if (episodes === null) {
    return (
      <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
        Loading episodes...
      </AppText>
    );
  }
  if (episodes.length === 0) return <EmptyState icon="list" title="No episodes listed" />;
  return (
    <View style={styles.episodeList}>
      {episodes.map((episode, index) => (
        <View
          key={episode.id}
          style={[
            styles.episodeRow,
            { backgroundColor: index % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2 },
          ]}>
          <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.episodeTitle} numberOfLines={2}>
            {index + 1}. {episode.title}
          </AppText>
          {episode.filler ? <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>Filler</AppText> : null}
          {episode.recap ? <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>Recap</AppText> : null}
        </View>
      ))}
    </View>
  );
}

function ReviewsTab({
  rows,
  title,
  error,
  onRetry,
}: {
  rows: TenraiReview[] | null;
  title: string;
  error?: string;
  onRetry: () => void;
}) {
  const theme = useTheme();
  if (error) {
    return (
      <View style={styles.sectionError}>
        <EmptyState icon="newspaper" title="Could not load reviews" message={error} />
        <RetryButton onPress={onRetry} />
      </View>
    );
  }
  if (rows === null) {
    return (
      <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
        Loading...
      </AppText>
    );
  }
  if (rows.length === 0) {
    return <EmptyState icon="newspaper" title="No reviews" message={title} />;
  }
  return (
    <View style={styles.reviewList}>
      {rows.map((row, idx) => (
        <ReviewCard key={row.mal_id} row={row} index={idx} />
      ))}
    </View>
  );
}

function RetryButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Ripple onPress={onPress} style={styles.retryButton}>
      <AppText size={theme.fontSize.small} weight="medium" color={theme.accentColor}>
        Try again
      </AppText>
    </Ripple>
  );
}

function ReviewCard({ row, index }: { row: TenraiReview; index: number }) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const review = row.review?.trim() || 'This review has no text.';
  const needsExpansion = review.length > 420;
  return (
    <View
      style={[
        styles.reviewCard,
        { backgroundColor: index % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2 },
      ]}>
      <View style={styles.reviewHeading}>
        <View style={styles.reviewAuthorBlock}>
          <AppText size={theme.fontSize.normal} color={theme.brush.text} weight="medium" numberOfLines={1}>
            {row.user?.username || 'MAL member'}
          </AppText>
          {row.date ? (
            <AppText size={theme.fontSize.tiny} color={theme.brush.settingsSubtitle}>
              {row.date.slice(0, 10)}
            </AppText>
          ) : null}
        </View>
        <View style={[styles.reviewScore, { backgroundColor: theme.brush.detailsBackground }]}>
          <AppIcon name="favourite" size={12} color="#FFD54F" />
          <AppText size={theme.fontSize.small} weight="medium" color={theme.brush.text}>
            {row.score ?? '—'}
          </AppText>
        </View>
      </View>
      <AppText
        size={theme.fontSize.normal}
        color={theme.brush.text}
        style={styles.reviewText}
        numberOfLines={expanded ? undefined : 7}>
        {review}
      </AppText>
      {needsExpansion ? (
        <Ripple onPress={() => setExpanded((value) => !value)} style={styles.readMoreButton}>
          <AppText size={theme.fontSize.small} weight="medium" color={theme.accentColor}>
            {expanded ? 'Show less' : 'Read full review'}
          </AppText>
        </Ripple>
      ) : null}
    </View>
  );
}

function RelatedTab({
  rows,
  details,
  kind,
  detailsPath,
  characterDetailsPath,
  personDetailsPath,
  relationError,
}: {
  rows: RelationGroup[] | null;
  details: MalDetails;
  kind: ListKind;
  detailsPath: DetailsRoute;
  characterDetailsPath: CharacterDetailsRoute;
  personDetailsPath: PersonDetailsRoute;
  relationError?: string;
}) {
  const theme = useTheme();
  const entries: { id: number; title: string; relation: string; kind: ListKind; image?: string }[] = [];
  for (const group of rows ?? []) {
    for (const entry of group.entry ?? []) {
      entries.push({
        id: entry.mal_id,
        title: entry.name,
        relation: group.relation ?? '',
        kind: entry.type === 'manga' ? 'manga' : 'anime',
        image: entry.images?.jpg?.large_image_url ?? entry.images?.jpg?.image_url,
      });
    }
  }
  if (entries.length === 0 && rows !== null && !relationError) {
    for (const entry of details.related_anime ?? []) {
      entries.push({ id: entry.id, title: entry.title, relation: entry.type, kind: 'anime' });
    }
    for (const entry of details.related_manga ?? []) {
      entries.push({ id: entry.id, title: entry.title, relation: entry.type, kind: 'manga' });
    }
  }
  const groupedEntries: Record<ListKind, typeof entries> = {
    anime: entries.filter((entry) => entry.kind === 'anime'),
    manga: entries.filter((entry) => entry.kind === 'manga'),
  };

  return (
    <View style={styles.relatedContent}>
      {relationError ? (
        <EmptyState icon="link_chain" title="Could not load related entries" message={relationError} />
      ) : rows === null ? (
        <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>Loading...</AppText>
      ) : entries.length === 0 ? (
        <AppText size={theme.fontSize.normal} color={theme.brush.settingsSubtitle} style={styles.rowPad}>No related entries found.</AppText>
      ) : (
        (['anime', 'manga'] as const).map((entryKind) => (
          <View key={entryKind} style={styles.relatedGroup}>
            <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.relatedHeading}>
              {entryKind === 'anime' ? 'Anime' : 'Manga'}
            </AppText>
            {groupedEntries[entryKind].length === 0 ? (
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} style={styles.rowPad}>
                No related {entryKind} found.
              </AppText>
            ) : groupedEntries[entryKind].map((entry, idx) => (
              <Ripple
                key={`${entry.kind}-${entry.id}-${idx}`}
                style={[
                  styles.relatedRow,
                  {
                    backgroundColor: idx % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2,
                    borderLeftWidth: 2,
                    borderLeftColor: theme.accentColor,
                  },
                ]}
                onPress={() =>
                  router.push({
                    pathname: detailsPath,
                    params: { kind: entry.kind, id: String(entry.id), title: entry.title },
                  })
                }>
                <RemoteImage uri={entry.image} style={styles.relatedImage} />
                <View style={styles.relatedText}>
                  <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text} numberOfLines={2}>
                    {entry.title}
                  </AppText>
                  <AppText size={theme.fontSize.small} color={theme.accentDark}>
                    {entry.relation}
                  </AppText>
                </View>
                <AppIcon name={entry.kind === 'anime' ? 'list' : 'books'} size={18} color={theme.brush.settingsSubtitle} />
              </Ripple>
            ))}
          </View>
        ))
      )}
    </View>
  );
}

function CastTab({
  cast,
  characterDetailsPath,
  personDetailsPath,
  error,
}: {
  cast: CharacterActorPair[] | null;
  characterDetailsPath: CharacterDetailsRoute;
  personDetailsPath: PersonDetailsRoute;
  error?: string;
}) {
  const theme = useTheme();
  if (error) {
    return <EmptyState icon="account" title="Could not load cast" message={error} />;
  }
  if (cast === null) {
    return (
      <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
        Loading...
      </AppText>
    );
  }
  if (cast.length === 0) {
    return <EmptyState icon="account" title="No cast info" />;
  }
  return (
    <View>
      {cast.map((c, idx) => (
        <View
          key={idx}
          style={[
            styles.castRow,
            {
              backgroundColor: idx % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2,
              borderLeftWidth: 2,
              borderLeftColor: theme.accentColor,
            },
          ]}>
          <Ripple
            disabled={!c.characterId}
            onPress={() => {
              if (c.characterId) {
                router.push({
                  pathname: characterDetailsPath,
                  params: { id: String(c.characterId), title: c.characterName },
                });
              }
            }}
            style={styles.castPerson}>
            <RemoteImage uri={c.characterImage} style={styles.castImage} />
            <View style={{ flex: 1, paddingHorizontal: 8 }}>
              <AppText size={theme.fontSize.normal} color={theme.brush.text}>
                {c.characterName}
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.accentDark} italic>
                {c.characterRole ?? ''}
              </AppText>
            </View>
          </Ripple>
          <Ripple
            disabled={!c.actorId}
            onPress={() => {
              if (c.actorId) {
                router.push({
                  pathname: personDetailsPath,
                  params: { id: String(c.actorId), title: c.actorName },
                });
              }
            }}
            style={styles.castPerson}>
            <RemoteImage uri={c.actorImage} style={styles.castImage} />
            <View style={{ flex: 1, paddingHorizontal: 8 }}>
              <AppText size={theme.fontSize.normal} color={theme.brush.text}>
                {c.actorName}
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.accentDark} italic>
                {c.actorLanguage ?? ''}
              </AppText>
            </View>
          </Ripple>
        </View>
      ))}
    </View>
  );
}

function StaffTab({
  staff,
  personDetailsPath,
  error,
}: {
  staff: StaffGroup | null;
  personDetailsPath: PersonDetailsRoute;
  error?: string;
}) {
  const theme = useTheme();
  if (error) {
    return <EmptyState icon="account" title="Could not load staff" message={error} />;
  }
  if (staff === null) {
    return (
      <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
        Loading...
      </AppText>
    );
  }
  if (staff.positions.length === 0) {
    return <EmptyState icon="account" title="No staff info" />;
  }
  return (
    <View>
      {staff.positions.map((position) => (
        <View key={position.name} style={[styles.staffGroup, { backgroundColor: theme.brush.rowAlternate1 }]}>
          <AppText size={theme.fontSize.small} weight="medium" color={theme.accentDark} style={styles.staffGroupTitle}>
            {position.name}
          </AppText>
          <View style={styles.staffPeople}>
            {position.people.map((p) => (
            <Ripple
              key={p.id ?? p.name}
              disabled={!p.id}
              onPress={() => {
                if (p.id) {
                  router.push({
                    pathname: personDetailsPath,
                    params: { id: String(p.id), title: p.name },
                  });
                }
              }}
              style={[styles.staffPerson, { backgroundColor: theme.brush.detailsBackground }]}>
              <RemoteImage uri={p.image} style={styles.staffImage} radius={6} />
              <View style={styles.relatedText}>
                <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
                  {p.name}
                </AppText>
                <AppText size={theme.fontSize.tiny} color={theme.brush.settingsSubtitle}>
                  {p.positions.join(' · ')}
                </AppText>
              </View>
              <AppText size={theme.fontSize.big} color={theme.brush.settingsSubtitle}>›</AppText>
            </Ripple>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 4 },
  headerRow: { flexDirection: 'row', minHeight: 210, gap: 12 },
  coverButton: { width: 140, height: 210, flexShrink: 0 },
  cover: { width: 140, height: 210 },
  detailContent: { flex: 1, minWidth: 0, justifyContent: 'space-between' },
  detailFields: { gap: 3 },
  statusLine: {
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  scoreLine: {
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  progressRow: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 7 },
  progressValue: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  progressButtons: { flexDirection: 'row', alignItems: 'center', gap: 5, marginLeft: 'auto' },
  progressStep: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#88888888',
  },
  volumesLine: { minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  coverModal: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  addButton: {
    minHeight: 34,
    borderRadius: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  favMore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: 34,
  },
  tabContent: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 36, gap: 10 },
  infoGrid: { flexDirection: 'row', gap: 8 },
  infoRow: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginBottom: 6,
    borderRadius: 7,
  },
  contentCard: { padding: 12, borderRadius: 9, gap: 8 },
  sectionHeading: { marginBottom: 2 },
  synopsisText: { lineHeight: 21 },
  themesRow: { gap: 10 },
  themeSection: { gap: 5, paddingVertical: 3 },
  themeEntry: { lineHeight: 19, paddingLeft: 8 },
  dateModalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  dateModal: { width: '100%', maxWidth: 380, borderRadius: 14, padding: 20, gap: 12, elevation: 10 },
  dateInput: { minHeight: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12 },
  dateActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4, marginTop: 4 },
  dateAction: { minWidth: 80, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  rowPad: { paddingHorizontal: 10, paddingBottom: 6 },
  genresRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  genreChip: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  episodeList: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 30 },
  sectionError: { flex: 1, alignItems: 'center', paddingBottom: 16 },
  retryButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18 },
  episodeRow: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#88888855',
  },
  episodeTitle: { flex: 1 },
  reviewList: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 30, gap: 8 },
  reviewCard: { padding: 12, borderRadius: 9 },
  reviewHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  reviewAuthorBlock: { flex: 1, gap: 2 },
  reviewScore: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12 },
  reviewText: { marginTop: 10, lineHeight: 21 },
  readMoreButton: { alignSelf: 'flex-start', paddingTop: 8, paddingRight: 12 },
  relatedContent: { paddingBottom: 10 },
  relatedGroup: { marginBottom: 8 },
  relatedHeading: { paddingHorizontal: 10, paddingTop: 12, paddingBottom: 6 },
  relatedRow: { minHeight: 84, flexDirection: 'row', alignItems: 'center', padding: 9, marginBottom: 6, gap: 11, borderRadius: 8 },
  relatedImage: { width: 54, height: 72, borderRadius: 5 },
  relatedText: { flex: 1, gap: 4 },
  castRow: { flexDirection: 'row', alignItems: 'center', padding: 8, marginBottom: 5, borderRadius: 8, gap: 10 },
  castPerson: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  castImage: { width: 48, height: 66, borderRadius: 5 },
  staffGroup: { marginHorizontal: 10, marginTop: 10, padding: 10, borderRadius: 9 },
  staffGroupTitle: { marginBottom: 8 },
  staffPeople: { gap: 6 },
  staffPerson: { minHeight: 70, flexDirection: 'row', alignItems: 'center', padding: 8, borderRadius: 7, gap: 10 },
  staffImage: { width: 42, height: 54 },
  coverClose: { position: 'absolute', top: 44, right: 18, zIndex: 2, padding: 10 },
  fullCover: { width: '100%', height: '85%' },
});
