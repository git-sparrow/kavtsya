import type { CafeBalance } from "@kavtsya/shared";
import { isRedemptionReady } from "@kavtsya/shared";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { BeanRow } from "@/components/bean-row";
import { Berehynia } from "@/components/berehynia";
import { Button } from "@/components/button";
import { useLargeText } from "@/components/screen-context";
import { RewardBadge, StatusStrip } from "@/components/status-strip";
import { Surface } from "@/components/surface";
import { Heading, Text } from "@/components/text";
import { BEAN_FORMS, pluralizeUk } from "@/lib/plural";
import { fontFamily, useTheme } from "@/theme";

import { CafeCardHeader } from "./cafe-card-header";
import { RedemptionSheet } from "./redemption-sheet";
import { rewardLabel } from "./reward";
import { useHomeBalances } from "./use-balances";

/**
 * The Cafés where the Customer holds Зернятка (#20): balance against the Café's
 * threshold plus its Reward, each its own card with the progress shown as beans.
 * Each Café is an independent program (ADR 0001), so there is deliberately no
 * combined total. Empty (1e/1o) is the Берегиня first-Зернятко invitation; a
 * first load that fails is a danger strip with retry (pattern 1d). A failed
 * refresh keeps the balances already on screen and goes to Home's error line.
 *
 * `reloadSignal` carries the id of a freshly-arrived Ворожка reveal: a reveal
 * means the CafeOwner just scanned, so a Зернятко landed and this list is stale.
 * The on-focus refetch in `useBalances` can't catch it — the reveal is a Modal,
 * not a route, so home never blurs — hence we refresh here when the signal
 * changes, keeping the reward-ready card (1f) in step behind the reveal so it is
 * already correct once the Customer dismisses it.
 */
export function CafeBalances({
  reloadSignal,
}: {
  reloadSignal?: string | null;
}) {
  const t = useTheme();
  const large = useLargeText();
  const { balances, error, reload } = useHomeBalances();
  // The Café whose Redemption sheet is open, if any (1g).
  const [redeeming, setRedeeming] = useState<CafeBalance | null>(null);

  useEffect(() => {
    if (reloadSignal) void reload();
  }, [reloadSignal, reload]);

  if (error && !balances) {
    return (
      <View style={{ alignSelf: "stretch", gap: t.space[3] }}>
        <StatusStrip
          intent="danger"
          title="Не вдалося завантажити зернятка"
          detail={error}
        />
        <Button
          title="Спробувати знову"
          variant="secondary"
          onPress={() => void reload()}
        />
      </View>
    );
  }

  // First load still in flight — the QR above is the screen's main content, so
  // no spinner; the list simply appears.
  if (!balances) return null;

  if (balances.length === 0) {
    return (
      <View
        style={{
          alignItems: "center",
          gap: t.space[3],
          paddingVertical: t.space[4],
        }}
      >
        <Berehynia size={40} />
        <Heading size={20}>Перше зернятко чекає</Heading>
        <Text
          style={{
            maxWidth: large ? undefined : 240,
            textAlign: "center",
            fontSize: 13.5,
            lineHeight: 20,
            fontFamily: fontFamily.body.regular,
            color: t.c["text-secondary"],
          }}
        >
          Купи каву й покажи свій QR — кав&apos;ярня з&apos;явиться тут разом із
          першим зернятком
        </Text>
      </View>
    );
  }

  return (
    <View style={{ alignSelf: "stretch", gap: t.space[3] }}>
      {balances.map((b) =>
        b.archived ? (
          <ClosedCafeRow key={b.cafeId} cafe={b} />
        ) : isRedemptionReady(b) ? (
          <RewardReadyCard
            key={b.cafeId}
            cafe={b}
            onRedeem={() => setRedeeming(b)}
          />
        ) : (
          <CafeRow key={b.cafeId} cafe={b} />
        ),
      )}
      <RedemptionSheet
        cafe={redeeming}
        onClose={() => {
          setRedeeming(null);
          void reload();
        }}
      />
    </View>
  );
}

/**
 * The plain Café card's frame (1a) — the chrome the collecting row and the
 * closed row share, so a padding tweak can't drift between them. The elevated
 * reward-ready card deliberately doesn't use it: `Surface emphasis="reward"` is
 * a different object, gold border and glow included.
 */
function cafeCardStyle(t: ReturnType<typeof useTheme>) {
  return {
    backgroundColor: t.c.surface,
    borderWidth: 1,
    borderColor: t.c.border,
    borderRadius: t.radius.md,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 6,
  };
}

/** A Café still collecting toward its Reward (1a row). */
function CafeRow({ cafe }: { cafe: CafeBalance }) {
  const t = useTheme();
  const remaining = cafe.threshold - cafe.balance;
  return (
    <View style={cafeCardStyle(t)}>
      <CafeCardHeader cafe={cafe} />
      <Text
        style={{
          fontSize: 13,
          fontFamily: fontFamily.body.regular,
          color: t.c["card-text-muted"],
        }}
      >
        {cafe.balance} {pluralizeUk(cafe.balance, BEAN_FORMS)} · ще {remaining}{" "}
        до Винагороди
      </Text>
      <BeanRow balance={cafe.balance} threshold={cafe.threshold} />
    </View>
  );
}

/**
 * A Café that has closed (#81, ADR 0014): its CafeOwner deleted their account,
 * so it was archived rather than deleted — the ledger stands and these Зернятка
 * are still the Customer's history. The card keeps the count visible and says
 * plainly why it can't move, because a balance that quietly disappeared would
 * read as Kavtsya losing it. No progress row, no CTA: nothing here is
 * actionable, and offering a bean row would imply it could still fill.
 */
function ClosedCafeRow({ cafe }: { cafe: CafeBalance }) {
  const t = useTheme();
  const large = useLargeText();
  return (
    <View
      accessible
      accessibilityLabel={`${cafe.cafeName}. Кав'ярня закрилася. ${cafe.balance} ${pluralizeUk(cafe.balance, BEAN_FORMS)} залишаються в історії`}
      style={cafeCardStyle(t)}
    >
      <View
        style={{
          flexDirection: large ? "column" : "row",
          justifyContent: "space-between",
          alignItems: large ? "flex-start" : "baseline",
          gap: 8,
        }}
      >
        <Text
          style={{
            flexShrink: 1,
            fontSize: 16,
            fontFamily: fontFamily.body.semibold,
            color: t.c.foreground,
          }}
        >
          {cafe.cafeName}
        </Text>
        <Text
          style={{
            fontSize: 12,
            fontFamily: fontFamily.body.semibold,
            color: t.c.foreground,
          }}
        >
          ЗАКРИТО
        </Text>
      </View>
      <Text
        style={{
          fontSize: 13,
          fontFamily: fontFamily.body.regular,
          color: t.c.foreground,
        }}
      >
        Кав&apos;ярня закрилася. Твої {cafe.balance}{" "}
        {pluralizeUk(cafe.balance, BEAN_FORMS)} залишаються в історії, але
        витратити їх уже не вийде.
      </Text>
    </View>
  );
}

/** The elevated reward-ready card (1f/1p): gold border + glow, badge, CTA. */
function RewardReadyCard({
  cafe,
  onRedeem,
}: {
  cafe: CafeBalance;
  onRedeem: () => void;
}) {
  const t = useTheme();
  const large = useLargeText();
  return (
    <Surface emphasis="reward" style={{ paddingVertical: 16, gap: 10 }}>
      <View
        style={{
          flexDirection: large ? "column" : "row",
          justifyContent: "space-between",
          alignItems: large ? "flex-start" : "center",
          gap: 8,
        }}
      >
        <Text
          style={{
            flexShrink: 1,
            fontSize: 16,
            fontFamily: fontFamily.body.semibold,
            color: t.c.foreground,
          }}
        >
          {cafe.cafeName}
        </Text>
        <RewardBadge />
      </View>
      <Text
        style={{
          fontSize: 13,
          fontFamily: fontFamily.body.regular,
          color: t.c["card-text-secondary"],
        }}
      >
        {rewardLabel(cafe.reward)} · {cafe.threshold}{" "}
        {pluralizeUk(cafe.threshold, BEAN_FORMS)} зібрано
      </Text>
      <BeanRow balance={cafe.balance} threshold={cafe.threshold} />
      <Button
        title="Як отримати"
        testID={`customer-home.cafes.${cafe.cafeId}.redeem`}
        onPress={onRedeem}
      />
    </Surface>
  );
}
