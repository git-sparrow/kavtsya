import { useEffect } from "react";
import { useWindowDimensions, Platform, View } from "react-native";

import { announce } from "@/lib/announce";
import { ACCESSIBILITY_FONT_SCALE } from "./screen-context";
import { Icon, type IconName } from "@/components/icon";
import { Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/** The app's inline outcome/status banner — never a toast (catalog §9). */
export type StatusIntent = "success" | "danger" | "info";

/**
 * Each intent's colours and glyph — one table, read by the inline strip and by
 * its floating placement (`NoticeBanner`, §9b) alike.
 */
function intentSpec(
  t: ReturnType<typeof useTheme>,
): Record<
  StatusIntent,
  { bg: string; icon: IconName; accent: string; onAccent: string }
> {
  return {
    success: {
      bg: t.c["success-surface"],
      icon: "check",
      accent: t.c.success,
      onAccent: t.c["success-foreground"],
    },
    danger: {
      bg: t.c["danger-surface"],
      icon: "alert",
      accent: t.c.danger,
      onAccent: t.c["danger-foreground"],
    },
    // Informational: no tinted background, muted glyph.
    info: {
      bg: "transparent",
      icon: "info",
      accent: t.c["text-muted"],
      onAccent: t.c.foreground,
    },
  };
}

/**
 * The strip's background for an intent: a tint when something succeeded or
 * failed, `transparent` for `info` (nothing failed). Exposed so the floating
 * placement paints the same card the strip sits on.
 */
export function statusBackground(
  t: ReturnType<typeof useTheme>,
  intent: StatusIntent,
): string {
  return intentSpec(t)[intent].bg;
}

/**
 * One anatomy, three intents: a `radius-md` strip with an icon + a bold title +
 * an optional detail line. Status is always icon + text, never colour alone, and
 * the strip is a live region so a screen-reader hears the outcome on mount
 * (danger is assertive; success/info polite). Live regions are Android-only, so
 * on iOS a danger strip announces itself instead.
 * - `success` — `success-surface`, check glyph + title in `success`.
 * - `danger` — `danger-surface`, alert glyph + title in `danger`, detail is the
 *   recovery instruction.
 * - `info` — no tint (nothing failed): info glyph in `text-muted`, copy in
 *   `text-secondary`.
 *
 * `solid` is the dedicated-confirmation form (3c program saved): a 1px accent
 * border and a solid accent circle badge with the glyph in the intent's
 * foreground colour, and the title in `text-body` (no coloured sentence). Use it
 * when the outcome IS the screen, not an inline note.
 */
export function StatusStrip({
  intent,
  title,
  detail,
  solid = false,
  silent = false,
  testID,
}: {
  intent: StatusIntent;
  title: string;
  detail?: string;
  solid?: boolean;
  silent?: boolean;
  testID?: string;
}) {
  const t = useTheme();

  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= ACCESSIBILITY_FONT_SCALE;
  const { bg, icon, accent, onAccent } = intentSpec(t)[intent];

  const announcement = detail ? `${title} ${detail}` : title;
  useEffect(() => {
    if (!silent && intent === "danger" && Platform.OS === "ios") {
      announce(announcement);
    }
  }, [intent, announcement, silent]);

  return (
    <View
      testID={testID}
      accessible
      accessibilityLiveRegion={
        silent ? undefined : intent === "danger" ? "assertive" : "polite"
      }
      style={{
        alignSelf: "stretch",
        flexDirection: stacked ? "column" : "row",
        alignItems: solid ? "center" : "flex-start",
        gap: stacked ? t.space[2] : t.space[3],
        backgroundColor: bg,
        borderRadius: t.radius.md,
        borderWidth: solid ? 1 : 0,
        borderColor: accent,
        paddingVertical: t.space[3],
        paddingHorizontal: t.space[4],
      }}
    >
      {solid ? (
        <View
          style={{
            width: 34 * fontScale,
            height: 34 * fontScale,
            borderRadius: t.radius.full,
            backgroundColor: accent,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name={icon}
            size={20 * fontScale}
            color={onAccent}
            strokeWidth={2.6}
          />
        </View>
      ) : (
        <View
          style={{
            marginTop: stacked
              ? 0
              : ((t.font.size.base * t.font.lineHeight.normal - 22) *
                  fontScale) /
                2,
          }}
        >
          <Icon
            name={icon}
            size={22 * fontScale}
            color={accent}
            strokeWidth={intent === "success" ? 2.4 : 1.8}
          />
        </View>
      )}
      <View style={{ flex: stacked ? undefined : 1, gap: 2 }}>
        <Text
          style={{
            fontSize: t.font.size.base,
            lineHeight: t.font.size.base * t.font.lineHeight.normal,
            fontFamily: fontFamily.body.semibold,
            color: solid || intent === "info" ? t.c.foreground : accent,
          }}
        >
          {title}
        </Text>
        {detail ? (
          <Text
            style={{
              fontSize: t.font.size.sm,
              fontFamily: fontFamily.body.regular,
              color: t.c["text-secondary"],
            }}
          >
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The reward-ready chip «★ Винагорода готова» (catalog §9 reward form): a gold
 * `primary` pill with `primary-foreground` text, sat on a reward-emphasis card.
 * Decorative star; the label carries the meaning.
 */
export function RewardBadge({
  label = "Винагорода готова",
}: {
  label?: string;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        backgroundColor: t.c.primary,
        borderRadius: t.radius.full,
        paddingHorizontal: 11,
        paddingVertical: 4,
      }}
    >
      <Text
        aria-hidden
        style={{ color: t.c["primary-foreground"], fontSize: t.font.size.xs }}
      >
        ★
      </Text>
      <Text
        style={{
          color: t.c["primary-foreground"],
          fontSize: t.font.size.xs,
          fontFamily: fontFamily.body.bold,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
