import { type CampaignResult, CONTACT_EMAIL } from "@kavtsya/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";

import { FormErrorStrip } from "@/components/form-error";
import { useForm } from "@/features/form/use-form";
import { formMessage } from "@/features/form/form-state";
import { campaignError, messageLimit } from "@/features/form/rules";
import { Button } from "@/components/button";
import { OfferCard, PriceStrip } from "@/components/offer-card";
import { RoleHeader } from "@/components/role-header";
import { Screen } from "@/components/screen";
import { StatusStrip } from "@/components/status-strip";
import { Muted } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useMe } from "@/features/account/me-context";
import { InvalidRequestError, sendCampaign } from "@/lib/api";
import { CUSTOMER_FORMS, pluralizeUk } from "@/lib/plural";
import { useTheme } from "@/theme";

export { ScreenErrorBoundary as ErrorBoundary } from "@/components/render-error-fallback";

/** Where a Free owner reaches Kavtsya about Pro — Telegram-first (grilling 2026-07-10). */
const KAVTSYA_TELEGRAM_URL = "https://t.me/kavtsya";

/** «1 гість отримає …» / «37 гостей отримають …»: the verb agrees with the count. */
function recipientsLine(n: number): string {
  const noun = pluralizeUk(n, CUSTOMER_FORMS);
  const verb = noun === CUSTOMER_FORMS.one ? "отримає" : "отримають";
  return `${n} ${noun} ${verb} повідомлення`;
}

/** The three promises Pro Розсилка buys — the last cross-sells Аналітика (6a's twin). */
const CAMPAIGN_CHECKS = [
  "Отримують лише ті, хто був у тебе нещодавно та ввімкнув новини",
  "Кампанія в один дотик — без POS, без IT",
  "Разом з Аналітикою: пікові години, нові та постійні гості",
];

/**
 * The campaigns screen (#24, ADR 0011; redesign turn 5a): on Pro — write a short
 * message, one tap, and it reaches the Café's recently-active Customers who opted
 * into café news. On Free — the same section as a pitch: the shared `OfferCard`
 * (serif promise + benefit checklist, twinned with the 6a Аналітика pitch), the
 * price strip (ADR 0011 — «від ₴390/міс», 14 днів безкоштовно), and the
 * Telegram-first contact CTA the Platform answers to flip the flag by hand.
 * Renders in the theme the account chose in Settings → ВИГЛЯД, like the rest of
 * the owner surface (5a light / 5g dark).
 */
export default function OwnerCampaigns() {
  const t = useTheme();
  const { cafeId } = useLocalSearchParams<{ cafeId: string }>();
  const { me } = useMe();
  const cafe = me?.cafes.find((entry) => entry.id === cafeId);

  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<CampaignResult | null>(null);
  const form = useForm({
    values: { message },
    labels: { message: "Повідомлення" },
    rules: { message: campaignError },
  });

  const header = (
    <RoleHeader
      kicker="Розсилка · PRO"
      title={cafe?.name ?? ""}
      action={{
        icon: "chevron-left",
        label: "Назад",
        testID: "campaigns.back",
        onPress: () => router.back(),
      }}
    />
  );

  function send() {
    if (sending) return;
    return form.submit(async () => {
      setSending(true);
      try {
        setSent(await sendCampaign(cafeId, message.trim()));
        setMessage("");
        return { ok: true };
      } catch (e) {
        const refused =
          e instanceof InvalidRequestError && campaignError(message);
        if (refused) return { field: "message", error: refused };
        return {
          form: formMessage(
            e instanceof Error ? e.message : "Не вдалося надіслати розсилку",
          ),
        };
      } finally {
        setSending(false);
      }
    });
  }
  // Free (5a): the pitch — headline, benefits, price, and the contact CTA.
  if (cafe?.plan !== "pro") {
    return (
      <Screen header={header}>
        <OfferCard
          testID="campaigns.offer"
          promise="Розкажи постійним про нове — одним повідомленням"
          checks={CAMPAIGN_CHECKS}
        >
          <Muted
            style={{
              textAlign: "left",
              fontSize: t.font.size.base,
              lineHeight: t.font.size.base * t.font.lineHeight.snug,
              color: t.c["text-secondary"],
            }}
          >
            Заповнюй тихі години: одне повідомлення — і твої постійні гості
            знають про новий напій чи акцію.
          </Muted>
        </OfferCard>
        <PriceStrip />
        <View style={{ flex: 1 }} />
        <Button
          title="Написати нам у Telegram"
          testID="campaigns.telegram"
          onPress={() => void Linking.openURL(KAVTSYA_TELEGRAM_URL)}
        />
        <Muted>або {CONTACT_EMAIL}</Muted>
      </Screen>
    );
  }

  // Pro, just sent (confirmation IS the screen's focus).
  if (sent) {
    return (
      <Screen header={header}>
        <StatusStrip
          testID="campaigns.sent"
          intent="success"
          solid
          title="Надіслано"
          detail={
            sent.recipients > 0
              ? recipientsLine(sent.recipients)
              : "Поки нема кому: розсилку отримують гості, які були в тебе за останні 90 днів і ввімкнули новини"
          }
        />
        <Muted style={{ textAlign: "left" }}>
          Наступна розсилка — завтра (одна на день).
        </Muted>
        <View style={{ flex: 1 }} />
        <Button title="Готово" onPress={() => router.back()} />
      </Screen>
    );
  }

  // Pro, composing.
  return (
    <Screen header={header}>
      <Muted style={{ textAlign: "left" }}>
        Коротке повідомлення твоїм гостям — тим, хто був у тебе за останні 90
        днів і хоче новин. Одна розсилка на день.
      </Muted>
      <View style={{ gap: t.space[6] }}>
        <TextField
          testID="campaigns.message"
          {...form.field("message", setMessage)}
          hint="Наприклад, про новий напій"
          multiline
          maxLength={messageLimit}
          busy={sending}
          trailing={`${message.length} / ${messageLimit}`}
        />
        <View>
          <FormErrorStrip testID="campaigns.error" error={form.formError} />
          <Button
            title="Надіслати розсилку"
            testID="campaigns.send"
            busy={sending}
            onPress={send}
          />
        </View>
      </View>
    </Screen>
  );
}
