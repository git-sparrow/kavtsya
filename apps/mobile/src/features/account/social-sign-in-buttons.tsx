import { type ReactNode, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
} from "react-native";

import { useButtonMinHeight } from "@/components/button";
import { FormErrorStrip } from "@/components/form-error";
import { ACCESSIBILITY_FONT_SCALE } from "@/components/screen-context";
import { SvgXml } from "@/components/svg";
import { Text } from "@/components/text";
import type { FormError } from "@/features/form/form-state";
import { fontFamily, type ThemeName, useTheme } from "@/theme";

import {
  appleLogoBlack,
  appleLogoWhite,
  googleG,
} from "./provider-logos.generated";
import type { Provider } from "./social-sign-in-native";

type ProviderLook = {
  fill: string;
  bezel: string;
  title: string;
  /** The pressed state layer, drawn at `PRESSED_OPACITY`. */
  layer: string;
  /**
   * Under the content keeps the G and title untinted [G-BRAND]. Apple's logo
   * file carries an opaque background, so its layer goes over everything, or
   * the file would show as a box on the pressed fill.
   */
  layerOverContent: boolean;
  logo: string;
};

export const PRESSED_OPACITY = 0.12;

/**
 * Apple and Google fix these colours, so they are hex, not tokens (spec §2.2).
 * Apple: black or white only [HIG-SIWA]. Google: its light and dark themes
 * [G-BRAND].
 */
export const providerLook: Record<Provider, Record<ThemeName, ProviderLook>> = {
  apple: {
    light: {
      fill: "#FFFFFF",
      bezel: "#747775",
      title: "#000000",
      layer: "#303030",
      layerOverContent: true,
      logo: appleLogoBlack,
    },
    dark: {
      fill: "#000000",
      bezel: "#8E918F",
      title: "#FFFFFF",
      layer: "#FFFFFF",
      layerOverContent: true,
      logo: appleLogoWhite,
    },
  },
  google: {
    light: {
      fill: "#FFFFFF",
      bezel: "#747775",
      title: "#1F1F1F",
      layer: "#303030",
      layerOverContent: false,
      logo: googleG,
    },
    dark: {
      fill: "#131314",
      bezel: "#8E918F",
      title: "#E3E3E3",
      layer: "#FFFFFF",
      layerOverContent: false,
      logo: googleG,
    },
  },
};

const providerName: Record<Provider, string> = {
  apple: "Apple",
  google: "Google",
};

/**
 * Apple's left-aligned Large logo file: 39 × 44, its glyph 24 tall with its
 * box centred at (19.53, 19.6). Drawn at twice the G's size, the glyph matches
 * the G (maintainer, 2026-12-21).
 */
const APPLE_FILE = { width: 39, height: 44, glyphX: 19.53, glyphY: 19.6 };
const APPLE_FILE_PER_LOGO = 2;
/** [HIG-SIWA]: a custom title is 43 % of the one-line button's 48 pt. */
const TITLE_SIZE = 0.43 * 48;
const LOGO = 24;
// Android clips text to its line box, and Manrope at 20.6 needs about 28 for
// its descenders; 4 less padding keeps the button at 48 (maintainer,
// 2026-12-21). iOS draws past the box, so it keeps the spec's 24.
const LINE = Platform.OS === "android" ? 28 : 24;
const PADDING_VERTICAL = Platform.OS === "android" ? 10 : 12;

function layerColor(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${PRESSED_OPACITY})`;
}

/** The visible title, which is also the accessibility label (spec §2.5). */
export function socialTitle(provider: Provider) {
  return `Продовжити з\u00A0${providerName[provider]}`;
}

/**
 * One anatomy for both providers (spec §2): a 1 pt bezel inside the edge, the
 * logo slot leading, an empty mirror slot trailing so the title sits on the
 * button's axis. `busy` swaps the content for a spinner and keeps its size;
 * `inert` (another sign-in runs) keeps full contrast and drops the pressed
 * layer. Neither disables the press: the form decides what a press does (§4).
 */
export function SocialSignInButton({
  provider,
  busy,
  inert,
  onPress,
}: {
  provider: Provider;
  busy: boolean;
  inert: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const { fontScale } = useWindowDimensions();
  const minHeight = useButtonMinHeight();
  const [focused, setFocused] = useState(false);
  const look = providerLook[provider][t.themeName];
  const stacked = fontScale >= ACCESSIBILITY_FONT_SCALE;
  const line = Math.ceil(LINE * fontScale);
  const logoSize = Math.ceil(LOGO * fontScale);
  const title = socialTitle(provider);

  // Both glyphs centre in the same slot. Apple's file overflows it; the
  // button clips the file's opaque background at its rounded edge.
  const slotWidth = logoSize;
  const appleScale = (APPLE_FILE_PER_LOGO * logoSize) / APPLE_FILE.height;
  const logo: ReactNode = (
    <View
      style={{
        width: slotWidth,
        height: line,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {provider === "apple" ? (
        <SvgXml
          xml={look.logo}
          width={APPLE_FILE.width * appleScale}
          height={APPLE_FILE.height * appleScale}
          style={{
            position: "absolute",
            left: slotWidth / 2 - APPLE_FILE.glyphX * appleScale,
            top: line / 2 - APPLE_FILE.glyphY * appleScale,
          }}
        />
      ) : (
        <SvgXml xml={look.logo} width={logoSize} height={logoSize} />
      )}
    </View>
  );

  return (
    <View
      style={{
        borderWidth: 2,
        borderColor: focused ? t.c.focus : "transparent",
        padding: 2,
        borderRadius: t.radius.lg,
        margin: -t.space[1],
      }}
    >
      <Pressable
        testID={`sign-in.${provider}`}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ busy }}
        onPress={onPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          minHeight,
          borderRadius: t.radius.md,
          backgroundColor: look.fill,
          overflow: "hidden",
          paddingVertical: PADDING_VERTICAL,
          paddingHorizontal: t.space[4],
          justifyContent: "center",
        }}
      >
        {({ pressed }) => {
          const layer = (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: t.radius.md,
                backgroundColor:
                  pressed && !busy && !inert
                    ? layerColor(look.layer)
                    : "transparent",
              }}
            />
          );
          return (
            <>
              {look.layerOverContent ? null : layer}
              <View
                style={{
                  flexDirection: stacked ? "column" : "row",
                  // The logo sits on the title's first line (spec §2.2).
                  alignItems: "flex-start",
                  gap: stacked ? t.space[2] : t.space[3],
                  opacity: busy ? 0 : 1,
                }}
              >
                {logo}
                <Text
                  style={{
                    flex: stacked ? undefined : 1,
                    color: look.title,
                    fontFamily: fontFamily.body.medium,
                    // Text scales both by fontScale itself.
                    fontSize: Math.max(
                      TITLE_SIZE / fontScale,
                      t.font.size.base,
                    ),
                    lineHeight: line / fontScale,
                    textAlign: stacked ? "left" : "center",
                  }}
                >
                  {title}
                </Text>
                {stacked ? null : <View style={{ width: slotWidth }} />}
              </View>
              {busy ? (
                <View
                  style={{
                    position: "absolute",
                    inset: 0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <ActivityIndicator
                    color={look.title}
                    size={stacked ? "large" : "small"}
                  />
                </View>
              ) : null}
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: t.radius.md,
                  borderWidth: 1,
                  borderColor: look.bezel,
                }}
              />
              {look.layerOverContent ? layer : null}
            </>
          );
        }}
      </Pressable>
    </View>
  );
}

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

/** «або» between the two ways in; the rules are decoration (spec §3). */
export function OrSeparator() {
  const t = useTheme();
  const rule = (
    <View
      {...hidden}
      style={{ flex: 1, height: 1, backgroundColor: t.c.border }}
    />
  );
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: t.space[4],
        marginVertical: t.space[6],
      }}
    >
      {rule}
      <Text
        style={{
          fontSize: t.font.size.sm,
          lineHeight: t.font.size.sm * t.font.lineHeight.snug,
          fontFamily: fontFamily.body.regular,
          color: t.c["text-secondary"],
        }}
      >
        або
      </Text>
      {rule}
    </View>
  );
}

/**
 * The pair, its failure strip 16 pt above it, and «або» below (spec §5, §6).
 * Renders nothing when no provider shows.
 */
export function SocialSignInGroup({
  providers,
  busy,
  error,
  onStart,
}: {
  providers: Record<Provider, boolean> | null | undefined;
  busy?: string;
  error?: FormError;
  onStart: (provider: Provider) => void;
}) {
  const t = useTheme();
  const shown = (["apple", "google"] as const).filter((p) => providers?.[p]);
  if (!shown.length) return null;
  return (
    <View>
      <FormErrorStrip error={error} testID="sign-in.error" />
      <View style={{ gap: t.space[2] }}>
        {shown.map((provider) => (
          <SocialSignInButton
            key={provider}
            provider={provider}
            busy={busy === provider}
            inert={!!busy && busy !== provider}
            onPress={() => onStart(provider)}
          />
        ))}
      </View>
      <OrSeparator />
    </View>
  );
}
