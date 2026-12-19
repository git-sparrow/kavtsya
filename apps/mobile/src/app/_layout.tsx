import { LiveAnnouncer } from "@/components/live-announcer";
import { useFonts } from "expo-font";
import { Stack, type ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { RenderErrorFallback } from "@/components/render-error-fallback";
import { useSessionForgettingEndedAccounts } from "@/features/account/session";
import { SignedInAccountProvider } from "@/features/account/signed-in-account";
import { initForegroundNotifications } from "@/features/push/foreground-notifications";
import { initCrashReporting } from "@/lib/crash-reporting";
import { ThemePreferenceProvider, fontAssets, useTheme } from "@/theme";

// As early as the root module allows. Its imports evaluate before this line,
// so a throw while they load is the one kind it cannot report.
initCrashReporting();
initForegroundNotifications();

// Hold the splash until both the cached session and the brand fonts resolve, so
// the app never flashes a wrong-font or signed-out frame on launch.
SplashScreen.preventAutoHideAsync();

/**
 * The theme wraps everything, including the splash gate: the provider renders
 * nothing until the remembered ВИГЛЯД choice is read off the device (#162), and
 * the splash is only hidden from inside it — so the first painted frame is
 * already in the Customer's theme, never a light flash before a dark one.
 */
export default function RootLayout() {
  return (
    <ThemePreferenceProvider>
      <RootShell />
    </ThemePreferenceProvider>
  );
}

/**
 * The last backstop, for a throw in the root shell itself. Expo Router mounts it
 * in place of `RootLayout`, outside the providers above, so it supplies its own
 * theme and safe area to render the same fallback as every other route.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <ThemePreferenceProvider>
      <SafeAreaProvider>
        <ThemedStatusBar />
        <RenderErrorFallback {...props} />
      </SafeAreaProvider>
    </ThemePreferenceProvider>
  );
}

/**
 * Derived from the app's theme, not `style="auto"`: that would read the OS
 * scheme and leave dark glyphs on a dark screen whenever the ВИГЛЯД choice
 * disagrees with the phone (#162).
 */
function ThemedStatusBar() {
  const t = useTheme();
  return <StatusBar style={t.themeName === "dark" ? "light" : "dark"} />;
}

function RootShell() {
  const session = useSessionForgettingEndedAccounts();
  // A font failure shouldn't wedge launch — fall through to system fonts.
  const [fontsLoaded, fontError] = useFonts(fontAssets);

  // A refetch with no cached session goes pending again. Keep the sign-in
  // screen mounted so it can offer recovery if that request stalls.
  const [launched, setLaunched] = useState(false);
  const ready =
    launched || (session.kind !== "pending" && (fontsLoaded || !!fontError));
  if (ready && !launched) setLaunched(true);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null; // splash stays up until the app is ready to paint
  const signedIn = session.kind === "signedIn";
  const readyForHome = signedIn && !session.needsName;

  return (
    <SafeAreaProvider>
      <ThemedStatusBar />
      <LiveAnnouncer />
      <SignedInAccountProvider userId={signedIn ? session.userId : null}>
        {/* Stack.Protected gates routes on the session: when a group's guard is
          false the router redirects to the first available screen, so signing
          in/out reactively swaps the auth screen for the app and back. */}
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={readyForHome}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={!readyForHome}>
            <Stack.Screen name="sign-in" />
          </Stack.Protected>
        </Stack>
      </SignedInAccountProvider>
    </SafeAreaProvider>
  );
}
