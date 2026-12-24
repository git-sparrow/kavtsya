import type { ReactNode } from "react";
import { View } from "react-native";

import { useLargeText } from "@/components/screen-context";
import { useTheme } from "@/theme";

/**
 * A row's content: `leading`, the text, `trailing`. At the accessibility text
 * sizes the two decorations share a line above the text.
 */
export function RowLayout({
  leading,
  trailing,
  children,
}: {
  leading?: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const t = useTheme();
  const large = useLargeText();
  const row = {
    flexDirection: "row",
    alignItems: "center",
    gap: t.space[3],
  } as const;
  if (!large)
    return (
      <View style={row}>
        {leading}
        <View style={{ flex: 1 }}>{children}</View>
        {trailing}
      </View>
    );
  return (
    <View style={{ gap: t.space[2] }}>
      <View style={row}>
        {leading}
        <View style={{ flex: 1 }} />
        {trailing}
      </View>
      {children}
    </View>
  );
}
