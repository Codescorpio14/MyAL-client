import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { statusToInt, statusToShortString } from '@/api/status';
import { AppIcon } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { RemoteImage } from '@/components/ui/remote-image';
import { Ripple } from '@/components/ui/ripple';
import { CalendarEntry } from '@/screens/calendar/calendar-data';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme/theme-context';

/**
 * Port of `AnimeGridItem` (Resources/layout/AnimeGridItem.xml + .cs) as it is
 * rendered inside the calendar (`InjectAnimeListAdapter(..., displayGridTimeTillAir: true)`):
 * no swipe-to-inc/dec, with the time-to-air chip above the poster title.
 * Metrics follow `Settings.MakeGridItemsSmaller` (defaults to true): 174dp
 * artwork with an overlaid title and compact broadcast chips.
 */

/** `AnimeGridItem.cs` — `new Color(110, 110, 110)` for a not-yet-airing day. */
const GRAY = '#6E6E6E';

/** `AnimeType.ToString()` — the bottom-left type chip. */
const TYPE_LABELS: Record<string, string> = {
  tv: 'TV',
  tv_short: 'TV Short',
  ova: 'OVA',
  movie: 'Movie',
  special: 'Special',
  ona: 'ONA',
  music: 'Music',
};

function typeLabel(mediaType?: string): string {
  if (!mediaType) return '';
  return TYPE_LABELS[mediaType] ?? mediaType;
}

/** `GlobalScoreBind` / `MyScoreBindShort` — "8.40", "9/10" or "N/A". */
function scoreText(entry: CalendarEntry): string {
  if (entry.myScore && entry.myScore > 0) return `${entry.myScore}/10`;
  if (entry.score) return entry.score.toFixed(2);
  return 'N/A';
}

interface CalendarGridItemProps {
  entry: CalendarEntry;
  onPress: () => void;
}

export function CalendarGridItem({ entry, onPress }: CalendarGridItemProps) {
  const theme = useTheme();
  const settings = useSettings();

  const chipBackground = 'rgba(0,0,0,0.62)';
  const white = theme.semantic.white;
  const inList = Boolean(entry.inList);

  // `BindModelBasic`: the status/progress block only exists for list entries,
  // otherwise the score alone is shown (and only when there is one).
  const status = inList
    ? statusToShortString(statusToInt(entry.myStatus), 'anime', entry.isRewatching ?? false)
    : '';
  const episodes = inList ? `${entry.myProgress ?? 0}/${entry.episodes ?? '?'}` : '';
  const progressLine = [status, episodes].filter(Boolean).join(' ');
  const daySummary = settings.cardShowAiringInfo ? [entry.dayShort, entry.airDayTill].filter(Boolean).join(' ') : '';
  const showProgressDetails = settings.cardShowProgressDetails && Boolean(progressLine || inList || entry.score);
  const showScore = inList || Boolean(entry.score);
  const type = typeLabel(entry.mediaType);

  return (
    <Ripple onPress={onPress} style={styles.root}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.brush.animeItemBackground,
            borderRadius: settings.roundedAnimeCards ? 6 : 0,
          },
        ]}>
        <View
          style={[
            styles.upper,
            {
              backgroundColor: theme.brush.appBars,
              borderRadius: settings.roundedAnimeCards ? 4 : 0,
            },
          ]}>
          <RemoteImage uri={entry.imageUrl} style={StyleSheet.absoluteFill} />
          <LinearGradient
            pointerEvents="none"
            colors={['transparent', 'rgba(0,0,0,0.9)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.titleGradient}
          />

          <View style={styles.topBar}>
            {daySummary ? (
              <View style={[styles.tlChip, { backgroundColor: chipBackground }]}>
                <AppText
                  size={theme.fontSize.tiny}
                  weight="medium"
                  color={entry.dayGray ? GRAY : white}
                  numberOfLines={1}>
                  {daySummary}
                </AppText>
              </View>
            ) : null}

            {showProgressDetails ? (
              <View style={[styles.trColumn, { backgroundColor: chipBackground }]}>
                {progressLine ? (
                  <AppText size={theme.fontSize.tiny} weight="medium" color={white} numberOfLines={1}>
                    {progressLine}
                  </AppText>
                ) : null}
                {showScore ? (
                  <View style={styles.scoreLine}>
                    <AppIcon name="favourite" size={10} color="#FFD54F" />
                    <AppText size={theme.fontSize.tiny} weight="medium" color={white} numberOfLines={1} style={styles.scoreText}>
                      {scoreText(entry)}
                    </AppText>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {type || (settings.cardShowAiringInfo && entry.timeTillAir) ? (
            <View style={[styles.bottomMeta, { backgroundColor: chipBackground }]}>
              {type ? (
                <AppText size={theme.fontSize.tiny} weight="medium" color={white} numberOfLines={1}>
                  {type}
                </AppText>
              ) : null}
              {type && settings.cardShowAiringInfo && entry.timeTillAir ? (
                <AppText size={theme.fontSize.tiny} color={white}>·</AppText>
              ) : null}
              {settings.cardShowAiringInfo && entry.timeTillAir ? (
                <AppText size={theme.fontSize.tiny} weight="medium" color={white} numberOfLines={1}>
                  {entry.timeTillAir}
                </AppText>
              ) : null}
            </View>
          ) : null}

          {entry.tags ? (
            <View style={[styles.tagButton, { backgroundColor: chipBackground }]}>
              <AppIcon name="tag" size={24} color={white} />
            </View>
          ) : null}

          <AppText
            size={theme.fontSize.small}
            weight="medium"
            color="#fff"
            numberOfLines={2}
            ellipsizeMode="tail"
            style={[styles.title, { right: entry.tags ? 34 : 6 }]}>
            {entry.title}
          </AppText>
        </View>
      </View>
    </Ripple>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch' },
  card: { padding: 2, elevation: 2, overflow: 'hidden' },
  upper: { height: 174, overflow: 'hidden' },
  titleGradient: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 88 },
  topBar: {
    position: 'absolute',
    top: 5,
    left: 5,
    right: 5,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  tlChip: {
    maxWidth: '40%',
    minHeight: 24,
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderRadius: 8,
  },
  trColumn: {
    width: '58%',
    maxWidth: '60%',
    minHeight: 24,
    alignItems: 'stretch',
    paddingHorizontal: 5,
    paddingVertical: 4,
    borderRadius: 9,
    gap: 2,
  },
  scoreLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  scoreText: { flex: 1, flexShrink: 1 },
  bottomMeta: {
    position: 'absolute',
    left: 6,
    bottom: 40,
    maxWidth: '85%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 8,
  },
  tagButton: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
  },
  title: {
    position: 'absolute',
    left: 6,
    bottom: 5,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
