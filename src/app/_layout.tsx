import {
  DefaultTheme,
  ThemeProvider as NavThemeProvider,
} from "expo-router/react-navigation";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import {
  AppState,
  Linking,
  Modal,
  StyleSheet,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  checkForAppUpdate,
  snoozeAppUpdate,
  UPDATE_CHECK_INTERVAL_MS,
  useAppUpdate,
} from "@/api/app-updates";
import { hydrateAuth } from "@/api/auth";
import { AppIcon } from "@/components/ui/app-icons";
import { AppText } from "@/components/ui/app-text";
import { Ripple } from "@/components/ui/ripple";
import { hydrateSettings, useSettings } from "@/store/settings";
import { ThemeProvider, useTheme } from "@/theme/theme-context";

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Maps our token-based theme onto the react-navigation theme so tabs,
 * headers and ripples pick up the selected accent/light-dark mode.
 */
function useNavigationTheme() {
  const theme = useTheme();
  return useMemo(() => {
    const base = theme.mode === "dark";
    return {
      ...DefaultTheme,
      dark: base,
      colors: {
        primary: theme.accentColor,
        background: theme.brush.deepBackground,
        card: theme.brush.hamburgerInnerBackground,
        text: theme.brush.text,
        border: theme.brush.detailsGeneralBorder,
        notification: theme.semantic.notificationRed,
      },
    };
  }, [theme]);
}

function RootNavigator() {
  const navTheme = useNavigationTheme();
  const theme = useTheme();
  const settings = useSettings();
  const update = useAppUpdate();
  const [releaseLinkError, setReleaseLinkError] = useState("");

  useEffect(() => {
    if (!settings.autoCheckForUpdates) return;

    const check = () => {
      void checkForAppUpdate();
    };
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === "active") check();
    }, UPDATE_CHECK_INTERVAL_MS);
    check();

    return () => {
      appStateSubscription.remove();
      clearInterval(interval);
    };
  }, [settings.autoCheckForUpdates]);

  const dismissUpdatePrompt = async (version: string) => {
    try {
      await snoozeAppUpdate(version);
    } catch {
      // The prompt closes immediately; a failed snooze is logged by the update service.
    }
  };

  const openUpdateRelease = async (version: string, url: string) => {
    setReleaseLinkError("");
    try {
      await Linking.openURL(url);
      await dismissUpdatePrompt(version);
    } catch (error) {
      console.warn("Unable to open the GitHub release page.", error);
      setReleaseLinkError("Unable to open GitHub. You can close this notice and try again later.");
    }
  };

  return (
    <NavThemeProvider value={navTheme}>
      <>
        <StatusBar style={theme.mode === "dark" ? "light" : "dark"} />
        <Stack screenOptions={{ headerShown: false, animation: "fade" }}>
          <Stack.Screen name="(main)" />
          <Stack.Screen
            name="login"
            options={{ animation: "slide_from_bottom" }}
          />
        </Stack>
        <Modal
          visible={update.promptVisible && update.latestRelease !== null}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (update.latestRelease) {
              void dismissUpdatePrompt(update.latestRelease.version);
            }
          }}
        >
          <View style={styles.updateBackdrop}>
            {update.latestRelease ? (
              <View
                accessibilityViewIsModal
                style={[
                  styles.updateCard,
                  { backgroundColor: theme.brush.hamburgerInnerBackground },
                ]}
              >
                <View style={styles.updateHeader}>
                  <View
                    style={[
                      styles.updateIcon,
                      { backgroundColor: theme.accentOpaque },
                    ]}
                  >
                    <AppIcon
                      name="info"
                      size={24}
                      color={theme.accentColor}
                    />
                  </View>
                  <View style={styles.updateHeading}>
                    <AppText
                      size={theme.fontSize.big}
                      weight="medium"
                      color={theme.brush.text}
                    >
                      Update available
                    </AppText>
                    <AppText
                      size={theme.fontSize.small}
                      color={theme.brush.settingsSubtitle}
                    >
                      Version {update.latestRelease.version} is ready on GitHub.
                    </AppText>
                  </View>
                  <Ripple
                    accessibilityRole="button"
                    accessibilityLabel="Close update notice"
                    onPress={() =>
                      void dismissUpdatePrompt(update.latestRelease!.version)
                    }
                    style={styles.updateClose}
                  >
                    <AppIcon
                      name="close"
                      size={21}
                      color={theme.brush.settingsSubtitle}
                    />
                  </Ripple>
                </View>
                <AppText
                  size={theme.fontSize.normal}
                  color={theme.brush.text}
                  style={styles.updateDescription}
                >
                  A newer version of MyAL Client is available. You can update
                  now or close this notice and keep using the app.
                </AppText>
                {releaseLinkError ? (
                  <AppText size={theme.fontSize.small} color="#D64545">
                    {releaseLinkError}
                  </AppText>
                ) : null}
                <View style={styles.updateActions}>
                  <Ripple
                    accessibilityRole="button"
                    onPress={() =>
                      void dismissUpdatePrompt(update.latestRelease!.version)
                    }
                    style={[
                      styles.updateButton,
                      {
                        backgroundColor: theme.brush.animeItemBackground,
                        borderColor: theme.brush.detailsGeneralBorder,
                      },
                    ]}
                  >
                    <AppText
                      size={theme.fontSize.normal}
                      color={theme.brush.text}
                    >
                      Not now
                    </AppText>
                  </Ripple>
                  <Ripple
                    accessibilityRole="button"
                    onPress={() =>
                      void openUpdateRelease(
                        update.latestRelease!.version,
                        update.latestRelease!.url,
                      )
                    }
                    style={[
                      styles.updateButton,
                      { backgroundColor: theme.accentDark },
                    ]}
                  >
                    <AppText
                      size={theme.fontSize.normal}
                      weight="medium"
                      color="#fff"
                    >
                      View update
                    </AppText>
                    <AppIcon name="go" size={18} color="#fff" />
                  </Ripple>
                </View>
              </View>
            ) : null}
          </View>
        </Modal>
      </>
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([hydrateSettings(), hydrateAuth()])
      .catch((error: unknown) => {
        console.error("Unable to restore app data securely.", error);
      })
      .finally(() => {
        setReady(true);
        SplashScreen.hideAsync().catch(() => {});
      });
  }, []);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  updateBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
    backgroundColor: "rgba(0, 0, 0, 0.62)",
  },
  updateCard: {
    width: "100%",
    maxWidth: 420,
    padding: 18,
    borderRadius: 18,
    elevation: 12,
    gap: 12,
  },
  updateHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  updateIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
  },
  updateHeading: { flex: 1, gap: 4 },
  updateClose: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  updateDescription: { lineHeight: 21 },
  updateActions: { flexDirection: "row", gap: 10, marginTop: 2 },
  updateButton: {
    minHeight: 46,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    gap: 6,
  },
});
