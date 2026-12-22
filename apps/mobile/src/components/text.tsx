import { isValidElement, type ReactNode } from "react";
import {
  StyleSheet,
  Text as NativeText,
  type TextProps,
  useWindowDimensions,
} from "react-native";

import { hyphenate } from "@/lib/hyphenate";
import { fontFamily, useTheme } from "@/theme";

import { ACCESSIBILITY_FONT_SCALE } from "./screen-context";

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

/** A nested `Text` without a size of its own sits in body copy. */
const INHERITED_FONT_SIZE = 16;

function plainText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(plainText).join("");
  return isValidElement<{ children?: ReactNode }>(node)
    ? plainText(node.props.children)
    : "";
}

/** Nested `Text` elements hyphenate themselves. */
function hyphenateStrings(node: ReactNode, maxLetters: number): ReactNode {
  if (typeof node === "string") return hyphenate(node, maxLetters);
  if (Array.isArray(node))
    return node.map((child) => hyphenateStrings(child, maxLetters));
  return node;
}

/**
 * At the accessibility text sizes, a word that may not fit its line breaks on a
 * hyphen. A word qualifies when it has more letters than the window is ems
 * wide: a letter averages about 0.6 em, and the narrowest text column is about
 * two thirds of the window. Assistive tech gets the text without the hyphens.
 */
function largeTextProps(
  { children, style }: TextProps,
  fontScale: number,
  windowWidth: number,
): TextProps {
  const fontSize = StyleSheet.flatten(style)?.fontSize ?? INHERITED_FONT_SIZE;
  return {
    children: hyphenateStrings(children, windowWidth / (fontSize * fontScale)),
    accessibilityLabel: plainText(children) || undefined,
    // With the default, Android 15 still breaks mid-syllable with no hyphen.
    android_hyphenationFrequency: "normal",
  };
}

export function Text(props: AppTextProps) {
  const { fontScale, width } = useWindowDimensions();
  // Strip both at runtime too: React Native resolves `id ?? nativeID`.
  const { id: _id, nativeID: _nativeID, ...rest } = props as TextProps;
  const large =
    fontScale >= ACCESSIBILITY_FONT_SCALE
      ? largeTextProps(rest, fontScale, width)
      : undefined;
  return (
    <NativeText
      {...rest}
      {...large}
      accessibilityLabel={rest.accessibilityLabel ?? large?.accessibilityLabel}
      nativeID={`font-scale-${fontScale}`}
    />
  );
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
