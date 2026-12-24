import { View } from "react-native";

import { useTheme } from "@/theme";

/**
 * One bar of a peak-hours chart. The edge carries the 3:1 contrast a chart
 * needs on a card (WCAG 1.4.11); the fills alone are too pale for it.
 */
export function ChartBar({
  height,
  peak,
  radius,
}: {
  height: number;
  peak: boolean;
  radius: number;
}) {
  const t = useTheme();
  // Dark `primary-surface` is the card's own colour.
  const quiet = t.themeName === "dark" ? t.c.raised : t.c["primary-surface"];
  return (
    // The column holds the share of the width: `flex` adds a border on top of it.
    <View style={{ flex: 1 }}>
      <View
        style={{
          height,
          backgroundColor: peak ? t.c.primary : quiet,
          borderWidth: 1.5,
          borderBottomWidth: 0,
          borderColor: peak ? t.c["primary-border"] : t.c["border-strong"],
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
        }}
      />
    </View>
  );
}
