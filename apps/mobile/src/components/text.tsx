import {
  Text as NativeText,
  type TextProps,
  useWindowDimensions,
} from "react-native";

import { fontFamily, useTheme } from "@/theme";

/**
 * React Native's `Text`; render all app text through it. Workaround for
 * https://github.com/facebook/react-native/issues/57512: on React Native 0.86
 * iOS, the next React commit after a live system text-size change restores the
 * text measurements from before it, so text clips. Any prop change on the
 * native text node makes it measure again; `nativeID` has no visual effect,
 * and no app code labels a control by a Text's `nativeID`, so callers may not
 * set `nativeID` or `id`. Remove it on the Expo SDK with React Native 0.87+
 * (fixed upstream in facebook/react-native#57246).
 */
export type AppTextProps = Omit<TextProps, "nativeID" | "id">;

export function Text(props: AppTextProps) {
  const { fontScale } = useWindowDimensions();
  // Strip both at runtime too: React Native resolves `id ?? nativeID`.
  const { id: _id, nativeID: _nativeID, ...rest } = props as TextProps;
  return <NativeText {...rest} nativeID={`font-scale-${fontScale}`} />;
}

/**
 * A display-serif heading — the Cormorant greeting at the top of a Mode. The
 * redesign reuses it at several sizes (screen title 24, waiting/success 26,
 * dialog 23, serif promise 22); `size` overrides the default 2xl (28).
 */
export function Heading({
  size,
  style,
  ...rest
}: AppTextProps & { size?: number }) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: size ?? t.font.size["2xl"],
          fontFamily: fontFamily.display.semibold,
          color: t.c.foreground,
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** A quiet, left-aligned uppercase section heading, e.g. «МОЇ КАВ'ЯРНІ». */
export function SectionLabel({ style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: t.font.size.xs,
          fontFamily: fontFamily.body.bold,
          letterSpacing: 1,
          textTransform: "uppercase",
          color: t.c["text-muted"],
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** Primary body line — a person's name, a Café name. */
export function Title({ style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: t.font.size.lg,
          fontFamily: fontFamily.body.semibold,
          color: t.c.foreground,
          textAlign: "center",
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** A plain line of body copy in the theme's text colour. */
export function Body({ style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: t.font.size.base,
          fontFamily: fontFamily.body.regular,
          color: t.c.foreground,
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** De-emphasised helper text. */
export function Muted({ style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: t.font.size.sm,
          fontFamily: fontFamily.body.regular,
          color: t.c["text-muted"],
          textAlign: "center",
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** An error message; selectable so the user can copy it. */
export function ErrorText({ style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      selectable
      style={[
        {
          fontSize: t.font.size.sm,
          fontFamily: fontFamily.body.medium,
          color: t.c.danger,
          textAlign: "center",
        },
        style,
      ]}
      {...rest}
    />
  );
}

/** The uppercase "Режим Кавовара" mode label. */
export function OwnerBadge({ style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: t.font.size.sm,
          fontFamily: fontFamily.body.bold,
          letterSpacing: 1,
          textTransform: "uppercase",
          color: t.c["text-secondary"],
          textAlign: "center",
        },
        style,
      ]}
      {...rest}
    />
  );
}
