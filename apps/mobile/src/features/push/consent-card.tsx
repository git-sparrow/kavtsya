import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Berehynia } from "@/components/berehynia";
import { Button } from "@/components/button";
import { useLargeText } from "@/components/screen-context";
import { Surface } from "@/components/surface";
import { Text } from "@/components/text";
import {
  accountKey,
  setAccountEntry,
} from "@/features/account/account-storage";
import { useMe } from "@/features/account/me-context";
import { useBalances } from "@/features/loyalty/use-balances";
import { updatePushConsent } from "@/lib/api";
import { fontFamily, useTheme } from "@/theme";

/**
 * The café-news consent prompt (#24): asked at the moment of demonstrated
 * value — after the Customer's FIRST earned Зернятко — never at first app
 * open. Renders nothing until that moment, and never again once answered
 * (either way); the settings toggle is where minds change later.
 */
export function ConsentCard() {
  const t = useTheme();
  const large = useLargeText();
  const { me, reload } = useMe();
  const { balances } = useBalances();
  const userId = me?.id;
  const [decided, setDecided] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void SecureStore.getItemAsync(
      accountKey("push_consent_decided", userId),
    ).then((stored) => {
      if (active) setDecided(stored !== null);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const hasEarned = (balances?.length ?? 0) > 0;
  // Consent set elsewhere (another device) counts as decided too.
  if (!me || !userId || !hasEarned || decided !== false || me.pushConsent) {
    return null;
  }

  async function answer(consent: boolean) {
    setBusy(true);
    try {
      await updatePushConsent(consent);
      await setAccountEntry(
        "push_consent_decided",
        userId!,
        consent ? "yes" : "no",
      );
      setDecided(true);
      // Home's token upkeep sees the new consent and registers (#330).
      await reload();
    } catch {
      // Couldn't save — leave the card up; the next tap retries.
      setBusy(false);
    }
  }

  return (
    <Surface emphasis="promise" style={{ gap: t.space[3] }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {large ? null : <Berehynia size={18} />}
        <Text
          style={{
            fontSize: t.font.size.lg,
            fontFamily: fontFamily.body.semibold,
            color: t.c.foreground,
          }}
        >
          Перше зернятко!
        </Text>
      </View>
      <Text
        style={{
          fontSize: 13.5,
          lineHeight: 20,
          fontFamily: fontFamily.body.regular,
          color: t.c["card-text-secondary"],
        }}
      >
        Хочеш новини і подарунки від твоїх кав&apos;ярень? Лише від тих, де ти
        буваєш — і це завжди можна вимкнути в налаштуваннях.
      </Text>
      <Button
        title="Хочу новини й подарунки"
        busy={busy}
        onPress={() => void answer(true)}
      />
      <Button
        title="Ні, дякую"
        variant="quiet"
        disabled={busy}
        onPress={() => void answer(false)}
      />
    </Surface>
  );
}
