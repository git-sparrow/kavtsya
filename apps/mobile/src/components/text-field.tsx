import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import {
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
} from "react-native";
import { fieldErrorLabel } from "@/features/form/form-state";
import type { FieldGroup } from "@/features/form/use-form";
import { fontFamily, useTheme } from "@/theme";
import { useButtonMinHeight } from "./button";
import { Icon } from "./icon";
import { ACCESSIBILITY_FONT_SCALE, useScreen } from "./screen-context";
import { Text } from "./text";

type TextFieldProps = Omit<
  TextInputProps,
  "placeholder" | "placeholderTextColor" | "accessibilityLabel" | "style"
> & {
  testID: string;
  label: string;
  hint?: string;
  error?: string;
  busy?: boolean;
  busyText?: string;
  trailing?: string;
  ref?: Ref<TextInput>;
  groupRef?: Ref<FieldGroup>;
};
const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

function withTrailing(spoken: string, trailing?: string) {
  if (!trailing) return spoken;
  return `${spoken}${/[.!?…]$/.test(spoken) ? "" : "."} ${trailing}`;
}

export function TextField({
  label,
  hint,
  error,
  busy = false,
  busyText,
  trailing,
  groupRef,
  onFocus,
  onBlur,
  testID,
  ...input
}: TextFieldProps) {
  const t = useTheme();
  const { fontScale } = useWindowDimensions();
  const minHeight = useButtonMinHeight();
  const stacked = fontScale >= ACCESSIBILITY_FONT_SCALE;
  const [focused, setFocused] = useState(false);
  const group = useRef<View>(null);
  const screen = useScreen();
  const message = busy && busyText ? busyText : (error ?? hint);
  const invalid = !!error && !(busy && busyText);
  const lineHeight = t.font.size.sm * t.font.lineHeight.snug;
  const small = { fontSize: t.font.size.sm, lineHeight };
  const support = {
    ...small,
    fontFamily: fontFamily.body.regular,
    color: t.c["text-secondary"],
  };
  useImperativeHandle(
    groupRef,
    () => ({
      revealAfterFailedSubmit: () => screen.revealAfterFailedSubmit(group),
    }),
    [screen],
  );
  useEffect(() => {
    if (focused) screen.reveal(group);
  }, [focused, screen, message, trailing]);
  useEffect(() => () => screen.forget(group), [screen]);
  return (
    <View
      ref={group}
      collapsable={false}
      style={{ gap: t.space[2], alignSelf: "stretch" }}
    >
      <Text
        {...hidden}
        style={{
          ...small,
          color: t.c.foreground,
          fontFamily: fontFamily.body.semibold,
        }}
      >
        {label}
      </Text>
      <View
        style={{
          borderWidth: 2,
          borderColor: focused ? t.c.focus : "transparent",
          padding: 2,
          borderRadius: t.radius.lg,
          margin: -t.space[1],
        }}
      >
        <TextInput
          {...input}
          testID={testID}
          onChangeText={busy ? undefined : input.onChangeText}
          accessibilityState={{
            busy,
            disabled: busy,
            ...input.accessibilityState,
          }}
          accessibilityLabel={withTrailing(
            invalid
              ? fieldErrorLabel(label, error)
              : message
                ? `${label}. ${message}`
                : label,
            trailing,
          )}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            screen.forget(group);
            onBlur?.(e);
          }}
          style={{
            minHeight: input.multiline ? Math.max(96, minHeight) : minHeight,
            textAlignVertical: input.multiline ? "top" : "center",
            borderWidth: invalid ? 2 : 1,
            borderColor: invalid ? t.c.danger : t.c["border-strong"],
            borderRadius: t.radius.md,
            padding: t.space[3] - (invalid ? 1 : 0),
            fontSize: t.font.size.base,
            fontFamily: fontFamily.body.regular,
            backgroundColor: t.c.surface,
            color: t.c.foreground,
          }}
        />
      </View>
      <View
        {...hidden}
        style={{
          minHeight: lineHeight * fontScale,
          flexDirection: stacked ? "column" : "row",
          gap: t.space[2],
        }}
      >
        {invalid && (
          <View
            style={{
              marginTop: stacked ? 0 : ((lineHeight - 16) * fontScale) / 2,
            }}
          >
            <Icon
              name="alert"
              color={t.c.danger}
              size={16 * fontScale}
              strokeWidth={1.8}
            />
          </View>
        )}
        {message && (
          <Text
            testID={invalid ? `${testID}.error` : undefined}
            style={{
              ...support,
              flex: stacked ? undefined : 1,
              ...(invalid && {
                color: t.c.danger,
                fontFamily: fontFamily.body.medium,
              }),
            }}
          >
            {message}
          </Text>
        )}
        {trailing && (
          <Text style={{ ...support, textAlign: "right" }}>{trailing}</Text>
        )}
      </View>
    </View>
  );
}
