import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { useAuth } from '@/api/auth';
import {
  fetchProfileHistory,
  fetchProfileOverview,
  ProfileHistoryGroup,
} from '@/api/scrape';
import { mediaThumbnail } from '@/api/tenrai';
import { AppBar } from '@/components/shell/app-bar';
import { useOpenDrawer } from '@/components/shell/use-open-drawer';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, LoadingOverlay } from '@/components/ui/overlays';
import { RemoteImage } from '@/components/ui/remote-image';
import { Ripple } from '@/components/ui/ripple';
import { TabDef, TabStrip } from '@/components/ui/tab-strip';
import { useTheme } from '@/theme/theme-context';

type HistoryTab = 'last-week' | 'today' | 'this-week';

interface HistoryCardData {
  id: number;
  kind: 'anime' | 'manga';
  title: string;
  imageUrl?: string;
  progress: number[];
  firstSeen: number;
}

const HISTORY_TABS: TabDef[] = [
  { key: 'last-week', label: 'Last week' },
  { key: 'today', label: 'Today' },
  { key: 'this-week', label: 'This week' },
];

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function historyDate(value: string, now: Date): Date | null {
  const text = value.trim();
  const lower = text.toLowerCase();
  const today = startOfDay(now);

  if (/\btoday\b/.test(lower)) return today;
  if (/\bthis week\b/.test(lower)) {
    today.setDate(today.getDate() - today.getDay());
    return today;
  }
  if (/\blast week\b/.test(lower)) {
    today.setDate(today.getDate() - today.getDay() - 7);
    return today;
  }
  if (/\byesterday\b/.test(lower)) {
    today.setDate(today.getDate() - 1);
    return today;
  }

  const daysAgo = /(\d+)\s+days?\s+ago\b/i.exec(text);
  if (daysAgo) {
    today.setDate(today.getDate() - Number(daysAgo[1]));
    return today;
  }
  const weeksAgo = /(\d+|one|two|three)\s+weeks?\s+ago\b/i.exec(text);
  if (weeksAgo) {
    const wordNumbers: Record<string, number> = { one: 1, two: 2, three: 3 };
    const parsedWeeks = Number(weeksAgo[1]);
    const number = Number.isFinite(parsedWeeks) ? parsedWeeks : wordNumbers[weeksAgo[1].toLowerCase()];
    today.setDate(today.getDate() - number * 7);
    return today;
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return startOfDay(parsed);

  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const weekday = weekdays.findIndex((day) => lower.includes(day));
  if (weekday >= 0) {
    const weekStart = startOfDay(now);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay() + weekday);
    if (weekStart > startOfDay(now)) weekStart.setDate(weekStart.getDate() - 7);
    return weekStart;
  }
  return null;
}

function includesDate(tab: HistoryTab, date: Date, now: Date): boolean {
  const today = startOfDay(now);
  const thisWeekStart = new Date(today);
  thisWeekStart.setDate(thisWeekStart.getDate() - thisWeekStart.getDay());
  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);

  if (tab === 'today') return date.getTime() === today.getTime();
  if (tab === 'this-week') return date >= thisWeekStart && date <= today;
  return date >= lastWeekStart && date < thisWeekStart;
}

function groupHistory(
  groups: ProfileHistoryGroup[],
  images: Map<string, string>,
  tab: HistoryTab,
): HistoryCardData[] {
  const now = new Date();
  const cards = new Map<string, HistoryCardData>();
  let order = 0;

  for (const group of groups) {
    const date = historyDate(group.date, now);
    if (!date || !includesDate(tab, date, now)) continue;

    for (const entry of group.entries) {
      const key = `${entry.kind}-${entry.id}`;
      const existing = cards.get(key);
      if (existing) {
        existing.progress.push(entry.progress);
        existing.imageUrl ??= entry.imageUrl ?? images.get(key);
      } else {
        cards.set(key, {
          id: entry.id,
          kind: entry.kind,
          title: entry.title,
          imageUrl: entry.imageUrl ?? images.get(key),
          progress: [entry.progress],
          firstSeen: order,
        });
      }
      order += 1;
    }
  }

  return [...cards.values()]
    .map((card) => ({ ...card, progress: card.progress.sort((a, b) => a - b) }))
    .sort((a, b) => a.firstSeen - b.firstSeen);
}

function HistoryCard({ item }: { item: HistoryCardData }) {
  const theme = useTheme();
  const unit = item.kind === 'anime' ? 'EP' : 'CH';

  return (
    <Ripple
      accessibilityRole="button"
      accessibilityLabel={`Open ${item.title}`}
      onPress={() =>
        router.push({
          pathname: '/details',
          params: { id: String(item.id), kind: item.kind, title: item.title },
        })
      }
      style={[styles.card, { backgroundColor: theme.brush.animeItemBackground }]}
    >
      <RemoteImage uri={item.imageUrl} style={styles.thumbnail} radius={6} />
      <View style={styles.cardContent}>
        <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text} numberOfLines={2}>
          {item.title}
        </AppText>
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          {item.kind === 'anime' ? 'Episodes watched' : 'Chapters read'}
        </AppText>
        <View style={styles.progressList}>
          {item.progress.map((progress, index) => (
            <View
              key={`${progress}-${index}`}
              style={[styles.progressChip, { backgroundColor: theme.brush.deepBackground }]}
            >
              <AppText size={theme.fontSize.tiny} weight="medium" color={theme.accentColor}>
                {`${unit} ${progress}`}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    </Ripple>
  );
}

export function HistoryScreen() {
  const theme = useTheme();
  const auth = useAuth();
  const openDrawer = useOpenDrawer();
  const [activeTab, setActiveTab] = useState<HistoryTab>('today');
  const [groups, setGroups] = useState<ProfileHistoryGroup[]>([]);
  const [images, setImages] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(Boolean(auth.username));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const loadRequest = useRef(0);
  const thumbnailAttempts = useRef(new Set<string>());
  const mounted = useRef(true);

  const load = useCallback(async (force = false) => {
    const request = ++loadRequest.current;
    if (force) thumbnailAttempts.current.clear();
    const username = auth.username;
    if (!username) {
      setGroups([]);
      setImages(new Map());
      setLoading(false);
      setRefreshing(false);
      setImageError(null);
      return;
    }

    setLoading(!force);
    setRefreshing(force);
    setError(null);
    setImageError(null);
    try {
      const [historyResult, profileResult] = await Promise.allSettled([
        fetchProfileHistory(username, force),
        fetchProfileOverview(username, force),
      ]);
      if (request !== loadRequest.current) return;
      if (historyResult.status === 'rejected') throw historyResult.reason;
      setGroups(historyResult.value);

      if (profileResult.status === 'fulfilled') {
        const nextImages = new Map<string, string>();
        for (const update of profileResult.value.updates) {
          if (update.imageUrl) nextImages.set(`${update.kind}-${update.id}`, update.imageUrl);
        }
        setImages((current) => new Map([...current, ...nextImages]));
      }
    } catch (cause) {
      if (request === loadRequest.current) {
        setGroups([]);
        setError(cause instanceof Error ? cause.message : 'Unable to load MAL history.');
      }
    } finally {
      if (request === loadRequest.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [auth.username]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
      loadRequest.current += 1;
    };
  }, [load]);

  const refresh = useCallback(() => {
    void load(true);
  }, [load]);

  const cards = useMemo(
    () => groupHistory(groups, images, activeTab),
    [groups, images, activeTab],
  );

  useEffect(() => {
    const missing = cards.filter((item) => {
      const key = `${item.kind}-${item.id}`;
      if (item.imageUrl || thumbnailAttempts.current.has(key)) return false;
      thumbnailAttempts.current.add(key);
      return true;
    });
    if (!missing.length) return;

    void Promise.all(
      missing.map(async (item) => {
        const key = `${item.kind}-${item.id}`;
        try {
          const imageUrl = await mediaThumbnail(item.kind, item.id);
          if (!imageUrl) return false;
          if (mounted.current) {
            setImages((current) => {
              if (current.has(key)) return current;
              const next = new Map(current);
              next.set(key, imageUrl);
              return next;
            });
          }
          return true;
        } catch {
          return false;
        }
      }),
    ).then((results) => {
      if (!mounted.current) return;
      const failedCount = results.filter((result) => !result).length;
      setImageError(failedCount ? `${failedCount} thumbnail${failedCount === 1 ? '' : 's'} could not be loaded.` : null);
    });
  }, [cards]);

  if (!auth.username) {
    return (
      <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
        <AppBar title="History" onMenuPress={openDrawer} />
        <EmptyState
          icon="clock"
          title="Sign in to view history"
          message="Your recent anime and manga activity will appear here."
          style={styles.flex}
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar title="History" onMenuPress={openDrawer} />
      <TabStrip
        tabs={HISTORY_TABS}
        activeKey={activeTab}
        onChange={(key) => {
          setActiveTab(key as HistoryTab);
          setImageError(null);
        }}
        height={theme.dimens.tabStripHeight}
      />
      {imageError && !error ? (
        <AppText size={theme.fontSize.tiny} color={theme.brush.settingsSubtitle} style={styles.imageWarning}>
          {imageError}
        </AppText>
      ) : null}
      <FlatList
        data={cards}
        keyExtractor={(item) => `${item.kind}-${item.id}`}
        contentContainerStyle={cards.length ? styles.list : styles.flex}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[theme.accentColor]}
            tintColor={theme.accentColor}
          />
        }
        ListEmptyComponent={
          loading ? null : error ? (
            <EmptyState icon="clock" title="Could not load history" message={error} style={styles.flex} />
          ) : (
            <EmptyState
              icon="clock"
              title={`No history for ${activeTab === 'today' ? 'today' : activeTab === 'this-week' ? 'this week' : 'last week'}`}
              style={styles.flex}
            />
          )
        }
        renderItem={({ item }) => <HistoryCard item={item} />}
      />
      <LoadingOverlay visible={loading} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flexGrow: 1 },
  list: { paddingVertical: 8, paddingBottom: 24 },
  imageWarning: { paddingHorizontal: 12, paddingVertical: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginHorizontal: 8,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
  },
  thumbnail: { width: 64, height: 92 },
  cardContent: { flex: 1, minWidth: 0, gap: 6 },
  progressList: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  progressChip: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5 },
});
