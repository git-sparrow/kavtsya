import { Text, useWindowDimensions, View } from "react-native";

import { initial } from "@/lib/initial";
import { fontFamily, useTheme } from "@/theme";

/** Largest factor the avatar grows by, however large the system text size. */
const MAX_SCALE = 2;

/**
 * A round monogram avatar (shared-component catalog §15): a `primary-surface`
 * circle with the name's serif initial in `link` (light) / `primary` (dark).
 *
 * Standing dark rule: `primary-surface` collapses onto `surface` in dark, so a
 * dark avatar gains a 1px `primary` ring — without it the circle vanishes.
 *
 * The monogram is a graphic in a fixed circle, so the circle and its glyph grow
 * together with the system text size (capped, so a large size never lets the
 * avatar crowd the name beside it); letting only the glyph scale clipped it.
 *
 * Decorative: the initial repeats the adjacent name, which carries identity for
 * assistive tech, so the avatar is hidden from it.
 */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const t = useTheme();
  const isDark = t.themeName === "dark";
  const { fontScale } = useWindowDimensions();
  const diameter = size * Math.min(Math.max(fontScale, 1), MAX_SCALE);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: diameter,
        height: diameter,
        borderRadius: t.radius.full,
        backgroundColor: t.c["primary-surface"],
        alignItems: "center",
        justifyContent: "center",
        ...(isDark ? { borderWidth: 1, borderColor: t.c.primary } : null),
      }}
    >
      <Text
        allowFontScaling={false}
        style={{
          fontSize: diameter * 0.45,
          fontFamily: fontFamily.display.semibold,
          color: isDark ? t.c.primary : t.c.link,
        }}
      >
        {initial(name)}
      </Text>
    </View>
  );
}
