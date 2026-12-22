import type { ReactNode } from "react";
import { View } from "react-native";

import { Icon } from "@/components/icon";
import { useLargeText } from "@/components/screen-context";
import { Surface } from "@/components/surface";
import { Heading, Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/**
 * The Pro-pitch / invite offer card (catalog §12): a reward-emphasis card — 1.5px
 * `primary` border + the gold glow — holding a serif promise, optional proof
 * (a paragraph on 5a, the chart preview on 6a), and a checklist of what the
 * offer buys. Checks are icon + text rows, never bullets or emoji.
 *
 * Shared by the two Pro pitches (5a Розсилка, 6a Аналітика) and the turn-8
 * transfer invite, so the anatomy lives here once instead of drifting per screen.
 *
 * No Берегиня mark inside the card: the catalog's §12 prose lists one, but the
 * approved renders (PNGs 40 / 52 / 68) all open on the serif promise. Following
 * the drawings keeps the twins identical; 8a's inviter avatar is the one leading
 * element any of them shows, and it belongs to that screen's chip.
 */
export function OfferCard({
  promise,
  checks,
  children,
  testID,
}: {
  promise: string;
  checks: string[];
  children?: ReactNode;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Surface testID={testID} emphasis="reward">
      <Heading size={22} accessibilityRole="header">
        {promise}
      </Heading>
      {children}
      <View style={{ gap: t.space[3], marginTop: t.space[1] }}>
        {checks.map((check) => (
          <Benefit key={check}>{check}</Benefit>
        ))}
      </View>
    </Surface>
  );
}

/** One checklist line: a `success` check glyph + the promise it stands for. */
function Benefit({ children }: { children: string }) {
  const t = useTheme();
  const large = useLargeText();
  return (
    <View
      style={{
        flexDirection: large ? "column" : "row",
        gap: large ? t.space[1] : t.space[3],
      }}
    >
      <Icon name="check" size={20} color={t.c.success} strokeWidth={2.4} />
      <Text
        style={{
          flex: large ? undefined : 1,
          fontSize: t.font.size.base,
          lineHeight: t.font.size.base * t.font.lineHeight.snug,
          fontFamily: fontFamily.body.regular,
          color: t.c.foreground,
        }}
      >
        {children}
      </Text>
    </View>
  );
}
