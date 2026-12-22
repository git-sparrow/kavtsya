import { Children, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Badge } from "@/components/badge";
import { Icon, type IconName } from "@/components/icon";
import { RadioDot } from "@/components/radio-card";
import { useLargeText } from "@/components/screen-context";
import { Text } from "@/components/text";
import { Toggle } from "@/components/toggle";
import { fontFamily, toShadowStyle, useTheme } from "@/theme";

/**
 * A grouped list card. It clips its rows so a row's press highlight never spills
 * past the rounded corners.
 */
export function ListGroup({ children }: { children: ReactNode }) {
  const t = useTheme();
  const rows = Children.toArray(children);
  return (
    <View
      style={[
        {
          alignSelf: "stretch",
          backgroundColor: t.c.surface,
          borderWidth: 1,
          borderColor: t.c.border,
          borderRadius: t.radius.md,
          overflow: "hidden",
        },
        toShadowStyle(t.shadow.card),
      ]}
    >
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 ? (
            <View style={{ height: 1, backgroundColor: t.c.border }} />
          ) : null}
          {row}
        </View>
      ))}
    </View>
  );
}

/**
 * `danger` marks a row that destroys something («Видалити акаунт»). The row
 * still only *opens* the confirm dialog, so the colour is a warning, not the
 * action.
 */
export type RowTone = "default" | "danger";

function rowStyle(t: ReturnType<typeof useTheme>) {
  return ({ pressed }: { pressed: boolean }) => ({
    minHeight: 52,
    justifyContent: "center" as const,
    paddingHorizontal: t.space[4],
    paddingVertical: t.space[2],
    backgroundColor: pressed ? t.c["primary-surface"] : "transparent",
  });
}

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

function RowText({
  title,
  caption,
  tone = "default",
}: {
  title: string;
  caption?: string;
  tone?: RowTone;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Text
        style={{
          fontSize: 15,
          fontFamily: fontFamily.body.semibold,
          color: tone === "danger" ? t.c.danger : t.c.foreground,
        }}
      >
        {title}
      </Text>
      {caption ? (
        <Text
          style={{
            fontSize: 12.5,
            fontFamily: fontFamily.body.regular,
            color: t.c["card-text-muted"],
          }}
        >
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A navigation / action row inside a `ListGroup`. `chevron={false}` drops the
 * disclosure arrow for an action row that stays on-screen (e.g. «Зареєструвати
 * ще одну»). When `badge` is set the accessible name folds it in (the pill is
 * decorative), so a screen-reader hears «Аналітика, PRO».
 */
export function ListRow({
  icon,
  title,
  caption,
  badge,
  chevron = true,
  tone = "default",
  disabled = false,
  onPress,
  testID,
}: {
  icon: IconName;
  title: string;
  caption?: string;
  badge?: string;
  chevron?: boolean;
  tone?: RowTone;
  /** Freeze the row while its action is in flight. */
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  const label = [title, caption, badge].filter(Boolean).join(", ");
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [rowStyle(t)(state), disabled && { opacity: 0.5 }]}
    >
      <RowLayout
        leading={
          <Icon
            name={icon}
            size={24}
            color={tone === "danger" ? t.c.danger : t.c["text-secondary"]}
          />
        }
        trailing={
          <>
            {badge ? <Badge label={badge} /> : null}
            {chevron ? (
              <Icon name="chevron-right" size={20} color={t.c["text-muted"]} />
            ) : null}
          </>
        }
      >
        <RowText title={title} caption={caption} tone={tone} />
      </RowLayout>
    </Pressable>
  );
}

/**
 * A single-choice group of `RadioRow`s inside a `ListGroup`: the container is
 * announced as ONE radio group, labelled by the section kicker above it, so a
 * screen-reader user hears «ВИГЛЯД, 1 з 3» rather than three unrelated controls.
 */
export function RadioRowGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <ListGroup>{children}</ListGroup>
    </View>
  );
}

/**
 * A settings choice row. The whole row is the `radio` — one accessible node
 * carrying the label, caption, and checked state, so the dot itself stays
 * decorative and the entire row is the target. Tapping an already-selected row
 * is a no-op by design: a radio group is left through another option, never
 * emptied.
 */
export function RadioRow({
  icon,
  title,
  caption,
  selected,
  onSelect,
  testID,
}: {
  icon: IconName;
  title: string;
  caption?: string;
  selected: boolean;
  onSelect: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, selected }}
      accessibilityLabel={caption ? `${title}. ${caption}` : title}
      onPress={onSelect}
      style={rowStyle(t)}
    >
      {({ pressed }) => (
        <RowLayout
          leading={<Icon name={icon} size={24} color={t.c["text-secondary"]} />}
          trailing={<RadioDot selected={selected} pressed={pressed} />}
        >
          <RowText title={title} caption={caption} />
        </RowLayout>
      )}
    </Pressable>
  );
}

/**
 * A settings toggle row. The **whole row is the `switch`** — one accessible node
 * carrying the label, caption, and on/off state, announced увімкнено / вимкнено —
 * so the entire row toggles and a screen-reader hears a single control rather
 * than a switch nested in a button (the knob itself is decorative).
 */
export function ToggleRow({
  title,
  caption,
  value,
  onValueChange,
  disabled = false,
  testID,
}: {
  title: string;
  caption?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={caption ? `${title}. ${caption}` : title}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={rowStyle(t)}
    >
      <RowLayout trailing={<Toggle value={value} />}>
        <RowText title={title} caption={caption} />
      </RowLayout>
    </Pressable>
  );
}
