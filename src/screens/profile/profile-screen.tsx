import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, Share, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { useAuth } from "@/api/auth";
import {
  fetchProfileFavorites,
  fetchProfileFriends,
  fetchProfileOverview,
  fetchProfileRecentUpdates,
  ProfileFavorite,
  ProfileFriend,
  ProfileOverview,
  ProfileRecentUpdate,
} from "@/api/scrape";
import { StatusKey } from "@/api/types";
import { AppBar } from "@/components/shell/app-bar";
import { AppIcon } from "@/components/ui/app-icons";
import { AppText } from "@/components/ui/app-text";
import { EmptyState, LoadingOverlay } from "@/components/ui/overlays";
import { RemoteImage } from "@/components/ui/remote-image";
import { Ripple } from "@/components/ui/ripple";
import { useTheme } from "@/theme/theme-context";

type ProfileTab = "stats" | "favorites" | "friends" | "updates";
type FavoriteKind = "anime" | "manga" | "character" | "people";

const FAVORITE_KINDS: { key: FavoriteKind; label: string }[] = [
  { key: "anime", label: "Anime" },
  { key: "manga", label: "Manga" },
  { key: "character", label: "Characters" },
  { key: "people", label: "People" },
];

const PROFILE_TABS: { key: ProfileTab; label: string }[] = [
  { key: "stats", label: "Stats" },
  { key: "favorites", label: "Favorites" },
  { key: "friends", label: "Friends" },
  { key: "updates", label: "Updates" },
];

function ProfileStats({
  title,
  kind,
  username,
  values,
}: {
  title: string;
  kind: "anime" | "manga";
  username: string;
  values: ProfileOverview["animeStats"];
}) {
  const theme = useTheme();
  const statusNames = new Set([
    "watching",
    "reading",
    "completed",
    "on hold",
    "dropped",
    "plan to watch",
    "plan to read",
  ]);
  const normalizedLabel = (label: string) =>
    label.toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  const parsedStatuses = values.filter(
    (item) =>
      statusNames.has(normalizedLabel(item.label)) &&
      Number(item.value.replace(/,/g, "")) >= 0,
  );
  const statusItems = parsedStatuses.some(
    (item) => normalizedLabel(item.label) === "on hold",
  )
    ? parsedStatuses
    : [...parsedStatuses, { label: "On-Hold", value: "0" }];
  const statuses = statusItems.filter(
    (item) => Number(item.value.replace(/,/g, "")) > 0,
  );
  const detailsOrder =
    kind === "anime"
      ? [
          ["rewatched", "Rewatched"],
          ["total entries", "Total Entries"],
          ["episodes", "Episodes"],
          ["days watched", "Days Watched"],
          ["mean score", "Mean Score"],
        ]
      : [
          ["reread", "Reread"],
          ["total entries", "Total Entries"],
          ["chapters", "Chapters Read"],
          ["days read", "Days Read"],
          ["mean score", "Mean Score"],
        ];
  const details = detailsOrder.flatMap(([label, displayLabel]) => {
    const item = values.find(
      (value) => normalizedLabel(value.label) === label,
    );
    return item ? [{ ...item, label: displayLabel }] : [];
  });
  const total = statuses.reduce(
    (sum, item) => sum + (Number(item.value.replace(/,/g, "")) || 0),
    0,
  );
  const colorFor = (label: string) => {
    const value = normalizedLabel(label);
    if (value === "watching" || value === "reading")
      return theme.semantic.watching;
    if (value === "completed") return theme.semantic.completed;
    if (value === "dropped") return theme.semantic.dropped;
    if (value === "on hold") return theme.semantic.onHold;
    return theme.semantic.planned;
  };
  const segments = statuses.reduce<
    { item: (typeof statuses)[number]; startAngle: number; endAngle: number }[]
  >((all, item) => {
    const startAngle = all[all.length - 1]?.endAngle ?? -90;
    const count = Number(item.value.replace(/,/g, "")) || 0;
    const endAngle = startAngle + (count / total) * 360;
    return [...all, { item, startAngle, endAngle }];
  }, []);
  const sectorPath = (from: number, to: number) => {
    const radius = 56;
    const center = 60;
    const start = (from * Math.PI) / 180;
    const end = (to * Math.PI) / 180;
    const x1 = center + radius * Math.cos(start);
    const y1 = center + radius * Math.sin(start);
    const x2 = center + radius * Math.cos(end);
    const y2 = center + radius * Math.sin(end);
    const largeArc = to - from > 180 ? 1 : 0;
    return `M ${center} ${center} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
  };
  return (
    <View
      style={[
        styles.profilePanel,
        { backgroundColor: theme.brush.animeItemBackground },
      ]}
    >
      <AppText
        size={theme.fontSize.medium}
        color={theme.accentColor}
        style={[styles.panelTitle, styles.centeredTitle]}
      >
        {title}
      </AppText>
      {total > 0 ? (
        <View style={styles.statusOverview}>
          <Svg width={120} height={120} viewBox="0 0 120 120">
            {segments.length === 1 ? (
              <Circle
                cx={60}
                cy={60}
                r={56}
                fill={colorFor(segments[0].item.label)}
              />
            ) : (
              segments.map(({ item, startAngle: from, endAngle: to }) => (
                <Path
                  key={item.label}
                  d={sectorPath(from, to)}
                  fill={colorFor(item.label)}
                />
              ))
            )}
          </Svg>
          <View style={styles.statusLegend}>
            {statusItems.map((item) => {
              const status = profileStatusKey(item.label, kind);
              return (
                <Ripple
                  key={item.label}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${item.value} ${item.label} ${kind} titles for ${username}`}
                  disabled={!status}
                  onPress={() => {
                    if (!status) return;
                    const mode = kind === "anime" ? "Anime" : "Manga";
                    router.push(
                      `/anime-list?mode=${mode}&status=${status}&username=${encodeURIComponent(username)}`,
                    );
                  }}
                  style={styles.statusRow}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: colorFor(item.label) },
                    ]}
                  />
                  <AppText
                    size={theme.fontSize.small}
                    color={theme.brush.text}
                    style={styles.statusLabel}
                    numberOfLines={1}
                  >
                    {item.label.replace(/-/g, " ")}
                  </AppText>
                  <AppText
                    size={theme.fontSize.small}
                    color={theme.brush.settingsSubtitle}
                  >
                    {item.value}
                  </AppText>
                </Ripple>
              );
            })}
          </View>
        </View>
      ) : null}
      {details.length ? (
        <View style={styles.statistics}>
          {details.map((item) => (
            <View
              key={item.label}
              style={[
                styles.statLine,
                { backgroundColor: theme.brush.deepBackground },
              ]}
            >
              <AppText
                size={theme.fontSize.small}
                color={theme.brush.settingsSubtitle}
                numberOfLines={1}
              >
                {item.label}
              </AppText>
              <AppText
                size={theme.fontSize.small}
                color={theme.brush.text}
                weight="medium"
              >
                {item.value}
              </AppText>
            </View>
          ))}
        </View>
      ) : !statuses.length ? (
        <AppText
          size={theme.fontSize.normal}
          color={theme.brush.settingsSubtitle}
        >
          No statistics available.
        </AppText>
      ) : null}
    </View>
  );
}

function profileStatusKey(label: string, kind: "anime" | "manga"): StatusKey | undefined {
  const normalized = label.toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  switch (normalized) {
    case "watching":
    case "reading":
      return "watching";
    case "completed":
      return "completed";
    case "on hold":
      return "on_hold";
    case "dropped":
      return "dropped";
    case "plan to watch":
      return kind === "manga" ? "plan_to_read" : "plan_to_watch";
    case "plan to read":
      return "plan_to_read";
    default:
      return undefined;
  }
}

export function ProfileScreen() {
  const theme = useTheme();
  const auth = useAuth();
  const params = useLocalSearchParams<{ username?: string }>();
  const username = (
    typeof params.username === "string" ? params.username : auth.username
  ).trim();
  const [tab, setTab] = useState<ProfileTab>("stats");
  const [favoriteKind, setFavoriteKind] = useState<FavoriteKind>("anime");
  const [favorites, setFavorites] = useState<ProfileFavorite[]>([]);
  const [friends, setFriends] = useState<ProfileFriend[]>([]);
  const [recentUpdates, setRecentUpdates] = useState<ProfileRecentUpdate[]>([]);
  const [profile, setProfile] = useState<ProfileOverview | null>(null);
  const [loadErrors, setLoadErrors] = useState<
    Partial<Record<"profile" | "favorites" | "friends" | "updates", string>>
  >({});
  const [loading, setLoading] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const refreshProfile = useCallback(() => {
    setRefreshing(true);
    setReloadToken((token) => token + 1);
  }, []);

  useEffect(() => {
    if (!username) return;
    let active = true;
    void (async () => {
      const force = reloadToken > 0;
      if (!force) {
        setLoading(true);
        setProfile(null);
        setFavorites([]);
        setFriends([]);
        setRecentUpdates([]);
      }
      setLoadErrors({});
      const results = await Promise.allSettled([
        fetchProfileOverview(username, force),
        fetchProfileFavorites(username, force),
        fetchProfileFriends(username, force),
        fetchProfileRecentUpdates(username, force),
      ]);
      if (!active) return;
      const errors: typeof loadErrors = {};
      const recordError = (
        key: keyof typeof errors,
        result: PromiseSettledResult<unknown>,
      ) => {
        if (result.status === "rejected") {
          errors[key] =
            result.reason instanceof Error
              ? result.reason.message
              : "Could not load this section.";
        }
      };
      if (results[0].status === "fulfilled") setProfile(results[0].value);
      else {
        recordError("profile", results[0]);
        recordError("updates", results[0]);
      }
      if (results[1].status === "fulfilled")
        setFavorites(results[1].value);
      else recordError("favorites", results[1]);
      if (results[2].status === "fulfilled")
        setFriends(results[2].value);
      else recordError("friends", results[2]);
      if (results[3].status === "fulfilled")
        setRecentUpdates(results[3].value);
      else recordError("updates", results[3]);
      setLoadErrors(errors);
      setLoading(false);
      setRefreshing(false);
    })();
    return () => {
      active = false;
    };
  }, [username, reloadToken]);

  const visibleFavorites = useMemo(
    () => favorites.filter((entry) => entry.kind === favoriteKind),
    [favorites, favoriteKind],
  );

  const visibleUpdates = useMemo(() => {
    return recentUpdates
      .map((entry) => ({
        ...entry,
        imageUrl:
          entry.imageUrl ??
          profile?.updates.find(
            (profileUpdate) =>
              profileUpdate.kind === entry.kind &&
              profileUpdate.id === entry.id,
          )?.imageUrl,
      }));
  }, [profile, recentUpdates]);

  const shareProfile = useCallback(() => {
    void Share.share({
      title: `${username}'s MAL profile`,
      message: `https://myanimelist.net/profile/${encodeURIComponent(username)}`,
    });
  }, [username]);

  const openFavorite = useCallback((entry: ProfileFavorite) => {
    if (entry.kind === "anime" || entry.kind === "manga") {
      router.push(
        `/details?kind=${entry.kind}&id=${entry.id}&title=${encodeURIComponent(entry.name)}`,
      );
    } else if (entry.kind === "character") {
      router.push(
        `/character-details?id=${entry.id}&title=${encodeURIComponent(entry.name)}`,
      );
    } else {
      router.push(
        `/person-details?id=${entry.id}&title=${encodeURIComponent(entry.name)}`,
      );
    }
  }, []);

  const profilePicture =
    profile?.imageUrl ??
    (auth.username.toLowerCase() === username.toLowerCase()
      ? auth.picture
      : undefined);
  const profileHeader = (
    <View style={styles.profileHeader}>
      {loadErrors.profile ? (
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          Profile information unavailable: {loadErrors.profile}
        </AppText>
      ) : null}
      <View
        style={[
          styles.profileSummary,
          { backgroundColor: theme.brush.animeItemBackground },
        ]}
      >
        {profilePicture ? (
          <RemoteImage
            uri={profilePicture}
            style={styles.avatar}
            radius={14}
          />
        ) : (
          <View
            style={[
              styles.avatar,
              styles.avatarFallback,
              { backgroundColor: theme.accentDark },
            ]}
          >
            <AppText size={theme.fontSize.big} color="#fff">
              {username.slice(0, 1).toUpperCase()}
            </AppText>
          </View>
        )}
        <View style={styles.headerText}>
          <AppText
            size={theme.fontSize.big}
            color={theme.brush.text}
            numberOfLines={1}
          >
            {username}
          </AppText>
          {profile?.details.slice(0, 4).map((item) => (
            <AppText
              key={item.label}
              size={theme.fontSize.small}
              color={theme.brush.settingsSubtitle}
              numberOfLines={1}
            >
              {item.label}: {item.value}
            </AppText>
          ))}
        </View>
        <Ripple
          accessibilityRole="button"
          accessibilityLabel="Share profile"
          onPress={shareProfile}
          style={[styles.profileShareAction, { backgroundColor: theme.brush.deepBackground }]}
        >
          <AppIcon name="share" size={18} color={theme.brush.text} />
        </Ripple>
      </View>
      {profile?.about ? (
        <View
          style={[
            styles.profilePanel,
            { backgroundColor: theme.brush.animeItemBackground },
          ]}
        >
          <AppText
            size={theme.fontSize.medium}
            color={theme.accentColor}
            style={styles.panelTitle}
          >
            About
          </AppText>
          <AppText size={theme.fontSize.normal} color={theme.brush.text}>
            {profile.about}
          </AppText>
        </View>
      ) : null}
      <View style={styles.profileTabs}>
        {PROFILE_TABS.map((item) => {
          const selected = tab === item.key;
          return (
            <Ripple
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setTab(item.key)}
              style={[
                styles.profileTab,
                {
                  backgroundColor: selected
                    ? theme.accentDark
                    : theme.brush.animeItemBackground,
                },
              ]}
            >
              <AppText
                size={theme.fontSize.small}
                color={selected ? "#fff" : theme.brush.text}
                numberOfLines={1}
              >
                {item.label}
              </AppText>
            </Ripple>
          );
        })}
      </View>
      {tab === "favorites" ? (
        <View style={styles.kindTabs}>
          {FAVORITE_KINDS.map((kind) => {
            const selected = kind.key === favoriteKind;
            return (
              <Ripple
                key={kind.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setFavoriteKind(kind.key)}
                style={[
                  styles.kindTab,
                  {
                    borderBottomColor: selected
                      ? theme.accentColor
                      : "transparent",
                  },
                ]}
              >
                <AppText
                  size={theme.fontSize.small}
                  color={selected ? theme.accentColor : theme.brush.text}
                  numberOfLines={1}
                >
                  {kind.label}
                </AppText>
              </Ripple>
            );
          })}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar title="Profile" />
      {!username ? (
        <EmptyState
          title="Sign in to view your profile"
          message="Your profile favorites and friends will appear here."
        />
      ) : (
        <>
          {tab === "stats" ? (
            <FlatList
              data={profile ? (["anime", "manga"] as const) : []}
              keyExtractor={(kind) => kind}
              ListHeaderComponent={profileHeader}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refreshProfile}
                  colors={[theme.accentColor]}
                  tintColor={theme.accentColor}
                />
              }
              ListEmptyComponent={
                loading
                  ? null
                  : loadErrors.profile
                    ? (
                        <EmptyState
                          title="Statistics unavailable"
                          message={loadErrors.profile}
                        />
                      )
                    : <EmptyState title="No statistics found" />
              }
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <View
                  style={item === "anime" ? styles.statsSectionGap : undefined}
                >
                  <ProfileStats
                    title={item === "anime" ? "Anime statistics" : "Manga statistics"}
                    kind={item}
                    username={username}
                    values={
                      item === "anime"
                        ? profile?.animeStats ?? []
                        : profile?.mangaStats ?? []
                    }
                  />
                </View>
              )}
            />
          ) : tab === "updates" ? (
            <FlatList
              data={visibleUpdates}
              keyExtractor={(entry) => `${entry.kind}-${entry.id}`}
              ListHeaderComponent={profileHeader}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refreshProfile}
                  colors={[theme.accentColor]}
                  tintColor={theme.accentColor}
                />
              }
              ListEmptyComponent={
                loading
                  ? null
                  : loadErrors.updates
                    ? (
                        <EmptyState
                          title="Updates unavailable"
                          message={loadErrors.updates}
                        />
                      )
                    : <EmptyState title="No updates from the last 3 weeks" />
              }
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <Ripple
                  onPress={() =>
                    router.push(
                      `/details?kind=${item.kind}&id=${item.id}&title=${encodeURIComponent(item.title)}`,
                    )
                  }
                  style={[
                    styles.favoriteRow,
                    { backgroundColor: theme.brush.animeItemBackground },
                  ]}
                >
                  <RemoteImage
                    uri={item.imageUrl}
                    style={styles.favoriteImage}
                  />
                  <View style={styles.updateText}>
                    <AppText
                      size={theme.fontSize.normal}
                      color={theme.brush.text}
                      numberOfLines={2}
                    >
                      {item.title}
                    </AppText>
                    <AppText
                      size={theme.fontSize.small}
                      color={theme.brush.settingsSubtitle}
                      numberOfLines={2}
                    >
                      {[item.progress, item.date]
                        .filter(Boolean)
                        .join(" · ") ||
                        (item.kind === "anime" ? "Anime" : "Manga")}
                    </AppText>
                  </View>
                </Ripple>
              )}
            />
          ) : tab === "favorites" ? (
            <FlatList
              data={visibleFavorites}
              keyExtractor={(entry) => `${entry.kind}-${entry.id}`}
              ListHeaderComponent={profileHeader}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refreshProfile}
                  colors={[theme.accentColor]}
                  tintColor={theme.accentColor}
                />
              }
              ListEmptyComponent={
                loading
                  ? null
                  : loadErrors.favorites
                    ? (
                        <EmptyState
                          title="Favorites unavailable"
                          message={loadErrors.favorites}
                        />
                      )
                    : <EmptyState title="No favorites found" />
              }
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <Ripple
                  onPress={() => openFavorite(item)}
                  style={[
                    styles.favoriteRow,
                    { backgroundColor: theme.brush.animeItemBackground },
                  ]}
                >
                  <RemoteImage
                    uri={item.imageUrl}
                    style={styles.favoriteImage}
                  />
                  <AppText
                    size={theme.fontSize.normal}
                    color={theme.brush.text}
                    numberOfLines={2}
                    style={styles.favoriteName}
                  >
                    {item.name}
                  </AppText>
                </Ripple>
              )}
            />
          ) : tab === "friends" ? (
            <FlatList
              data={friends}
              keyExtractor={(friend) => friend.username}
              ListHeaderComponent={profileHeader}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refreshProfile}
                  colors={[theme.accentColor]}
                  tintColor={theme.accentColor}
                />
              }
              ListEmptyComponent={
                loading
                  ? null
                  : loadErrors.friends
                    ? (
                        <EmptyState
                          title="Friends unavailable"
                          message={loadErrors.friends}
                        />
                      )
                    : <EmptyState title="No friends found" />
              }
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <Ripple
                  accessibilityLabel={`View ${item.username}'s profile`}
                  onPress={() =>
                    router.push(
                      `/profile?username=${encodeURIComponent(item.username)}`,
                    )
                  }
                  style={[
                    styles.friendRow,
                    { backgroundColor: theme.brush.animeItemBackground },
                  ]}
                >
                  <RemoteImage
                    uri={item.imageUrl}
                    style={styles.friendImage}
                    radius={8}
                  />
                  <View style={styles.friendText}>
                    <AppText
                      size={theme.fontSize.normal}
                      color={theme.brush.text}
                      numberOfLines={1}
                    >
                      {item.username}
                    </AppText>
                    {item.lastOnline ? (
                      <AppText
                        size={theme.fontSize.small}
                        color={theme.brush.settingsSubtitle}
                        numberOfLines={1}
                      >
                        {item.lastOnline}
                      </AppText>
                    ) : null}
                  </View>
                </Ripple>
              )}
            />
          ) : null}
        </>
      )}
      <LoadingOverlay visible={loading} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  profileHeader: { padding: 8, gap: 8 },
  profileSummary: {
    minHeight: 112,
    padding: 10,
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 12,
  },
  avatar: { width: 96, height: 96 },
  avatarFallback: {
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: { flex: 1, marginLeft: 12, gap: 3, minWidth: 0 },
  profileShareAction: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    marginLeft: 8,
  },
  profileTabs: { flexDirection: "row", gap: 5 },
  profileTab: {
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderRadius: 8,
  },
  kindTabs: { flexDirection: "row", minHeight: 42 },
  kindTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 2,
  },
  list: { padding: 8, paddingBottom: 24 },
  profilePanel: { padding: 12, borderRadius: 10 },
  panelTitle: { marginBottom: 8 },
  centeredTitle: { textAlign: "center" },
  statsSectionGap: { marginBottom: 14 },
  statusOverview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  statusLegend: {
    flex: 1,
    gap: 8,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusLabel: { flex: 1 },
  statistics: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statLine: {
    width: "48%",
    minHeight: 48,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: "space-between",
    gap: 3,
  },
  favoriteRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 72,
    padding: 8,
    marginBottom: 6,
    borderRadius: 8,
  },
  favoriteImage: { width: 56, height: 72, borderRadius: 4 },
  favoriteName: { flex: 1, paddingHorizontal: 10 },
  friendRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 72,
    padding: 8,
    marginBottom: 6,
    borderRadius: 8,
  },
  friendImage: { width: 56, height: 56 },
  friendText: { flex: 1, paddingHorizontal: 10, gap: 4 },
  updateText: { flex: 1, paddingHorizontal: 10, gap: 4 },
});
