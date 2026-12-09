import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useKeyboardVisible } from "@/lib/use-keyboard-visible";
import { fontFamily, useTheme } from "@/theme";

import { EdgeFade } from "./edge-fade";

/**
 * The app's outer chrome: brand wordmark over a vertically-centred, scrollable
 * content area on the warm background. Every screen renders inside one so the
 * layout and safe-area handling live in exactly one place.
 *
 * The status-bar inset stays outside the scroll viewport so content cannot
 * obscure its icons. The bottom inset scrolls beneath an `EdgeFade` strip.
 * An open keyboard covers the bottom inset, so the viewport then ends at the
 * keyboard and the native scroll view keeps the focused input in view.
 *
 * `header` replaces the centred brand wordmark with a screen-supplied top row
 * (the redesign drops the logo from the Mode landings — logo lives on sign-in +
 * splash only) and top-aligns the content. `fixedHeader` keeps navigation
 * controls outside the scroll viewport; Mode headers still scroll by default.
 */
export function Screen({
  children,
  header,
  fixedHeader = false,
}: {
  children: ReactNode;
  header?: ReactNode;
  fixedHeader?: boolean;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const hasHeader = header !== undefined;
  const headerIsFixed = hasHeader && fixedHeader;
  const keyboardVisible = useKeyboardVisible();
  const bottomInset = keyboardVisible ? 0 : insets.bottom;
  // Workaround for https://github.com/facebook/react-native/issues/57512: on
  // React Native 0.86 iOS, a live system text-size change re-measures text only
  // until the next React commit restores the old measurements, so every mounted
  // screen clips its text. Remounting on a new font scale measures it afresh, at
  // the cost of the content's local state (a half-typed field, scroll position).
  // Drop it once the Expo SDK ships React Native 0.87+ (fixed upstream in
  // facebook/react-native#57246).
  const { fontScale } = useWindowDimensions();
  return (
    <KeyboardAvoidingView
      key={fontScale}
      behavior="padding"
      style={{
        flex: 1,
        backgroundColor: t.c.background,
        paddingTop: insets.top,
      }}
    >
      {headerIsFixed && (
        <View
          style={{
            paddingTop: t.space[6],
            paddingHorizontal: t.space[6],
          }}
        >
          {header}
        </View>
      )}
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            alignItems: hasHeader ? "stretch" : "center",
            justifyContent: hasHeader ? "flex-start" : "center",
            gap: t.space[4],
            paddingHorizontal: t.space[6],
            paddingTop: headerIsFixed ? t.space[4] : t.space[6],
            paddingBottom: bottomInset + t.space[6],
          }}
          // `automatic` would re-add the safe area on top of the padding above and
          // push every screen down twice.
          contentInsetAdjustmentBehavior="never"
          scrollIndicatorInsets={{ bottom: bottomInset }}
          keyboardShouldPersistTaps="handled"
        >
          {headerIsFixed ? null : hasHeader ? (
            header
          ) : (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: t.space[3],
              }}
            >
              <Text style={{ fontSize: t.font.size.xl, color: t.c.accent }}>
                ✦
              </Text>
              <Text
                style={{
                  fontSize: t.font.size.display,
                  fontFamily: fontFamily.display.bold,
                  color: t.c.foreground,
                }}
              >
                Кавця
              </Text>
              <Text style={{ fontSize: t.font.size.xl, color: t.c.accent }}>
                ✦
              </Text>
            </View>
          )}
          {children}
        </ScrollView>
        <EdgeFade edge="top" inset={0} />
        {!keyboardVisible && <EdgeFade edge="bottom" />}
      </View>
    </KeyboardAvoidingView>
  );
}
