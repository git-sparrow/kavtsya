import { formatMemberCode } from "@kavtsya/shared";

import { MemberCode } from "@/components/member-code";
import { Surface } from "@/components/surface";
import { Text } from "@/components/text";
import { fontFamily, useTheme } from "@/theme";

/**
 * The member code as the hero (1d/1n): what the Customer dictates when the QR
 * cannot be shown. Dictating it earns the Зернятко just the same (ADR 0006).
 */
export function MemberCodeCard({ code }: { code: string }) {
  const t = useTheme();
  return (
    <Surface emphasis="promise" style={{ alignItems: "center", gap: 8 }}>
      <MemberCode
        code={code}
        fontSize={t.font.size["2xl"]}
        accessibilityLabel={`Твій код учасника: ${formatMemberCode(code)}`}
      />
      <Text
        style={{
          fontSize: 13.5,
          lineHeight: 20,
          fontFamily: fontFamily.body.regular,
          color: t.c["card-text-secondary"],
          textAlign: "center",
        }}
      >
        Продиктуй кавовару — зернятко зарахується так само
      </Text>
    </Surface>
  );
}
