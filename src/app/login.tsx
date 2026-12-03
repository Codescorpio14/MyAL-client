import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Image,
  ImageBackground,
  Linking,
  StyleSheet,
  View,
} from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import WebView, { WebViewMessageEvent } from "react-native-webview";

import {
  MAL_AUTHORIZE_URL,
  completeSignIn,
  randomPkceChallenge,
  signOut,
  useAuth,
} from "@/api/auth";
import { AppText } from "@/components/ui/app-text";
import { AccentButton, Fab } from "@/components/ui/buttons";
import { Ripple } from "@/components/ui/ripple";
import { useTheme } from "@/theme/theme-context";

const CHROME_UA =
  "Mozilla/5.0 (Linux; Android 7.0; SM-G930V Build/NRD90M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/59.0.3071.125 Mobile Safari/537.36";

/**
 * MAL's OAuth authorize page handles both website sign-in and the app-access
 * consent step, then returns an authorization code to the WebView.
 */
export default function LoginScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const auth = useAuth();

  const [authAttempt, setAuthAttempt] = useState<{
    verifier: string;
    state: string;
    authorizeUrl: string;
  } | null>(null);
  const [webVisible, setWebVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const webRef = useRef<WebView>(null);
  const cookiesRef = useRef("");
  const startRef = useRef(false);
  const tokenRef = useRef(false);

  function isOAuthCallback(url: string): boolean {
    try {
      return new URL(url).pathname.endsWith("/maloauth");
    } catch {
      return false;
    }
  }

  async function handleToken(url: string) {
    if (tokenRef.current) return;
    let callback: URL;
    try {
      callback = new URL(url);
    } catch {
      failSignin("MAL returned an invalid authorization response.");
      return;
    }
    tokenRef.current = true;
    setBusy(true);
    const authorizationError = callback.searchParams.get("error");
    if (authorizationError) {
      failSignin(
        authorizationError === "access_denied"
          ? "You cancelled MAL authorization."
          : `MAL authorization failed: ${authorizationError}`,
      );
      return;
    }
    if (!authAttempt) {
      failSignin("Sign-in expired. Please start again.");
      return;
    }
    const code = callback.searchParams.get("code");
    if (!code) {
      failSignin("Malformed authorization response.");
      return;
    }
    const result = await completeSignIn(
      cookiesRef.current,
      code,
      authAttempt.verifier,
      authAttempt.state,
      callback.searchParams.get("state"),
    );
    if (result.ok) {
      setBusy(false);
      setWebVisible(false);
      router.replace("/(main)/anime");
      return;
    }
    failSignin(result.reason ?? "Sign in failed.");
  }

  function failSignin(message: string) {
    startRef.current = false;
    tokenRef.current = false;
    webRef.current?.stopLoading();
    setBusy(false);
    setWebVisible(false);
    setError(message);
  }

  function onStartSignIn() {
    if (startRef.current) return;
    startRef.current = true;
    setError(null);
    setBusy(false);
    cookiesRef.current = "";
    tokenRef.current = false;
    const verifier = randomPkceChallenge();
    const state = randomPkceChallenge(32);
    setAuthAttempt({
      verifier,
      state,
      authorizeUrl: MAL_AUTHORIZE_URL(verifier, state),
    });
    setWebVisible(true);
  }

  const cancelSignIn = useCallback(() => {
    webRef.current?.stopLoading();
    startRef.current = false;
    tokenRef.current = false;
    setBusy(false);
    setWebVisible(false);
  }, []);

  const handleBack = useCallback(() => {
    if (webVisible) {
      cancelSignIn();
    } else if (router.canGoBack()) {
      router.back();
    }
  }, [cancelSignIn, webVisible]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (webVisible) {
          cancelSignIn();
          return true;
        }
        return !router.canGoBack();
      },
    );
    return () => subscription.remove();
  }, [cancelSignIn, webVisible]);

  function onMessage(event: WebViewMessageEvent) {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        value?: string;
      };
      if (msg.type === "cookies" && msg.value) cookiesRef.current = msg.value;
    } catch {
      /* not our message */
    }
  }

  return (
    <ImageBackground
      source={require("../../assets/login/login-bg.png")}
      resizeMode="cover"
      style={[styles.root, { paddingTop: insets.top }]}
      imageStyle={styles.backgroundImage}
    >
      <View pointerEvents="none" style={styles.backgroundOverlay} />
      {!webVisible ? (
        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingBottom: 96 + insets.bottom },
          ]}
        >
          <View style={[styles.card, { borderLeftColor: theme.accentColor }]}>
            <View style={styles.logoBox}>
              <Image
                source={require("../../assets/login/wide_logo.png")}
                style={{
                  width: "100%",
                  height: 100,
                  tintColor: "#FFFFFF",
                }}
                resizeMode="contain"
              />
            </View>

            <View style={styles.cardBody}>
              <AccentButton
                label="Sign In with MyAnimeList"
                onPress={onStartSignIn}
                style={{ marginTop: 10, borderRadius: 8, overflow: "hidden" }}
              />

              {error ? (
                <AppText
                  size={theme.fontSize.small}
                  color={theme.semantic.notificationRed}
                  style={{ textAlign: "center", marginTop: 6 }}
                >
                  {error}
                </AppText>
              ) : null}

              <AppText
                size={theme.fontSize.normal}
                color="#fff"
                style={{ textAlign: "center", marginTop: 5 }}
              >
                Secure sign-in is provided by MyAnimeList. Your password is
                never entered into or stored by MyAL Client.
              </AppText>
            </View>
          </View>
        </ScrollView>
      ) : null}

      {/* Bottom action row — Register / Log out / Problems (LogInPage.xml) */}
      <View
        pointerEvents={webVisible ? "none" : "auto"}
        style={[styles.bottomRow, { bottom: 16 + insets.bottom }]}
      >
        <Ripple
          onPress={() =>
            void Linking.openURL("https://myanimelist.net/register.php")
          }
          style={styles.bottomSide}
        >
          <AppText size={theme.fontSize.semiNormal} color={theme.accentColor}>
            Register!
          </AppText>
        </Ripple>

        {auth.authenticated ? (
          <Ripple
            onPress={() => {
              void signOut();
            }}
            style={[
              styles.logoutBtn,
              {
                backgroundColor: theme.accentColor,
                borderColor: theme.accentColor,
              },
            ]}
          >
            <AppText size={theme.fontSize.normal} color={theme.brush.text}>
              Log out
            </AppText>
          </Ripple>
        ) : null}

        <Ripple
          onPress={() => void Linking.openURL("https://myanimelist.net/")}
          style={[styles.bottomSide, { alignItems: "flex-end" }]}
        >
          <AppText
            size={theme.fontSize.semiNormal}
            color={theme.accentColor}
            style={{ textAlign: "right" }}
          >
            {"Problems?\nTwitter or Fb?"}
          </AppText>
        </Ripple>
      </View>

      {webVisible ? (
        <WebView
          ref={webRef}
          style={StyleSheet.absoluteFill}
          source={{ uri: authAttempt?.authorizeUrl ?? "about:blank" }}
          userAgent={CHROME_UA}
          originWhitelist={["*"]}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          onMessage={onMessage}
          onLoadEnd={(event) => {
            const url = event.nativeEvent.url;
            try {
              const host = new URL(url).hostname;
              if (host === "myanimelist.net" || host.endsWith(".myanimelist.net")) {
                webRef.current?.injectJavaScript(
                  "window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cookies', value: document.cookie })); true;",
                );
              }
            } catch {
              // Ignore non-URL load metadata from the native WebView.
            }
          }}
          onShouldStartLoadWithRequest={(request) => {
            if (isOAuthCallback(request.url)) {
              void handleToken(request.url);
              return false;
            }
            return true;
          }}
          onNavigationStateChange={(nav) => {
            if (isOAuthCallback(nav.url)) {
              void handleToken(nav.url);
            }
          }}
          onError={(event) => failSignin(event.nativeEvent.description)}
        />
      ) : null}

      {busy && webVisible ? (
        <View
          pointerEvents="none"
          style={[
            styles.processing,
            {
              top: 12,
              backgroundColor: theme.brush.loading,
            },
          ]}
        >
          <ActivityIndicator size="small" color={theme.accentColor} />
          <AppText
            size={theme.fontSize.small}
            color={theme.brush.text}
            style={{ marginLeft: 8 }}
          >
            Connecting your MAL account…
          </AppText>
        </View>
      ) : null}

      <Fab
        icon="close"
        onPress={handleBack}
        style={{ position: "absolute", right: 16, top: 16 + insets.top }}
        size={45}
        color={theme.accentDark}
      />
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#15171A" },
  backgroundImage: { opacity: 0.9 },
  backgroundOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.58)",
  },
  processing: {
    position: "absolute",
    left: 16,
    right: 68,
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 4,
  },
  content: { flex: 1 },
  contentContainer: { flexGrow: 1, justifyContent: "center" },
  card: {
    width: 300,
    alignSelf: "center",
    borderLeftWidth: 2,
    paddingLeft: 2,
    overflow: "hidden",
    borderRadius: 12,
    backgroundColor: "rgba(12, 14, 17, 0.82)",
  },
  logoBox: {
    elevation: 5,
    height: 100,
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.22)",
  },
  cardBody: {
    padding: 16,
    alignItems: "center",
    backgroundColor: "rgba(12, 14, 17, 0.72)",
  },
  logoutBtn: {
    width: 70,
    height: 30,
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  bottomRow: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  bottomSide: { minHeight: 30, justifyContent: "center", paddingHorizontal: 4 },
});
