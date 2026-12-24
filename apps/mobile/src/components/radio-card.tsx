import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { RowLayout } from "@/components/row-layout";
import { Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/**
 * A single-choice group (shared-component catalog §6): wraps `RadioCard`s so
 * assistive tech announces them as one radio group. Used for the 3b Reward
 * picker and the 7b roster role pick.
 */
export function RadioGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ alignSelf: "stretch", gap: t.space[2] }}
    >
      {children}
    </View>
  );
}

/**
 * The 22px radio dot: a ring that fills with a `link` centre when selected.
 * Shared with the settings radio rows (#162) so one selection cue serves every
 * single-choice control. Decorative — the enclosing row carries the `radio` role
 * and its checked state.
 */
export function RadioDot({
  selected,
  pressed = false,
}: {
  selected: boolean;
  /** The row behind is showing its `primary-surface` press highlight. */
  pressed?: boolean;
}) {
  const t = useTheme();
  // Standing dark rule: the selection cue is `link` in light, `primary` in dark
  // — `link` is the light theme's deep espresso and would sink into a dark card.
  const on = t.themeName === "dark" ? t.c.primary : t.c.link;
  // `border-strong` is under 3:1 on light `primary-surface`.
  const off = pressed ? t.c["text-muted"] : t.c["border-strong"];
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: t.radius.full,
        borderWidth: 2,
        borderColor: selected ? on : off,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {selected ? (
        <View
          style={{
            width: 10,
            height: 10,
            borderRadius: t.radius.full,
            backgroundColor: on,
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * A selectable option card (shared-component catalog §6, grown from the former
 * reward chip): a 48pt row with a leading radio dot and a label. Selected takes
 * `primary-surface` + a 1.5px `primary` border + the filled dot; unselected is a
 * plain `surface` card. Discount rows pass a `trailing` glyph («₴» / «%») so the
 * unit reads inline without a second control.
 */
export function RadioCard({
  label,
  selected,
  onPress,
  trailing,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  trailing?: string;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        justifyContent: "center",
        minHeight: 48,
        paddingVertical: t.space[3],
        paddingHorizontal: t.space[4],
        borderRadius: t.radius.md,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? t.c.primary : t.c.border,
        backgroundColor: selected ? t.c["primary-surface"] : t.c.surface,
      }}
    >
      <RowLayout
        leading={<RadioDot selected={selected} />}
        trailing={
          trailing ? (
            <Text
              aria-hidden
              style={{
                fontSize: t.font.size.lg,
                fontFamily: fontFamily.body.medium,
                color: t.c["card-text-muted"],
              }}
            >
              {trailing}
            </Text>
          ) : null
        }
      >
        <Text
          style={{
            fontSize: t.font.size.base,
            fontFamily: selected
              ? fontFamily.body.semibold
              : fontFamily.body.regular,
            color: selected ? t.c.foreground : t.c["card-text-secondary"],
          }}
        >
          {label}
        </Text>
      </RowLayout>
    </Pressable>
  );
}
