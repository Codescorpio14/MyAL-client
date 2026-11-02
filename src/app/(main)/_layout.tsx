import { Redirect, router, Tabs } from "expo-router";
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
        tabBarShowLabel: false,
        tabBarActiveTintColor: theme.accentColor,
        tabBarInactiveTintColor: theme.brush.settingsSubtitle,
        tabBarStyle: {
          height: 60 + insets.bottom,
          marginHorizontal: 14,
          marginBottom: Math.max(insets.bottom, 8) + 8,
          paddingTop: 4,
          paddingBottom: Math.max(insets.bottom, 4),
          borderRadius: 28,
          borderTopWidth: 0,
          backgroundColor: theme.brush.hamburgerInnerBackground,
          elevation: 10,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 5 },
          shadowOpacity: 0.18,
          shadowRadius: 12,
        },
        tabBarItemStyle: { justifyContent: "center", paddingVertical: 0 },
        tabBarIconStyle: { marginTop: 0, marginBottom: 0 },
      }}
    >
      <Tabs.Screen
        name="anime"
        options={{
          title: "Anime",
          tabBarIcon: ({ color }) => (
            <AppIcon name="list" size={28} color={color.toString()} />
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
          title: "Others",
          tabBarIcon: ({ color }) => (
            <AppIcon name="more" size={28} color={color.toString()} />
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
