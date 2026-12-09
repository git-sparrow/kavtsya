import { ActivityIndicator, View } from "react-native";

import { Button } from "@/components/button";
import { NoticeBanner } from "@/components/notice-banner";
import { Screen } from "@/components/screen";
import { StatusStrip } from "@/components/status-strip";
import { useMe } from "@/features/account/me-context";
import { signOut } from "@/features/account/sign-out";
import { MemberCodeCard } from "@/features/loyalty/member-code-card";
import { useCachedMemberCode } from "@/features/loyalty/use-member-code";
import { CustomerMode } from "@/features/mode/customer-mode";
import { useMode } from "@/features/mode/mode-context";
import { OwnerMode } from "@/features/mode/owner-mode";
import { ScannerMode } from "@/features/mode/scanner-mode";
import { HomeReadsProvider, useHomeLoad } from "@/features/mode/use-home-load";
import { usePushTokenUpkeep } from "@/features/push/use-push-token-upkeep";
import { useTheme } from "@/theme";

export { LandingErrorBoundary as ErrorBoundary } from "@/components/render-error-fallback";

/**
 * `/api/me` has never answered, so no Mode can be derived. The member code
 * needs only the device session, so a code Customer Mode already cached stays
 * on screen: dictating it still earns a Зернятко with no signal (ADR 0006). The read is
 * cache-only because the account's role is unknown here.
 */
function ProfileUnavailable({
  error,
  busy,
  onRetry,
}: {
  error: string;
  busy: boolean;
  onRetry: () => void;
}) {
  const t = useTheme();
  const memberCode = useCachedMemberCode();
  return (
    <Screen>
      <View style={{ alignSelf: "stretch", gap: t.space[3] }}>
        {memberCode ? <MemberCodeCard code={memberCode} /> : null}
        <StatusStrip
          intent="danger"
          title="Не вдалося завантажити дані"
          detail={error}
        />
        <Button
          title="Спробувати знову"
          variant="secondary"
          busy={busy}
          onPress={onRetry}
        />
        <Button
          title="Вийти"
          variant="secondary"
          onPress={() => void signOut()}
        />
      </View>
    </Screen>
  );
}

/**
 * The Mode dispatcher (#96, ADR 0015). The app opens here and renders exactly
 * one of the three surfaces, chosen fresh from live account facts — active
 * Shift → Scanner; else CafeOwner → CafeOwner; else Customer. Nothing is
 * persisted: the landing re-derives on every focus (a returning excursion, a
 * finished sub-screen, a foreground), so the visible Mode never lags server
 * truth.
 */
export default function Home() {
  return (
    <HomeReadsProvider>
      <ModeDispatcher />
    </HomeReadsProvider>
  );
}

function ModeDispatcher() {
  const t = useTheme();
  const { me } = useMe();
  const { mode, endedNotice, dismissEndedNotice } = useMode();
  const load = useHomeLoad();

  usePushTokenUpkeep(me?.pushConsent);

  if (load.view === "unavailable") {
    return (
      <ProfileUnavailable
        error={load.error}
        busy={load.busy}
        onRetry={load.retry}
      />
    );
  }

  if (load.view === "loading") {
    return (
      <Screen>
        <ActivityIndicator size="large" color={t.c.foreground} />
      </Screen>
    );
  }

  const surface =
    mode === "scanner" ? (
      <ScannerMode />
    ) : mode === "owner" ? (
      <OwnerMode />
    ) : (
      <CustomerMode />
    );

  return (
    <>
      {surface}
      {/* A shift just ended (#99): the app has already re-derived to the
          barista's default Mode; this only tells them why the kiosk is gone
          (owner ended it, removed them, or the cap lapsed). It belongs to the
          Mode they dropped back to — never over the kiosk (a fresh shift means
          nothing to announce). */}
      {endedNotice && mode !== "scanner" && (
        <NoticeBanner
          intent="info"
          title={`Зміну в «${endedNotice}» завершено.`}
          onDismiss={dismissEndedNotice}
        />
      )}
      {load.failure && (
        <NoticeBanner
          key={load.failure.id}
          testID="home.load-failed"
          intent="danger"
          title={load.failure.title}
          detail={load.failure.detail}
          onDismiss={load.dismiss}
          action={
            <Button
              title="Спробувати знову"
              variant="secondary"
              testID="home.load-failed.retry"
              busy={load.busy}
              onPress={load.retry}
            />
          }
        />
      )}
    </>
  );
}
