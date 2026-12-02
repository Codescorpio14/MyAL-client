import { Redirect, router, Tabs } from "expo-router";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/api/auth";
import { AppIcon } from "@/components/ui/app-icons";
import { useTheme } from "@/theme/theme-context";

export default function MainLayout() {
  const theme = useTheme();
  const auth = useAuth();
  const insets = useSafeAreaInsets();

  if (!auth.authenticated) return <Redirect href="/login" />;

  return (
    <Tabs
      initialRouteName="anime"
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarActiveTintColor: theme.accentColor,
        tabBarInactiveTintColor: theme.brush.settingsSubtitle,
        tabBarStyle: {
          height: 60 + insets.bottom,
          marginHorizontal: 0,
          marginBottom: 0,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 4),
          borderRadius: 0,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.brush.appBars,
          backgroundColor: theme.brush.appBars,
          elevation: 0,
          shadowOpacity: 0,
        },
        tabBarItemStyle: { justifyContent: "center", paddingVertical: 0 },
        tabBarIconStyle: { marginTop: 2, marginBottom: 0 },
        tabBarLabelStyle: { fontSize: 11, marginBottom: 2 },
      }}
    >
      <Tabs.Screen
        name="anime"
        options={{
          title: "Anime",
          tabBarIcon: ({ color }) => (
            <AppIcon name="image_alt" size={28} color={color.toString()} />
          ),
        }}
      />
      <Tabs.Screen
        name="manga"
        options={{
          title: "Manga",
          tabBarIcon: ({ color }) => (
            <AppIcon name="books" size={28} color={color.toString()} />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: "Calendar",
          tabBarIcon: ({ color }) => (
            <AppIcon name="calendar" size={28} color={color.toString()} />
          ),
        }}
      />
      <Tabs.Screen
        name="seasonal"
        options={{
          title: "Seasonal",
          tabBarIcon: ({ color }) => (
            <AppIcon name="seasonal" size={28} color={color.toString()} />
          ),
        }}
      />
      <Tabs.Screen
        name="(stack)"
        options={{
          title: "More",
          tabBarIcon: ({ color }) => (
            <AppIcon name="hamburger" size={28} color={color.toString()} />
          ),
        }}
        listeners={{
          tabPress: () => {
            router.dismissTo("/(main)/(stack)");
          },
        }}
      />
    </Tabs>
  );
}
