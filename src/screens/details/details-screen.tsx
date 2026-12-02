import { router, useLocalSearchParams, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { applyListUpdate, removeEntry } from '@/api/library';
import { fetchDetails, ListStatusUpdate, MalDetails } from '@/api/mal';
import { statusToInt, statusToString } from '@/api/status';
import { availableEpisodeCount, recommendations, RelationGroup, relations, reviews } from '@/api/tenrai';
import {
  ANIME_STATUS_LIST,
  LibraryItem,
  ListKind,
  MANGA_STATUS_LIST,
  STATUS_DESCRIPTORS,
  StatusKey,
} from '@/api/types';
import { AppBar } from '@/components/shell/app-bar';
import { useOpenDrawer } from '@/components/shell/use-open-drawer';
import { AppIcon } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { IconButton, IncDecButtons } from '@/components/ui/buttons';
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

function DetailMetric({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Ripple onPress={onPress} style={styles.detailMetric}>
      <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
        {label}
      </AppText>
      <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text} numberOfLines={1}>
        {value}
      </AppText>
    </Ripple>
  );
}

function isValidOptionalDate(value: string): boolean {
  if (!value.trim()) return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

type DialogKind = 'status' | 'score' | 'progress' | 'volumes' | 'dates' | null;
type DetailsRoute = '/anime/details' | '/manga/details' | '/details';

/** `?kind=anime|manga&id=…&title=…` (`AnimeDetailsPageNavigationArgs`). */
export function DetailsScreen() {
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const kind: ListKind = params.kind === 'manga' ? 'manga' : 'anime';
  const id = Number(params.id);

  return <DetailsScreenContent key={`${kind}-${id}`} kind={kind} id={id} />;
}

function DetailsScreenContent({ kind, id }: { kind: ListKind; id: number }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const openDrawer = useOpenDrawer();
  const pathname = usePathname();
  const detailsPath: DetailsRoute =
    pathname === '/anime' || pathname.startsWith('/anime/')
      ? '/anime/details'
      : pathname === '/manga' || pathname.startsWith('/manga/')
        ? '/manga/details'
        : '/details';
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
  const [moreAnchor, setMoreAnchor] = useState<FlyoutRect | null>(null);
  const moreRef = useRef<View | null>(null);

  /* --------------------- lazily loaded sections -------------------- */
  const [cast, setCast] = useState<CharacterActorPair[] | null>(null);
  const [staff, setStaff] = useState<StaffGroup | null>(null);
  const [episodes, setEpisodes] = useState<EpisodeRowData[] | null>(null);
  const [themes, setThemes] = useState<ThemeList | null>(null);
  const [reviewRows, setReviewRows] = useState<Record<string, unknown>[] | null>(null);
  const [recoms, setRecoms] = useState<Record<string, unknown>[] | null>(null);
  const [relatedRows, setRelatedRows] = useState<RelationGroup[] | null>(null);
  const [releasedEpisodeCount, setReleasedEpisodeCount] = useState<number | null | undefined>(undefined);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<string, string>>>({});

  const [forceToken, setForceToken] = useState(0);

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
  }, [kind, id, forceToken]);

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
          episodes: cause instanceof Error ? cause.message : 'Unable to load released episode count.',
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
    } else if (tab === 'details' && isAnime) {
      if (episodes === null) fetchEpisodes(id).then(setEpisodes).catch(() => setEpisodes([]));
      if (themes === null) fetchThemes(id).then(setThemes).catch(() => setThemes({ openings: [], endings: [] }));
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
      if (recoms === null && !sectionErrors.recoms) {
        recommendations(kind, id)
          .then((response) => setRecoms(Array.isArray(response.data) ? response.data : []))
          .catch((cause) =>
            setSectionErrors((current) => ({
              ...current,
              recoms: cause instanceof Error ? cause.message : 'Unable to load recommendations.',
            }))
          );
      }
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
  }, [tab, kind, id, isAnime, cast, staff, episodes, themes, reviewRows, recoms, relatedRows, sectionErrors]);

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
      { key: 'reviews', label: 'Reviews' },
      { key: 'related', label: 'Related' },
    ];
    if (isAnime) {
      defs.push({ key: 'cast', label: 'Cast' }, { key: 'staff', label: 'Staff' });
    }
    return defs;
  }, [isAnime]);

  /* ----------------------------- render --------------------------- */
  const statusKey = item?.myStatus;
  const statusLabel = statusKey
    ? statusToString(statusToInt(statusKey), kind, item?.isRewatching)
    : isAnime
      ? 'Plan to watch'
      : 'Plan to read';

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar
        title="Details"
        onMenuPress={openDrawer}
        onRefresh={() => setForceToken((t) => t + 1)}
      />

      {details && item ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 45 + insets.bottom }}>
          {/* ---------- upper header (140dp, detailsUpperBackground) ---------- */}
          <View
            style={[
              styles.header,
              { backgroundColor: theme.brush.detailsUpperBackground, elevation: 2 },
            ]}>
            <View style={styles.headerRow}>
              <View>
                <RemoteImage uri={item.imageUrl} style={styles.cover} />
                <View style={[styles.coverUnderline, { backgroundColor: theme.accentColor }]} />
              </View>

              <View style={styles.detailContent}>
                <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} numberOfLines={3}>
                  {details.title}
                </AppText>
                {item.inList ? (
                  <>
                    <View style={styles.myListPanel}>
                      <DetailMetric
                        label="Score"
                        value={item.myScore ? `${item.myScore}/10` : '—'}
                        onPress={() => setDialog('score')}
                      />
                      <DetailMetric
                        label="Status"
                        value={statusLabel}
                        onPress={() => setDialog('status')}
                      />
                      <DetailMetric
                        label={isAnime ? 'Watched' : 'Read'}
                        value={`${item.myProgress ?? 0}/${totalProgress ?? '?'}`}
                        onPress={() => {
                          setProgressValue(item.myProgress ?? 0);
                          setDialog('progress');
                        }}
                      />
                      {kind === 'manga' ? (
                        <DetailMetric
                          label="Volumes"
                          value={`${item.myVolumes ?? 0}/${item.volumes ?? '?'}`}
                          onPress={() => {
                            setVolumeValue(item.myVolumes ?? 0);
                            setDialog('volumes');
                          }}
                        />
                      ) : null}
                    </View>
                    <IncDecButtons
                      style={styles.incDec}
                      onIncrement={() =>
                        void update({
                          progress: totalProgress
                            ? Math.min((item.myProgress ?? 0) + 1, totalProgress)
                            : (item.myProgress ?? 0) + 1,
                        })
                      }
                      onDecrement={() =>
                        void update({ progress: Math.max(0, (item.myProgress ?? 0) - 1) })
                      }
                    />
                  </>
                ) : (
                  <View style={styles.addSection}>
                    <AppText size={theme.fontSize.small} color={theme.accentColor} style={{ marginBottom: 8 }}>
                      Not on your list yet
                    </AppText>
                    <Ripple
                      onPress={() =>
                        void update({ status: isAnime ? 'plan_to_watch' : 'plan_to_read' })
                      }
                      style={[styles.addButton, { backgroundColor: theme.brush.detailsUpperBackground, borderColor: theme.accentColor }]}>
                      <AppIcon name="add" size={24} color={theme.brush.text} />
                      <AppText size={theme.fontSize.normal} color={theme.brush.text}>
                        Add to my list
                      </AppText>
                    </Ripple>
                  </View>
                )}
              </View>
            </View>

            {/* favourite + more */}
            <View style={styles.favMore}>
              <IconButton
                icon={favourite ? 'favourite' : 'unfavourite'}
                onPress={() => setFavourite((v) => !v)}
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
          </View>

          <TabStrip tabs={tabDefs} activeKey={tab} onChange={setTab} height={25} />

          <View style={{ backgroundColor: theme.brush.detailsBackground }}>
            {tab === 'general' ? (
              <GeneralTab
                details={details}
                item={item}
                kind={kind}
                releasedEpisodeCount={releasedEpisodeCount}
                onEditDates={() => {
                  setStartDateValue(item.startDate ?? '');
                  setFinishDateValue(item.finishDate ?? '');
                  setDateError(null);
                  setDialog('dates');
                }}
              />
            ) : null}
            {tab === 'details' ? (
              <DetailsTab details={details} item={item} kind={kind} episodes={episodes} themes={themes} />
            ) : null}
            {tab === 'reviews' ? <ReviewsTab rows={reviewRows} title={details.title} error={sectionErrors.reviews} /> : null}
            {tab === 'related' ? (
              <RelatedTab
                rows={relatedRows}
                recommendations={recoms}
                details={details}
                kind={kind}
                detailsPath={detailsPath}
                relationError={sectionErrors.related}
                recommendationError={sectionErrors.recoms}
              />
            ) : null}
            {tab === 'cast' ? <CastTab cast={cast} error={sectionErrors.cast} /> : null}
            {tab === 'staff' ? <StaffTab staff={staff} error={sectionErrors.staff} /> : null}
          </View>
        </ScrollView>
      ) : null}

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
function InfoGrid({ left, right }: { left: [string, string][]; right: [string, string][] }) {
  const theme = useTheme();
  const row = (label: string, value: string, idx: number, railSide: 'left' | 'right') => (
    <View
      key={label}
      style={[
        styles.infoRow,
        {
          backgroundColor: idx % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2,
          borderLeftWidth: railSide === 'left' ? 2 : 0,
          borderRightWidth: railSide === 'right' ? 2 : 0,
          borderColor: theme.accentColor,
        },
      ]}>
      <AppText size={theme.fontSize.normal} color={theme.brush.text}>
        {label}
      </AppText>
      <AppText size={theme.fontSize.normal} color={railSide === 'left' ? theme.brush.text : theme.accentDark} weight="medium">
        {value}
      </AppText>
    </View>
  );
  return (
    <View style={styles.infoColumns}>
      <View style={{ flex: 1 }}>{left.map(([l, v], i) => row(l, v, i, 'left'))}</View>
      <View style={{ width: 2, backgroundColor: theme.brush.detailsGeneralBorder ?? theme.accentDark }} />
      <View style={{ flex: 1 }}>{right.map(([l, v], i) => row(l, v, i, 'right'))}</View>
    </View>
  );
}

function GeneralTab({
  details,
  item,
  kind,
  releasedEpisodeCount,
  onEditDates,
}: {
  details: MalDetails;
  item: LibraryItem;
  kind: ListKind;
  releasedEpisodeCount: number | null | undefined;
  onEditDates: () => void;
}) {
  const theme = useTheme();
  const isAnime = kind === 'anime';
  const rawStatus = details.status?.toLowerCase().replace(/_/g, ' ');
  const status =
    isAnime && rawStatus === 'currently airing'
      ? `Currently Airing (${releasedEpisodeCount ?? '?'} out)`
      : titleCase(details.status);
  const left: [string, string][] = [
    [isAnime ? 'Episodes' : 'Chapters', isAnime ? String(details.num_episodes ?? '?') : String(details.num_chapters ?? '?')],
    ['Score', details.mean != null ? String(details.mean) : '—'],
    ['Start', prettyDate(details.start_date)],
  ];
  if (!isAnime && details.num_volumes != null) {
    left.push(['Volumes', String(details.num_volumes)]);
  }
  const right: [string, string][] = [
    ['Type', mediaTypeLabel(details.media_type)],
    ['Status', status],
    ['End', prettyDate(details.end_date)],
  ];
  return (
    <View style={{ paddingTop: 5 }}>
      <InfoGrid left={left} right={right} />
      {item.inList ? (
        <View style={styles.myDates}>
          <Ripple onPress={onEditDates} style={styles.myDateCell}>
            <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
              My Start
            </AppText>
            <AppText size={theme.fontSize.normal} color={theme.brush.text}>
              {prettyDate(item.startDate)}
            </AppText>
          </Ripple>
          <Ripple onPress={onEditDates} style={styles.myDateCell}>
            <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
              My End
            </AppText>
            <AppText size={theme.fontSize.normal} color={theme.brush.text}>
              {prettyDate(item.finishDate)}
            </AppText>
          </Ripple>
        </View>
      ) : null}
      <View style={styles.divider} />
      <AppText size={theme.fontSize.medium} color={theme.brush.text} style={styles.tabHeader}>
        Synopsis
      </AppText>
      <AppText size={theme.fontSize.normal} color={theme.brush.text} style={{ paddingHorizontal: 10, paddingBottom: 10 }}>
        {details.synopsis ?? 'No synopsis available.'}
      </AppText>
    </View>
  );
}

function DetailsTab({
  details,
  item,
  kind,
  episodes,
  themes,
}: {
  details: MalDetails;
  item: LibraryItem;
  kind: ListKind;
  episodes: EpisodeRowData[] | null;
  themes: ThemeList | null;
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
    ['Rating', capitalizeWords(details.rating)],
    ['Studios', details.studios?.map((s) => s.name).join(', ') || '—'],
  ];
  return (
    <View style={{ paddingTop: 5 }}>
      <InfoGrid left={left} right={right} />

      {details.genres && details.genres.length > 0 ? (
        <View style={styles.genresRow}>
          {details.genres.map((g) => (
            <View key={g.id} style={[styles.genreChip, { backgroundColor: theme.accentDark }]}>
              <AppText size={theme.fontSize.small} color="#fff">
                {g.name}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {isAnime && themes ? (
        <View>
          <AppText size={theme.fontSize.medium} color={theme.brush.text} style={styles.tabHeader}>
            Openings
          </AppText>
          {themes.openings.length === 0 ? (
            <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
              None
            </AppText>
          ) : (
            themes.openings.map((t, i) => (
              <AppText key={i} size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
                {t}
              </AppText>
            ))
          )}
          <AppText size={theme.fontSize.medium} color={theme.brush.text} style={styles.tabHeader}>
            Endings
          </AppText>
          {themes.endings.length === 0 ? (
            <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
              None
            </AppText>
          ) : (
            themes.endings.map((t, i) => (
              <AppText key={i} size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>
                {t}
              </AppText>
            ))
          )}
        </View>
      ) : null}

      {isAnime && episodes ? (
        <View>
          <AppText size={theme.fontSize.medium} color={theme.brush.text} style={styles.tabHeader}>
            Episodes
          </AppText>
          {episodes.map((ep, idx) => (
            <View
              key={ep.id}
              style={[
                styles.episodeRow,
                {
                  backgroundColor:
                    idx % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2,
                  borderLeftWidth: 2,
                  borderLeftColor: theme.accentColor,
                },
              ]}>
              <AppText size={theme.fontSize.normal} color={theme.brush.text} style={{ flex: 1 }} numberOfLines={1}>
                {idx + 1}. {ep.title}
              </AppText>
              {ep.filler ? <AppText size={theme.fontSize.small} color={theme.accentDark}>F</AppText> : null}
              {ep.recap ? <AppText size={theme.fontSize.small} color={theme.accentDark}>R</AppText> : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ReviewsTab({
  rows,
  title,
  error,
}: {
  rows: Record<string, unknown>[] | null;
  title: string;
  error?: string;
}) {
  const theme = useTheme();
  if (error) {
    return <EmptyState icon="newspaper" title="Could not load reviews" message={error} />;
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
    <View>
      {rows.map((row, idx) => {
        const reviewer = (row.user ?? row.reviewer) as Record<string, unknown> | undefined;
        const author = asString(reviewer?.username) ?? 'MAL member';
        const score = typeof row.score === 'number' ? row.score : undefined;
        const content = asString(row.review) ?? asString(row.content) ?? '';
        const date = asString(row.date);
        return (
          <View
            key={idx}
            style={[
              styles.reviewCard,
              {
                backgroundColor: idx % 2 === 0 ? theme.brush.rowAlternate1 : theme.brush.rowAlternate2,
                borderLeftWidth: 2,
                borderLeftColor: theme.accentColor,
              },
            ]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText size={theme.fontSize.normal} color={theme.accentDark} weight="medium">
                {author}
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.brush.text}>
                {score != null ? `Score ${score}` : ''} {date ? `· ${date.slice(0, 10)}` : ''}
              </AppText>
            </View>
            <AppText
              size={theme.fontSize.normal}
              color={theme.brush.text}
              style={{ marginTop: 4 }}
              numberOfLines={6}>
              {content}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

function RelatedTab({
  rows,
  recommendations: recommendationRows,
  details,
  kind,
  detailsPath,
  relationError,
  recommendationError,
}: {
  rows: RelationGroup[] | null;
  recommendations: Record<string, unknown>[] | null;
  details: MalDetails;
  kind: ListKind;
  detailsPath: DetailsRoute;
  relationError?: string;
  recommendationError?: string;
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
        image: entry.images?.jpg?.small_image_url ?? entry.images?.jpg?.image_url,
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
  const recommendations = (recommendationRows ?? []).flatMap((row) => {
    const entry = (row.entry ?? row) as Record<string, unknown>;
    const images = entry.images as { jpg?: { image_url?: string; small_image_url?: string } } | undefined;
    const image =
      asString((entry.main_picture as { medium?: string } | undefined)?.medium) ??
      asString(images?.jpg?.small_image_url) ??
      asString(images?.jpg?.image_url);
    const title = asString(entry.title);
    const entryId = typeof entry.mal_id === 'number' ? entry.mal_id : typeof entry.id === 'number' ? entry.id : undefined;
    if (!title || entryId == null) return [];
    return [{
      id: entryId,
      title,
      kind: entry.type === 'manga' ? 'manga' as const : 'anime' as const,
      image,
      votes: typeof row.votes === 'number' ? row.votes : undefined,
    }];
  });

  return (
    <View style={styles.relatedContent}>
      <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.relatedHeading}>
        Recommendations for {details.title}
      </AppText>
      {recommendationError ? (
        <EmptyState icon="recom" title="Could not load recommendations" message={recommendationError} />
      ) : recommendationRows === null ? (
        <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>Loading...</AppText>
      ) : recommendations.length === 0 ? (
        <AppText size={theme.fontSize.normal} color={theme.brush.settingsSubtitle} style={styles.rowPad}>No recommendations found.</AppText>
      ) : (
        <View style={styles.recommendationGrid}>
          {recommendations.map((entry) => (
            <Ripple
              key={`recommendation-${entry.id}`}
              style={styles.recommendationCard}
              onPress={() =>
                router.push({
                  pathname: detailsPath,
                  params: { kind: entry.kind, id: String(entry.id), title: entry.title },
                })
              }
            >
              <RemoteImage uri={entry.image} style={styles.recommendationImage} />
              <AppText size={theme.fontSize.small} color={theme.brush.text} numberOfLines={2}>
                {entry.title}
              </AppText>
              {entry.votes != null ? (
                <AppText size={theme.fontSize.small} color={theme.accentDark}>
                  {entry.votes} votes
                </AppText>
              ) : null}
            </Ripple>
          ))}
        </View>
      )}

      <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.relatedHeading}>
        Related Anime & Manga
      </AppText>
      {relationError ? (
        <EmptyState icon="link_chain" title="Could not load related entries" message={relationError} />
      ) : rows === null ? (
        <AppText size={theme.fontSize.normal} color={theme.brush.text} style={styles.rowPad}>Loading...</AppText>
      ) : entries.length === 0 ? (
        <AppText size={theme.fontSize.normal} color={theme.brush.settingsSubtitle} style={styles.rowPad}>No related entries found.</AppText>
      ) : (
        entries.map((entry, idx) => (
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
              <AppText size={theme.fontSize.normal} color={theme.brush.text} numberOfLines={2}>
                {entry.title}
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.accentDark}>
                {entry.relation}
              </AppText>
            </View>
            <AppIcon name={entry.kind === 'anime' ? 'list' : 'books'} size={18} color={theme.brush.settingsSubtitle} />
          </Ripple>
        ))
      )}
    </View>
  );
}

function CastTab({ cast, error }: { cast: CharacterActorPair[] | null; error?: string }) {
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
              if (c.characterId) router.push(`/character-details?id=${c.characterId}&title=${encodeURIComponent(c.characterName)}`);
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
              if (c.actorId) router.push(`/person-details?id=${c.actorId}&title=${encodeURIComponent(c.actorName)}`);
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

function StaffTab({ staff, error }: { staff: StaffGroup | null; error?: string }) {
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
        <View key={position.name}>
          <AppText size={theme.fontSize.medium} color={theme.brush.text} style={styles.tabHeader}>
            {position.name}
          </AppText>
          {position.people.map((p) => (
            <Ripple
              key={p.id ?? p.name}
              disabled={!p.id}
              onPress={() => {
                if (p.id) router.push(`/person-details?id=${p.id}&title=${encodeURIComponent(p.name)}`);
              }}
              style={styles.rowPad}>
              <AppText size={theme.fontSize.normal} color={theme.brush.text}>
                {p.name}
              </AppText>
            </Ripple>
          ))}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingBottom: 8 },
  headerRow: { flexDirection: 'row', minHeight: 140 },
  cover: { width: 100, height: 140 },
  coverUnderline: { height: 1, width: 100 },
  incDec: { marginLeft: 8 },
  addSection: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  addButton: {
    height: 45,
    borderWidth: 1,
    borderRadius: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  favMore: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    flexDirection: 'row',
  },
  infoColumns: { flexDirection: 'row' },
  infoRow: {
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 5,
    marginBottom: 2,
  },
  detailContent: { flex: 1, minWidth: 0, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 38 },
  myListPanel: { marginTop: 5, gap: 1 },
  detailMetric: {
    minHeight: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#88888855',
  },
  myDates: { flexDirection: 'row', gap: 8, padding: 8 },
  myDateCell: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: '#88888818',
    borderRadius: 6,
  },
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
  divider: { height: 1, backgroundColor: '#88888855', marginVertical: 5 },
  tabHeader: { textAlign: 'center', margin: 5 },
  rowPad: { paddingHorizontal: 10, paddingBottom: 6 },
  genresRow: { flexDirection: 'row', flexWrap: 'wrap', padding: 8, gap: 6 },
  genreChip: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, margin: 2 },
  episodeRow: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 8,
    marginBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  reviewCard: { padding: 10, marginBottom: 2 },
  relatedContent: { paddingBottom: 10 },
  relatedHeading: { paddingHorizontal: 10, paddingTop: 12, paddingBottom: 6 },
  recommendationGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 4 },
  recommendationCard: { width: '33.33%', padding: 4 },
  recommendationImage: { height: 128, marginBottom: 4, borderRadius: 6 },
  relatedRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', padding: 8, marginBottom: 2, gap: 10 },
  relatedImage: { width: 44, height: 60, borderRadius: 4 },
  relatedText: { flex: 1, gap: 3 },
  castRow: { flexDirection: 'row', alignItems: 'center', padding: 6, marginBottom: 2 },
  castPerson: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  castImage: { width: 40, height: 56 },
});
