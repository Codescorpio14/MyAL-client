import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";

import {
  CommunityRecommendation,
  fetchCommunityRecommendations,
} from "@/api/scrape";
import { AppBar } from "@/components/shell/app-bar";
import { useOpenDrawer } from "@/components/shell/use-open-drawer";
import { AppText } from "@/components/ui/app-text";
import { EmptyState, LoadingOverlay } from "@/components/ui/overlays";
import { RemoteImage } from "@/components/ui/remote-image";
import { Ripple } from "@/components/ui/ripple";
import { TabDef, TabStrip } from "@/components/ui/tab-strip";
import { useTheme } from "@/theme/theme-context";

type Kind = "anime" | "manga";
interface RecommendationCardData {
  id: number;
  kind: Kind;
  title: string;
  imageUrl?: string;
  sourceTitle: string;
  sourceImageUrl?: string;
  description: string;
  sourceId: number;
  sourceKind: Kind;
}

function fromCommunity(
  rows: CommunityRecommendation[],
): RecommendationCardData[] {
  return rows.map((item) => ({
    id: item.id,
    kind: item.kind,
    title: item.title,
    imageUrl: item.imageUrl,
    sourceTitle: item.sourceTitle,
    sourceImageUrl: item.sourceImageUrl,
    description: item.description,
    sourceId: item.sourceId,
    sourceKind: item.sourceKind,
  }));
}

function RecommendationPosterCard({
  label,
  imageUrl,
  title,
  onPress,
}: {
  label: string;
  imageUrl?: string;
  title: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Ripple
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${title}`}
      onPress={onPress}
      style={[styles.posterCard, { backgroundColor: theme.brush.appBars }]}
    >
      <RemoteImage uri={imageUrl} style={StyleSheet.absoluteFill} />
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", "rgba(0,0,0,0.88)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.posterGradient}
      />
      <View style={styles.posterLabel}>
        <AppText
          size={theme.fontSize.tiny}
          weight="medium"
          color="#fff"
          numberOfLines={1}
        >
          {label}
        </AppText>
      </View>
      <AppText
        size={theme.fontSize.small}
        weight="medium"
        color="#fff"
        numberOfLines={2}
        style={styles.posterTitle}
      >
        {title}
      </AppText>
    </Ripple>
  );
}

export function RecommendationsScreen() {
  const theme = useTheme();
  const openDrawer = useOpenDrawer();
  const [kind, setKind] = useState<Kind>("anime");
  const [items, setItems] = useState<RecommendationCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (force = false) => {
      setLoading(!force);
      setRefreshing(force);
      setError(null);
      try {
        const data = fromCommunity(
          await fetchCommunityRecommendations(kind, force),
        );
        setItems(data);
      } catch (cause) {
        setItems([]);
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load recommendations.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [kind],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const data = fromCommunity(await fetchCommunityRecommendations(kind));
        if (active) setItems(data);
      } catch (cause) {
        if (!active) return;
        setItems([]);
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load recommendations.",
        );
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [kind]);

  const refresh = useCallback(async () => {
    await load(true);
  }, [load]);

  const kindTabs: TabDef[] = [
    { key: "anime", label: "Anime" },
    { key: "manga", label: "Manga" },
  ];

  return (
    <View
      style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}
    >
      <AppBar
        title="Recommendations"
        onMenuPress={openDrawer}
      />
      <TabStrip
        tabs={kindTabs}
        activeKey={kind}
        onChange={(key) => {
          setKind(key as Kind);
          setLoading(true);
          setError(null);
          setItems([]);
        }}
        height={theme.dimens.tabStripHeight}
      />
      <FlatList
        data={items}
        keyExtractor={(item, index) => `${item.kind}-${item.id}-${index}`}
        contentContainerStyle={items.length ? styles.list : styles.flex}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            colors={[theme.accentColor]}
            tintColor={theme.accentColor}
          />
        }
        ListEmptyComponent={
          loading ? null : error ? (
            <EmptyState
              icon="recom"
              title="Could not load recommendations"
              message={error}
              style={styles.flex}
            />
          ) : (
            <EmptyState
              icon="recom"
              title="No recommendations found"
              style={styles.flex}
            />
          )
        }
        renderItem={({ item, index }) => {
          const cardBackground =
            index % 2 === 0
              ? theme.brush.rowAlternate1
              : theme.brush.rowAlternate2;
          const openDetails = (id: number, mediaKind: Kind, title: string) =>
            router.push({
              pathname: "/details",
              params: { kind: mediaKind, id: String(id), title },
            });

          return (
            <View
              style={[
                styles.recommendationCard,
                {
                  backgroundColor: cardBackground,
                  borderColor: theme.brush.detailsGeneralBorder,
                },
              ]}
            >
              <View style={styles.comparisonRow}>
                <RecommendationPosterCard
                  label="IF YOU LIKE"
                  imageUrl={item.sourceImageUrl}
                  title={item.sourceTitle}
                  onPress={() =>
                    openDetails(
                      item.sourceId,
                      item.sourceKind,
                      item.sourceTitle,
                    )
                  }
                />
                <AppText
                  size={theme.fontSize.medium}
                  weight="medium"
                  color={theme.accentColor}
                  style={styles.arrow}
                >
                  →
                </AppText>
                <RecommendationPosterCard
                  label="YOU MIGHT LIKE"
                  imageUrl={item.imageUrl}
                  title={item.title}
                  onPress={() => openDetails(item.id, item.kind, item.title)}
                />
              </View>
              {item.description ? (
                <AppText
                  size={theme.fontSize.small}
                  color={theme.brush.settingsSubtitle}
                >
                  {item.description}
                </AppText>
              ) : null}
            </View>
          );
        }}
      />
      <LoadingOverlay visible={loading} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flexGrow: 1 },
  list: { padding: 8, paddingBottom: 24 },
  recommendationCard: {
    padding: 10,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    gap: 10,
  },
  comparisonRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  arrow: { width: 20, textAlign: "center" },
  posterCard: { flex: 1, height: 220, borderRadius: 6, overflow: "hidden" },
  posterGradient: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 78,
  },
  posterLabel: {
    position: "absolute",
    top: 6,
    left: 6,
    maxWidth: "90%",
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: "rgba(0,0,0,0.64)",
  },
  posterTitle: {
    position: "absolute",
    left: 6,
    right: 6,
    bottom: 6,
    textShadowColor: "rgba(0,0,0,0.7)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
