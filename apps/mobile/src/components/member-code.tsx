import { formatMemberCode } from "@kavtsya/shared";
import { type TextStyle, View } from "react-native";

import { Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/**
 * The member code as dictated aloud (ADR 0006): one segment per hyphen group,
 * each kept whole. At large text sizes the code wraps between groups
 * («KAVA-» / «2026»), which reads as dictation does. A plain `Text` has no
 * break opportunity after the hyphen (before a digit), so it splits mid-group
 * («KAVA-20» / «26»). `adjustsFontSizeToFit` shrinks only a group too wide for
 * the line; it never truncates.
 */
export function MemberCode({
  code,
  fontSize,
  testID,
  accessibilityLabel,
  style,
}: {
  code: string;
  fontSize: number;
  testID?: string;
  accessibilityLabel?: string;
  style?: TextStyle;
}) {
  const t = useTheme();
  const groups = formatMemberCode(code).split(/(?<=-)/);
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? formatMemberCode(code)}
      testID={testID}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        maxWidth: "100%",
      }}
    >
      {groups.map((group) => (
        <Text
          key={group}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          style={[
            {
              fontSize,
              fontVariant: ["tabular-nums"],
              letterSpacing: 3,
              fontFamily: fontFamily.body.semibold,
              color: t.c.foreground,
            },
            style,
          ]}
        >
          {group}
        </Text>
      ))}
    </View>
  );
}
