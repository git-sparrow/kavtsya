import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useButtonMinHeight } from "@/components/button";
import { tokens, useTheme } from "@/theme";

export function AppleButton({
  disabled,
  busy,
  onPress,
}: {
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const height = useButtonMinHeight();
  const dark = t.themeName === "dark";
  const activate = () => {
    if (!disabled) onPress();
  };

  return (
    <View>
      <AppleAuthenticationButton
        testID="sign-in.apple"
        accessible
        accessibilityLabel="Продовжити з Apple"
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        onAccessibilityTap={activate}
        pointerEvents={disabled ? "none" : "auto"}
        buttonType={AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          dark
            ? AppleAuthenticationButtonStyle.WHITE
            : AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={t.radius.md}
        style={{ height, width: "100%", opacity: disabled ? 0.6 : 1 }}
        onPress={activate}
      />
      {busy && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              alignItems: "center",
              justifyContent: "center",
              borderRadius: t.radius.md,
              backgroundColor: dark
                ? tokens.color.base.white
                : tokens.color.base.black,
            },
          ]}
        >
          <ActivityIndicator
            color={dark ? tokens.color.base.black : tokens.color.base.white}
          />
        </View>
      )}
    </View>
  );
}
