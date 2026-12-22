import { useWindowDimensions, View } from "react-native";

import { useLargeText } from "@/components/screen-context";
import { Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/** Advance width of «Кавця» in Cormorant Garamond Bold (Core Text, 2026-12-22). */
const WIDTH_EM = 2.53;
const LETTERS = 5;

/**
 * The brand name over the ornamented row. It must stay whole and keep the
 * reader's text size, so at the accessibility sizes it drops the ornaments; a
 * size still wider than the screen's column takes the side padding, then
 * tightens its letters.
 */
export function Wordmark() {
  const t = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const large = useLargeText();
  const fontSize = t.font.size.display;
  const available = width - 2 * t.space[2];
  const overflow = WIDTH_EM * fontSize * fontScale - available;
  const name = (
    <Text
      style={{
        fontSize,
        fontFamily: fontFamily.display.bold,
        color: t.c.foreground,
        // iOS only: it takes the value unscaled, and Android's 2.0 maximum
        // never overflows.
        letterSpacing: large && overflow > 0 ? -overflow / LETTERS : undefined,
      }}
    >
      Кавця
    </Text>
  );
  if (large)
    return (
      <View style={{ width: available, alignItems: "center" }}>{name}</View>
    );
  const ornament = (
    <Text style={{ fontSize: t.font.size.xl, color: t.c.accent }}>✦</Text>
  );
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: t.space[3] }}
    >
      {ornament}
      {name}
      {ornament}
    </View>
  );
}
