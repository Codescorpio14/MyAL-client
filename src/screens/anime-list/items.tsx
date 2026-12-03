import React from 'react';
import {
  Animated,
  GestureResponderEvent,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { statusToString } from '@/api/status';
import { availableEpisodeCount } from '@/api/tenrai';
import { LibraryItem } from '@/api/types';
import { AppIcon, IconName } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { AccentPillButton, IncDecButtons, UnderlineButton } from '@/components/ui/buttons';
import { FlyoutRect } from '@/components/ui/flyout';
import { RemoteImage } from '@/components/ui/remote-image';
import { Ripple } from '@/components/ui/ripple';
import { outlineBox } from '@/components/ui/shapes';
import { useSettings } from '@/store/settings';
import { SEMANTIC } from '@/theme/tokens';
import { useTheme } from '@/theme/theme-context';

/** Callbacks every list display mode forwards to the screen. */
export interface ItemActions {
  readOnly?: boolean;
  onOpen: (item: LibraryItem) => void;
  /** Long-press / ⋮ — anchored flyout (copy link/title, priorities…). */
  onMore: (item: LibraryItem, rect: FlyoutRect) => void;
  onAdd: (item: LibraryItem) => void;
  onStatusDialog: (item: LibraryItem) => void;
  onScoreDialog: (item: LibraryItem) => void;
  onWatchedDialog: (item: LibraryItem) => void;
  onInc: (item: LibraryItem) => void;
  onDec: (item: LibraryItem) => void;
}

export function SwipeableCard({
  item,
  actions,
  children,
}: {
  item: LibraryItem;
  actions: ItemActions;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const settings = useSettings();
  const translation = React.useMemo(() => new Animated.Value(0), []);
  const progressToAdd = translation.interpolate({
    inputRange: [-100, -24, 0],
    outputRange: [1, 0, 0],
    extrapolate: 'clamp',
  });
  const progressToRemove = translation.interpolate({
    inputRange: [0, 24, 100],
    outputRange: [0, 0, 1],
    extrapolate: 'clamp',
  });
  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          !actions.readOnly &&
          settings.cardShowProgressDetails &&
          Boolean(item.inList) &&
          Math.abs(gesture.dx) > 12 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3,
        onPanResponderMove: (_, gesture) => translation.setValue(gesture.dx),
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -64) {
            const total = item.kind === 'anime' ? item.episodes : item.chapters;
            if (!total || (item.myProgress ?? 0) < total) actions.onInc(item);
          } else if (gesture.dx > 64 && (item.myProgress ?? 0) > 0) {
            actions.onDec(item);
          }
          Animated.spring(translation, {
            toValue: 0,
            useNativeDriver: true,
            friction: 7,
            tension: 90,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translation, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [actions, item, settings.cardShowProgressDetails, translation]
  );

  return (
    <View style={styles.swipeContainer}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Animated.View
          style={[
            styles.swipeHint,
            styles.swipeHintRight,
            { backgroundColor: theme.accentDark, opacity: progressToAdd },
          ]}
        >
          <AppIcon name="add" size={28} color="#fff" />
          <AppText size={theme.fontSize.small} weight="medium" color="#fff">
            +1
          </AppText>
        </Animated.View>
        <Animated.View
          style={[
            styles.swipeHint,
            styles.swipeHintLeft,
            { backgroundColor: theme.brush.settingsSubtitle, opacity: progressToRemove },
          ]}
        >
          <AppIcon name="minus" size={28} color="#fff" />
          <AppText size={theme.fontSize.small} weight="medium" color="#fff">
            -1
          </AppText>
        </Animated.View>
      </View>
      <Animated.View
        {...responder.panHandlers}
        style={{ transform: [{ translateX: translation }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function dayAbbrev(item: LibraryItem): string | undefined {
  return item.airDay != null && item.airDay >= 0 ? DAYS[item.airDay] : undefined;
}

/** `MyEpisodesBind` — "Watched : 5/23" (anime) / "Read : 5/23" (manga). */
export function progressLabel(item: LibraryItem): string {
  const total = item.kind === 'anime' ? item.episodes : item.chapters;
  const word = item.kind === 'anime' ? 'Watched' : 'Read';
  return `${word} : ${item.myProgress ?? 0}/${total || '?'}`;
}

/** `MyEpisodesBindShort` — "5/23". */
export function progressShort(item: LibraryItem): string {
  const total = item.kind === 'anime' ? item.episodes : item.chapters;
  return `${item.myProgress ?? 0}/${total || '?'}`;
}

/** `ParentAbstraction.Type` display form ("tv" → "Tv"). */
export function displayType(mediaType?: string): string | undefined {
  if (!mediaType) return undefined;
  const map: Record<string, string> = {
    tv: 'Tv',
    ova: 'Ova',
    ona: 'Ona',
    movie: 'Movie',
    special: 'Special',
    music: 'Music',
    manga: 'Manga',
    novel: 'Novel',
    manhua: 'Manhua',
    manhwa: 'Manhwa',
    doujinshi: 'Doujinshi',
    lightnovel: 'Light Novel',
    oneshot: 'One Shot',
  };
  const key = mediaType.toLowerCase();
  if (map[key]) return map[key];
  return mediaType.charAt(0).toUpperCase() + mediaType.slice(1);
}

function longPressRect(event: GestureResponderEvent): FlyoutRect {
  const { pageX, pageY } = event.nativeEvent;
  return { x: pageX, y: pageY };
}

/** `inc_dec_btn_backgroud` — deep fill + 1dp accent outline with a glyph. */
function BoxedIcon({ name, size = 35, glyph = 24 }: { name: IconName; size?: number; glyph?: number }) {
  const theme = useTheme();
  return (
    <View
      style={[
        { width: size, height: size, backgroundColor: theme.brush.deepBackground, borderWidth: 1, borderColor: theme.accentColor },
        styles.center,
      ]}>
      <AppIcon name={name} size={glyph} color={theme.brush.text} />
    </View>
  );
}

function EpisodeCount({ item }: { item: LibraryItem }) {
  const theme = useTheme();
  const [fetchedCount, setFetchedCount] = React.useState<{ id: number; count: number | null } | null>(null);

  React.useEffect(() => {
    const status = item.entryStatus?.toLowerCase().replace(/_/g, ' ');
    if (item.kind !== 'anime' || item.availableCount != null || status !== 'currently airing') return;

    let active = true;
    availableEpisodeCount(item.id)
      .then((count) => {
        if (active) setFetchedCount({ id: item.id, count });
      })
      .catch((cause) => {
        if (!active) return;
        setFetchedCount({ id: item.id, count: null });
        console.warn(`Unable to load released episode count for anime ${item.id}.`, cause);
      });
    return () => {
      active = false;
    };
  }, [item.availableCount, item.entryStatus, item.id, item.kind]);

  const count = item.availableCount ?? (fetchedCount?.id === item.id ? fetchedCount.count : null) ?? '?';

  return (
    <View
      pointerEvents="none"
      style={[styles.episodeCount, { backgroundColor: SEMANTIC.opaqueTextView }]}>
      <AppText size={theme.fontSize.small} weight="medium" color="#fff">
        {`${count} ${item.kind === 'anime' ? 'EP' : 'CH'}`}
      </AppText>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Detailed list row — AnimeListItem.xml (170dp)                       */
/* ------------------------------------------------------------------ */

export function ListRow({ item, actions }: { item: LibraryItem; actions: ItemActions }) {
  const theme = useTheme();
  const settings = useSettings();
  const day = settings.cardShowAiringInfo ? dayAbbrev(item) : undefined;
  const statusLabel = item.myStatus ? statusToString(statusIntOf(item), item.kind, item.isRewatching) : '';
  const inList = Boolean(item.inList);

  return (
    <Ripple
      onPress={() => actions.onOpen(item)}
      onLongPress={(e) => actions.onMore(item, longPressRect(e))}
      style={{ height: 170 }}>
      <View
        style={{
          flex: 1,
          marginBottom: 5,
          borderLeftWidth: 4,
          borderLeftColor: theme.accentColor,
          paddingLeft: 1,
          paddingTop: 3,
          paddingBottom: 3,
        }}>
        <View
          style={[
            styles.listCard,
            {
              backgroundColor: theme.brush.animeItemBackground,
              borderRadius: settings.roundedAnimeCards ? 6 : 0,
            },
          ]}>
          {/* Image column (116dp) */}
          <View style={styles.listImageCol}>
            <RemoteImage uri={item.imageUrl} style={StyleSheet.absoluteFill} />
            {settings.cardShowEpisodeCount ? <EpisodeCount item={item} /> : null}
            {!inList ? (
              <Ripple onPress={() => actions.onAdd(item)} style={styles.addBtn}>
                <BoxedIcon name="add" size={35} glyph={24} />
              </Ripple>
            ) : null}
          </View>

          {/* Right section */}
          <View style={{ flex: 1 }}>
            <AppText
              numberOfLines={3}
              ellipsizeMode="tail"
              size={theme.fontSize.medium}
              style={styles.listTitle}>
              {settings.preferEnglishTitles ? item.altTitle || item.title : item.title}
            </AppText>

            {day ? (
              <View style={styles.chip}>
                <AppText size={theme.fontSize.medium} color="#fff">
                  {day}
                </AppText>
                {item.airTime ? (
                  <AppText size={theme.fontSize.normal} color="#b9b9b9" italic style={{ marginLeft: 5, marginTop: 1 }}>
                    {item.airTime}
                  </AppText>
                ) : null}
              </View>
            ) : null}

            <View style={styles.listBottomRight}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                {displayType(item.mediaType) ? (
                  <AppText
                    size={theme.fontSize.small}
                    italic
                    style={{ marginRight: 5, marginBottom: 1 }}>
                    {displayType(item.mediaType)}
                  </AppText>
                ) : null}
                {inList && settings.cardShowProgressDetails ? (
                  <UnderlineButton
                    label={progressLabel(item)}
                    height={25}
                    disabled={actions.readOnly}
                    onPress={() => actions.onWatchedDialog(item)}
                  />
                ) : null}
              </View>

              {inList && settings.cardShowProgressDetails ? (
                <View style={{ flexDirection: 'row', marginTop: 5 }}>
                  <AccentPillButton
                    label={statusLabel}
                    fontSize={theme.fontSize.normal}
                    disabled={actions.readOnly}
                    onPress={() => actions.onStatusDialog(item)}
                  />
                  <AccentPillButton
                    label={`${item.myScore ?? 0}/10`}
                    fontSize={theme.fontSize.normal}
                    style={{ marginLeft: 5 }}
                    disabled={actions.readOnly}
                    onPress={() => actions.onScoreDialog(item)}
                  />
                </View>
              ) : null}
            </View>

            {inList && settings.cardShowProgressDetails ? (
              <View style={styles.listIncDec}>
                <IncDecButtons
                  disabled={actions.readOnly}
                  onIncrement={() => actions.onInc(item)}
                  onDecrement={() => actions.onDec(item)}
                />
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Ripple>
  );
}

function statusIntOf(item: LibraryItem): number {
  switch (item.myStatus) {
    case 'watching':
      return 1;
    case 'completed':
      return 2;
    case 'on_hold':
      return 3;
    case 'dropped':
      return 4;
    case 'plan_to_watch':
    case 'plan_to_read':
      return 6;
    default:
      return 7;
  }
}

function gridStatusLetter(item: LibraryItem): string {
  switch (item.myStatus) {
    case 'watching':
      return item.kind === 'manga' ? 'R' : 'C';
    case 'completed':
      return 'F';
    case 'on_hold':
      return 'H';
    case 'dropped':
      return 'D';
    case 'plan_to_watch':
    case 'plan_to_read':
      return 'P';
    default:
      return '';
  }
}

/* ------------------------------------------------------------------ */
/* Grid cell — AnimeGridItem.xml                                       */
/* ------------------------------------------------------------------ */

export function GridCell({
  item,
  actions,
  width,
  allowAdd = true,
}: {
  item: LibraryItem;
  actions: ItemActions;
  width: number;
  allowAdd?: boolean;
}) {
  const theme = useTheme();
  const settings = useSettings();
  const inList = Boolean(item.inList);

  return (
    <Ripple
      onPress={() => actions.onOpen(item)}
      onLongPress={(e) => actions.onMore(item, longPressRect(e))}
      style={{ width, padding: 2 }}>
      <View
        style={[
          styles.gridCard,
          {
            backgroundColor: theme.brush.animeItemBackground,
            width: width - 4,
            borderRadius: settings.roundedAnimeCards ? 6 : 0,
          },
        ]}>
        <View style={[styles.gridPoster, { backgroundColor: theme.brush.appBars }]}>
          <RemoteImage uri={item.imageUrl} style={StyleSheet.absoluteFill} />
          <LinearGradient
            pointerEvents="none"
            colors={['transparent', 'rgba(0,0,0,0.88)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.gridTitleGradient}
          />

          {inList && settings.cardShowProgressDetails ? (
            <View style={[styles.gridStatus, { backgroundColor: 'rgba(0,0,0,0.58)' }]}>
              <View style={styles.gridProgressLine}>
                <AppText size={theme.fontSize.tiny} weight="medium" color="#fff">
                  {gridStatusLetter(item)}
                </AppText>
                <Ripple
                  accessibilityRole="button"
                  accessibilityLabel="Edit watched progress"
                  disabled={actions.readOnly}
                  onPress={() => actions.onWatchedDialog(item)}
                  style={styles.gridProgress}>
                  <AppText size={theme.fontSize.tiny} weight="medium" color="#fff">
                    {progressShort(item)}
                  </AppText>
                </Ripple>
              </View>
              <View style={styles.gridRating}>
                <AppIcon name="favourite" size={11} color="#FFD54F" />
                <AppText size={theme.fontSize.tiny} color="#fff">
                  {item.myScore ?? 0}/10
                </AppText>
              </View>
            </View>
          ) : null}

          {!inList && allowAdd ? (
            <Ripple disabled={actions.readOnly} onPress={() => actions.onAdd(item)} style={styles.gridAddBtn}>
              <BoxedIcon name="add" size={35} glyph={24} />
            </Ripple>
          ) : null}

          <AppText
            numberOfLines={2}
            size={theme.fontSize.small}
            weight="medium"
            color="#fff"
            style={[
              styles.gridTitle,
              { right: !inList && allowAdd ? 42 : 6 },
            ]}
          >
            {settings.preferEnglishTitles ? item.altTitle || item.title : item.title}
          </AppText>
        </View>
      </View>
    </Ripple>
  );
}

/* ------------------------------------------------------------------ */
/* Compact row — AnimeCompactItem.xml                                  */
/* ------------------------------------------------------------------ */

export function CompactRow({ item, actions }: { item: LibraryItem; actions: ItemActions }) {
  const theme = useTheme();
  const settings = useSettings();
  const day = settings.cardShowAiringInfo ? dayAbbrev(item) : undefined;
  const inList = Boolean(item.inList);

  return (
    <Ripple
      onPress={() => actions.onOpen(item)}
      onLongPress={(e) => actions.onMore(item, longPressRect(e))}
      style={{ paddingTop: 2, paddingBottom: 2 }}>
      <View
        style={{
          borderLeftWidth: 4,
          borderLeftColor: theme.accentColor,
          paddingLeft: 4,
          paddingTop: 2,
          paddingBottom: 2,
        }}>
        <View
          style={{
            backgroundColor: theme.brush.animeItemBackground,
            elevation: 2,
            borderRadius: settings.roundedAnimeCards ? 6 : 0,
            overflow: 'hidden',
          }}>
          {/* General section — 45dp */}
          <View style={styles.compactSection}>
            <View style={styles.compactMeta}>
              {settings.cardShowProgressDetails ? (
                <AppText size={14}>{item.score != null ? item.score.toFixed(2) : ''}</AppText>
              ) : null}
              <AppText size={14}>{displayType(item.mediaType) ?? ''}</AppText>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: theme.brush.appBars, marginHorizontal: 5 }]} />

            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              <AppText numberOfLines={2} ellipsizeMode="tail" style={{ flex: 1, marginRight: 5 }}>
                {settings.preferEnglishTitles ? item.altTitle || item.title : item.title}
              </AppText>
              {day ? (
                <AppText size={theme.fontSize.big} style={{ marginRight: 7 }}>
                  {day}
                </AppText>
              ) : null}
            </View>
          </View>

          {/* Edit section — 45dp */}
          {inList && settings.cardShowProgressDetails ? (
            <View style={[styles.compactSection, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.brush.appBars }]}>
              <View style={{ flex: 1 }} />
              <Ripple
                disabled={actions.readOnly}
                onPress={() => actions.onScoreDialog(item)}
                style={[styles.compactBox, outlineBox(theme.brush.deepBackground, theme.accentColor), { marginRight: 10 }]}>
                <AppText>{`${item.myScore ?? 0}/10`}</AppText>
              </Ripple>
              <Ripple
                disabled={actions.readOnly}
                onPress={() => actions.onStatusDialog(item)}
                style={[styles.compactBox, outlineBox(theme.brush.deepBackground, theme.accentColor), { marginRight: 10 }]}>
                <AppText>
                  {item.myStatus ? statusToString(statusIntOf(item), item.kind, item.isRewatching) : ''}
                </AppText>
              </Ripple>
              <View style={{ flex: 1 }} />
              <UnderlineButton
                label={progressLabel(item)}
                minWidth={90}
                height={35}
                style={{ paddingHorizontal: 5 }}
                disabled={actions.readOnly}
                onPress={() => actions.onWatchedDialog(item)}
              />
            </View>
          ) : null}
        </View>
      </View>
    </Ripple>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  swipeContainer: { overflow: 'hidden' },
  swipeHint: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  swipeHintLeft: { left: 2, borderTopLeftRadius: 8, borderBottomLeftRadius: 8 },
  swipeHintRight: { right: 2, borderTopRightRadius: 8, borderBottomRightRadius: 8 },

  listCard: { flex: 1, flexDirection: 'row', elevation: 2, overflow: 'hidden' },
  listImageCol: { width: 116, marginLeft: 2, overflow: 'hidden' },
  episodeCount: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
  },
  addBtn: { position: 'absolute', right: 0, bottom: 0, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  listTitle: { position: 'absolute', left: 5, top: 5, right: 40 },
  chip: {
    position: 'absolute',
    top: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SEMANTIC.opaqueTextView,
    paddingLeft: 7,
    paddingRight: 7,
    paddingTop: 3,
    paddingBottom: 3,
  },
  listBottomRight: { position: 'absolute', right: 5, bottom: 6, alignItems: 'flex-end' },
  listIncDec: { position: 'absolute', left: 5, bottom: 6 },

  gridCard: { elevation: 3, borderRadius: 6, overflow: 'hidden' },
  gridPoster: { height: 174, overflow: 'hidden' },
  gridTitleGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 68,
  },
  gridTitle: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  gridProgressLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  gridRating: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  gridStatus: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 48,
    alignItems: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 11,
    gap: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  gridProgress: { paddingVertical: 1 },
  gridAddBtn: { position: 'absolute', right: 0, bottom: 0, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },

  compactSection: { height: 45, flexDirection: 'row', alignItems: 'center', padding: 5 },
  compactMeta: { width: 35, alignItems: 'center' },
  verticalDivider: { width: 1, alignSelf: 'stretch' },
  compactBox: { padding: 8, alignItems: 'center', justifyContent: 'center' },
});
