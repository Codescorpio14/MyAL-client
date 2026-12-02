import { router } from "expo-router";
import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { FloatingSearchBar } from "@/components/shell/floating-search-bar";
import { AppIcon, IconName } from "@/components/ui/app-icons";
import { AppText } from "@/components/ui/app-text";
import { Ripple } from "@/components/ui/ripple";
import { RemoteImage } from "@/components/ui/remote-image";
import { useAuth } from "@/api/auth";
import { useTheme } from "@/theme/theme-context";

interface OtherRoute {
  label: string;
  icon: IconName;
  href: string;
}

const SECTIONS: { title: string; routes: OtherRoute[] }[] = [
  {
    title: "Browse",
    routes: [
      { label: "Discover", icon: "search", href: "/discover" },
      { label: "Seasonal Anime", icon: "seasonal", href: "/seasonal?category=SeasonalAnime" },
      { label: "Top Anime", icon: "image_alt", href: "/seasonal?category=TopAnime" },
      { label: "Top Manga", icon: "books", href: "/seasonal?category=TopManga" },
    ],
  },
  {
    title: "Explore",
    routes: [
      { label: "Recommendations", icon: "recom", href: "/recommendations" },
      { label: "Articles & News", icon: "newspaper", href: "/articles" },
    ],
  },
  {
    title: "Community",
    routes: [
      { label: "Promotional videos", icon: "video", href: "/videos" },
      { label: "Forums", icon: "forum", href: "/forums" },
      { label: "History", icon: "clock", href: "/history" },
      { label: "Clubs", icon: "club", href: "/clubs" },
    ],
  },
  {
    title: "Settings",
    routes: [{ label: "Settings", icon: "settings", href: "/settings" }],
  },
];

export function OthersScreen() {
  const theme = useTheme();
  const auth = useAuth();

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <FloatingSearchBar
        placeholder="Global search"
        onPress={() => router.push("/search")}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <View
          style={[
            styles.accountRow,
            { backgroundColor: theme.brush.pivotHeaderBackground },
          ]}
        >
          <Ripple
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            onPress={() => router.push("/profile")}
            style={styles.profile}
          >
            {auth.picture ? (
              <RemoteImage uri={auth.picture} style={styles.avatar} radius={22} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: theme.accentDark }]}>
                <AppIcon name="account" size={23} color="#fff" />
              </View>
            )}
            <AppText
              size={theme.fontSize.medium}
              weight="medium"
              color={theme.brush.text}
              numberOfLines={1}
              style={styles.username}
            >
              {auth.username}
            </AppText>
          </Ripple>
          <Ripple
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            onPress={() => router.push("/notifications")}
            style={[styles.accountAction, { backgroundColor: theme.mode === "dark" ? "#493137" : "#FCE8EB" }]}
          >
            <AppIcon name="notification" size={22} color={theme.mode === "dark" ? "#F2A5B0" : "#B94053"} />
          </Ripple>
          <Ripple
            accessibilityRole="button"
            accessibilityLabel="Messages"
            onPress={() => router.push("/messages")}
            style={[styles.accountAction, { backgroundColor: theme.mode === "dark" ? "#293A4A" : "#E5F1FC" }]}
          >
            <AppIcon name="message" size={22} color={theme.mode === "dark" ? "#9BCBF3" : "#367FB5"} />
          </Ripple>
        </View>
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <AppText
              size={theme.fontSize.normal}
              color={theme.brush.settingsSubtitle}
              style={styles.sectionTitle}
            >
              {section.title}
            </AppText>
            <View
              style={[
                styles.routeList,
                { backgroundColor: theme.brush.hamburgerInnerBackground },
              ]}
            >
              {section.routes.map((route) => (
                <Ripple
                  key={route.href}
                  accessibilityRole="button"
                  onPress={() => router.push(route.href as never)}
                  style={[
                    styles.route,
                    { borderBottomColor: theme.brush.detailsGeneralBorder },
                  ]}
                >
                  <AppIcon
                    name={route.icon}
                    size={22}
                    color={theme.accentColor}
                  />
                  <AppText
                    size={theme.fontSize.medium}
                    color={theme.brush.text}
                    style={styles.routeLabel}
                  >
                    {route.label}
                  </AppText>
                  <AppText size={theme.fontSize.big} color={theme.brush.settingsSubtitle}>
                    ›
                  </AppText>
                </Ripple>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 14, paddingTop: 4, paddingBottom: 20, gap: 18 },
  accountRow: {
    minHeight: 56,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
  },
  profile: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 40, height: 40 },
  avatarFallback: { borderRadius: 20, alignItems: "center", justifyContent: "center" },
  username: { flex: 1 },
  accountAction: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  section: { gap: 8 },
  sectionTitle: { marginLeft: 8 },
  routeList: { borderRadius: 16, overflow: "hidden" },
  route: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  routeLabel: { flex: 1, marginLeft: 14 },
});
