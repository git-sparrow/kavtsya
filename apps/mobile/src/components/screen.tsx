import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/text";
import { useKeyboardVisible } from "@/lib/use-keyboard-visible";
import { fontFamily, useTheme } from "@/theme";

import {
  ACCESSIBILITY_FONT_SCALE,
  ScreenProvider,
  useScreenScroll,
} from "./screen-context";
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
  const { fontScale } = useWindowDimensions();
  const headerIsFixed =
    hasHeader && fixedHeader && fontScale < ACCESSIBILITY_FONT_SCALE;
  const { screen, scroll, content, resize, recordOffset } = useScreenScroll(
    t.space[4],
  );
  const keyboardVisible = useKeyboardVisible();
  const bottomInset = keyboardVisible ? 0 : insets.bottom;
  return (
    <KeyboardAvoidingView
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
        <ScreenProvider value={screen}>
          <ScrollView
            ref={scroll}
            onLayout={(e) => {
              resize(e.nativeEvent.layout.height);
            }}
            onScroll={(e) => {
              recordOffset(e.nativeEvent.contentOffset.y);
            }}
            scrollEventThrottle={16}
            contentContainerStyle={{ flexGrow: 1 }}
            // `automatic` would re-add the safe area on top of the padding above and
            // push every screen down twice.
            contentInsetAdjustmentBehavior="never"
            scrollIndicatorInsets={{ bottom: bottomInset }}
            keyboardShouldPersistTaps="handled"
          >
            <View
              ref={content}
              collapsable={false}
              style={{
                flexGrow: 1,
                alignItems: hasHeader ? "stretch" : "center",
                justifyContent:
                  hasHeader || keyboardVisible ? "flex-start" : "center",
                gap: t.space[4],
                paddingHorizontal: t.space[6],
                paddingTop: headerIsFixed ? t.space[4] : t.space[6],
                paddingBottom: bottomInset + t.space[6],
              }}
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
            </View>
          </ScrollView>
        </ScreenProvider>
        <EdgeFade edge="top" inset={0} />
        {!keyboardVisible && <EdgeFade edge="bottom" />}
      </View>
    </KeyboardAvoidingView>
  );
}
