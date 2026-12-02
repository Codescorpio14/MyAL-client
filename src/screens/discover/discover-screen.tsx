import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { DiscoverShelf, fetchDiscoverShelves } from '@/api/discover';
import { LibraryItem } from '@/api/types';
import { AppBar } from '@/components/shell/app-bar';
import { useOpenDrawer } from '@/components/shell/use-open-drawer';
import { AppIcon } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, LoadingOverlay } from '@/components/ui/overlays';
import { RemoteImage } from '@/components/ui/remote-image';
import { Ripple } from '@/components/ui/ripple';
import { useTheme } from '@/theme/theme-context';

function DiscoverCard({ item }: { item: LibraryItem }) {
  const theme = useTheme();

  return (
    <Ripple
      accessibilityRole="button"
      accessibilityLabel={`Open ${item.title}`}
      onPress={() =>
        router.push({
          pathname: '/details',
          params: { kind: item.kind, id: String(item.id), title: item.title },
        })
      }
      style={styles.card}>
      <View style={[styles.poster, { backgroundColor: theme.brush.appBars }]}>
        <RemoteImage uri={item.imageUrl} style={StyleSheet.absoluteFill} />
        <LinearGradient
          pointerEvents="none"
          colors={['transparent', 'rgba(0,0,0,0.9)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.posterGradient}
        />
        {item.score != null && item.score > 0 ? (
          <View style={styles.scoreBadge}>
            <AppIcon name="favourite" size={11} color="#FFD54F" />
            <AppText size={theme.fontSize.tiny} weight="medium" color="#fff">
              {item.score.toFixed(1)}
            </AppText>
          </View>
        ) : null}
        <AppText
          size={theme.fontSize.small}
          weight="medium"
          color="#fff"
          numberOfLines={2}
          style={styles.posterTitle}>
          {item.title}
        </AppText>
      </View>
    </Ripple>
  );
}

export function DiscoverScreen() {
  const theme = useTheme();
  const openDrawer = useOpenDrawer();
  const [shelves, setShelves] = useState<DiscoverShelf[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const visibleShelves = shelves.filter((shelf) => shelf.items.length > 0 || shelf.error);

  const load = useCallback(async (force = false) => {
    setLoading(!force);
    setRefreshing(force);
    setLoadError(null);
    try {
      setShelves(await fetchDiscoverShelves(force));
    } catch (cause) {
      setShelves([]);
      setLoadError(cause instanceof Error ? cause.message : 'Unable to load Discover.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchDiscoverShelves()
      .then((result) => {
        if (active) setShelves(result);
      })
      .catch((cause) => {
        if (!active) return;
        setShelves([]);
        setLoadError(cause instanceof Error ? cause.message : 'Unable to load Discover.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar title="Discover" onMenuPress={openDrawer} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            colors={[theme.accentColor]}
            tintColor={theme.accentColor}
          />
        }>
        {loadError ? (
          <EmptyState icon="search" title="Could not load Discover" message={loadError} style={styles.empty} />
        ) : (
          <>
            {visibleShelves.length === 0 && !loading ? (
              <EmptyState icon="search" title="No discovery lists available" style={styles.empty} />
            ) : null}
            {visibleShelves.map((shelf) => (
              <View key={shelf.key} style={styles.shelf}>
                <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text} style={styles.shelfTitle}>
                  {shelf.title}
                </AppText>
                {shelf.error ? (
                  <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} style={styles.message}>
                    {shelf.error}
                  </AppText>
                ) : shelf.items.length === 0 ? (
                  <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} style={styles.message}>
                    No titles to show right now.
                  </AppText>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.shelfItems}>
                    {shelf.items.map((item) => (
                      <DiscoverCard key={`${item.kind}-${item.id}`} item={item} />
                    ))}
                  </ScrollView>
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <LoadingOverlay visible={loading} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  empty: { flex: 1 },
  content: { flexGrow: 1, paddingVertical: 18, paddingBottom: 28, gap: 22 },
  shelf: { gap: 9 },
  shelfTitle: { marginHorizontal: 14 },
  shelfItems: { paddingHorizontal: 12, gap: 9 },
  card: { width: 116, height: 174 },
  poster: { flex: 1, overflow: 'hidden', borderRadius: 6 },
  posterGradient: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 74 },
  posterTitle: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  scoreBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  message: { marginHorizontal: 14 },
});
