import type { PosterScanResult } from "@kavtsya/shared";
import { normalizeMemberCode } from "@kavtsya/shared";
import {
  CameraView as CameraViewBase,
  type CameraViewProps,
  useCameraPermissions,
} from "expo-camera";
import { router } from "expo-router";
import type { ComponentType } from "react";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

import { BackHeader } from "@/components/back-header";
import { Button } from "@/components/button";
import { Screen } from "@/components/screen";
import { ACCESSIBILITY_FONT_SCALE } from "@/components/screen-context";
import { StatusStrip } from "@/components/status-strip";
import { Surface } from "@/components/surface";
import { Muted, Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { WaitingState } from "@/components/waiting-state";
import { useMode } from "@/features/mode/mode-context";
import { FormErrorStrip } from "@/components/form-error";
import { formMessage, type SubmitOutcome } from "@/features/form/form-state";
import { useForm } from "@/features/form/use-form";
import { codeError } from "@/features/form/rules";
import { scanPoster, UnknownPosterError } from "@/lib/api";
import { fontFamily, useTheme } from "@/theme";

export { ScreenErrorBoundary as ErrorBoundary } from "@/components/render-error-fallback";

// Same React 19 strict-JSX workaround as scan-workstation.tsx.
const CameraView = CameraViewBase as unknown as ComponentType<CameraViewProps>;

type SubmissionSource = "typed" | "camera" | "switch";

/** Corner brackets over the viewfinder — the «наведи камеру» framing (5e). */
function ViewfinderBrackets() {
  const t = useTheme();
  const arm = 34;
  const thickness = 3;
  const inset = 22;
  const base = {
    position: "absolute" as const,
    width: arm,
    height: arm,
    borderColor: t.c.primary,
  };
  return (
    <>
      <View
        style={{
          ...base,
          top: inset,
          left: inset,
          borderTopWidth: thickness,
          borderLeftWidth: thickness,
          borderTopLeftRadius: 8,
        }}
      />
      <View
        style={{
          ...base,
          top: inset,
          right: inset,
          borderTopWidth: thickness,
          borderRightWidth: thickness,
          borderTopRightRadius: 8,
        }}
      />
      <View
        style={{
          ...base,
          bottom: inset,
          left: inset,
          borderBottomWidth: thickness,
          borderLeftWidth: thickness,
          borderBottomLeftRadius: 8,
        }}
      />
      <View
        style={{
          ...base,
          bottom: inset,
          right: inset,
          borderBottomWidth: thickness,
          borderRightWidth: thickness,
          borderBottomRightRadius: 8,
        }}
      />
    </>
  );
}

/**
 * The barista scans a Café's wall poster (#98/#99, ADR 0013; redesign turn
 * 5e/5f): with their OWN account, one scan does one of three things. A rostered
 * barista starts a Shift and lands in the near-kiosk Scanner Mode. A stranger
 * raises a request the owner approves — the shared waiting-state (5f). A barista
 * already on shift elsewhere is asked to switch, then re-scans to confirm.
 * Camera-first with the trust rule shown BEFORE the scan (ADR 0013: access is
 * the owner's confirmation, not the code). Renders in the theme chosen in
 * Settings → ВИГЛЯД.
 */
export default function ScanPosterScreen() {
  const t = useTheme();
  const { fontScale } = useWindowDimensions();
  const { reloadShift } = useMode();
  const [permission, requestPermission] = useCameraPermissions();
  const [sending, setSending] = useState<SubmissionSource | null>(null);

  const [manual, setManual] = useState(false);
  const [typedCode, setTypedCode] = useState("");
  const form = useForm({
    values: { code: typedCode },
    labels: { code: "Код з постера" },
    rules: { code: (value) => codeError(value, "poster") },
  });
  // A terminal state: a landed request (5f waiting) or "this is your café" (info).
  const [terminal, setTerminal] = useState<{
    kind: "pending" | "owner_cafe";
    cafeName: string;
    message: string;
  } | null>(null);
  // A pending switch: the code scanned + the Café we'd leave, awaiting confirm.
  const [switchTo, setSwitchTo] = useState<{
    posterCode: string;
    cafeName: string;
    currentCafeName: string;
  } | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const cameraSession = useRef<object | null>({});
  const inFlight = useRef<{
    source: SubmissionSource;
    done: Promise<SubmitOutcome<"code">>;
  } | null>(null);

  async function handleResult(
    result: PosterScanResult,
    posterCode: string,
    isCurrent: () => boolean,
  ) {
    if (result.status === "shift_started") {
      // The Shift may have started even after the camera session was discarded.
      await reloadShift();
      if (mounted.current && isCurrent()) router.replace("/");
      return;
    }
    if (!isCurrent()) return;
    if (result.status === "switch_required") {
      setSwitchTo({
        posterCode,
        cafeName: result.cafeName,
        currentCafeName: result.currentCafeName,
      });
      return;
    }
    if (result.status === "owner_cafe") {
      // The owner scanned their own poster — nothing to start; point them back
      // to CafeOwner Mode's own scan.
      setTerminal({
        kind: "owner_cafe",
        cafeName: result.cafeName,
        message:
          "Гостей скануй зі свого екрана — «Сканувати QR гостя». Постер — для бариста.",
      });
      return;
    }
    // pending — the shared waiting-state (5f).
    setTerminal({
      kind: "pending",
      cafeName: result.cafeName,
      message: `Кав'ярня «${result.cafeName}» · чекаємо на підтвердження Кавовара. Сповістимо, щойно він підтвердить.`,
    });
  }

  function submit(
    posterCode: string,
    source: SubmissionSource,
    isCurrent = () => true,
  ) {
    const previous = inFlight.current;
    setSending(source);
    const done = send().finally(() => {
      if (inFlight.current?.done !== done) return;
      inFlight.current = null;
      setSending(null);
    });
    inFlight.current = { source, done };
    return done;

    async function send(): Promise<SubmitOutcome<"code">> {
      try {
        // A discarded scan may still mutate the server, so serialize submissions.
        if (previous) await previous.done;
        // Whoever left while the code was queued no longer asks to join.
        if (!mounted.current) return { ok: true };
        const result = await scanPoster(posterCode, source === "switch");
        await handleResult(result, posterCode, isCurrent);
        return { ok: true };
      } catch (error) {
        if (source === "typed" && error instanceof UnknownPosterError)
          return { field: "code", error: error.message };
        return {
          form: formMessage(
            error instanceof Error ? error.message : "Не вдалося обробити скан",
          ),
        };
      }
    }
  }
  function submitTypedCode() {
    if (!inFlight.current || inFlight.current.source === "camera")
      return form.submit(() => submit(normalizeMemberCode(typedCode), "typed"));
  }
  async function scan(code: string, source: "camera" | "switch") {
    const session = cameraSession.current;
    if (inFlight.current || (source === "camera" && !session)) return;
    const isCurrent = () =>
      source === "switch" || session === cameraSession.current;
    form.start();
    const outcome = await submit(code, source, isCurrent);
    if (isCurrent()) form.apply(outcome);
  }
  function changeEntryMode(manual: boolean) {
    cameraSession.current = manual ? null : {};
    form.apply({ ok: true });
    setManual(manual);
  }

  // Terminal: the request landed (5f waiting-state) — the owner takes it from
  // here; nothing more to do on this device.
  if (terminal?.kind === "pending") {
    return (
      <Screen
        header={<View accessibilityElementsHidden style={{ height: 0 }} />}
      >
        <WaitingState
          testID="request.sent"
          title="Запит надіслано"
          body={terminal.message}
          primaryAction={{
            label: "Добре",
            testID: "request.sent-done",
            onPress: () => router.back(),
          }}
        />
      </Screen>
    );
  }

  // Terminal: the owner scanned their own poster — informational, not a wait.
  if (terminal?.kind === "owner_cafe") {
    return (
      <Screen
        header={
          <BackHeader title="Приєднатися до кав'ярні" testID="request.back" />
        }
        fixedHeader
      >
        <StatusStrip
          testID="request.owner-cafe"
          intent="info"
          title="Це твоя кав'ярня"
          detail={terminal.message}
        />
        <View style={{ flex: 1 }} />
        <Button title="Готово" onPress={() => router.back()} />
      </Screen>
    );
  }

  // A shift already runs at another Café: confirm the switch before stealing the
  // barista off their current post (#99).
  if (switchTo) {
    return (
      <Screen
        fixedHeader
        header={<BackHeader title="Уже на зміні" testID="request.back" />}
      >
        <Surface emphasis="promise">
          <Text
            style={{
              fontSize: t.font.size.base,
              lineHeight: t.font.size.base * t.font.lineHeight.snug,
              fontFamily: fontFamily.body.regular,
              color: t.c.foreground,
            }}
          >
            Ти зараз на зміні в «{switchTo.currentCafeName}». Завершити її та
            почати зміну в «{switchTo.cafeName}»?
          </Text>
        </Surface>
        <View style={{ flex: 1 }} />
        <View>
          <FormErrorStrip testID="request.error" error={form.formError} />
          <Button
            title={`Перейти в «${switchTo.cafeName}»`}
            testID="request.switch-confirm"
            busy={sending === "switch"}
            onPress={() => void scan(switchTo.posterCode, "switch")}
          />
        </View>
        <Button
          title="Скасувати"
          variant="quiet"
          disabled={sending === "switch"}
          onPress={() => {
            form.apply({ ok: true });
            setSwitchTo(null);
          }}
        />
      </Screen>
    );
  }

  if (!permission) {
    return (
      <Screen
        header={
          <BackHeader title="Приєднатися до кав'ярні" testID="request.back" />
        }
        fixedHeader
      >
        <View style={{ flex: 1, justifyContent: "center" }}>
          <ActivityIndicator size="large" color={t.c.foreground} />
        </View>
      </Screen>
    );
  }

  // Large text would hide the camera, so it moves out from under the caption.
  const captionBelow = fontScale >= ACCESSIBILITY_FONT_SCALE;
  const cameraPrompt = permission.granted ? (
    <Text style={captionStyle(t, !captionBelow)}>
      Наведи камеру на код постера
    </Text>
  ) : (
    // `primary`, because a `secondary` button's dark label would vanish on the
    // viewfinder ground.
    <View style={{ alignSelf: "stretch", gap: t.space[3] }}>
      <Text style={captionStyle(t, !captionBelow)}>
        Дозволь доступ до камери, щоб сканувати
      </Text>
      <Button
        title="Дозволити камеру"
        onPress={() => void requestPermission()}
      />
    </View>
  );

  return (
    <Screen
      header={
        <BackHeader title="Приєднатися до кав'ярні" testID="request.back" />
      }
      fixedHeader
    >
      {!manual && (
        <>
          <Muted style={{ textAlign: "left" }}>
            Бариста? Скануй постер Кавці біля каси своєї кав&apos;ярні.
          </Muted>

          <View
            style={[
              styles.viewfinder,
              {
                backgroundColor:
                  t.themeName === "dark"
                    ? t.color.secondary[950]
                    : t.color.secondary[900],
              },
            ]}
          >
            {permission.granted && !sending ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => void scan(data, "camera")}
              />
            ) : null}
            <ViewfinderBrackets />
            {sending ? (
              <ActivityIndicator
                color={t.c.primary}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            {captionBelow ? null : (
              <View
                style={[
                  styles.viewfinderCaption,
                  { backgroundColor: t.color.secondary[900] },
                ]}
              >
                {cameraPrompt}
              </View>
            )}
          </View>
          {captionBelow ? cameraPrompt : null}
        </>
      )}

      {/* The trust rule, shown before the scan (ADR 0013). */}
      <Surface emphasis="promise">
        <Muted
          style={{
            fontSize: t.font.size.base,
            lineHeight: t.font.size.base * t.font.lineHeight.snug,
            color: t.c.foreground,
          }}
        >
          Доступ підтверджує Кавовар — твій запит з&apos;явиться в нього в
          Ростері.
        </Muted>
      </Surface>

      {/* Manual entry — hidden until asked (camera-first). */}
      {manual ? (
        <View style={{ gap: t.space[6] }}>
          <TextField
            testID="request.code"
            {...form.field("code", setTypedCode)}
            hint="Наприклад K7Q4-M2ZX"
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            busy={sending === "typed"}
            returnKeyType="go"
            submitBehavior="submit"
            onSubmitEditing={submitTypedCode}
          />
          <View>
            <FormErrorStrip testID="request.error" error={form.formError} />
            <Button
              title="Продовжити за кодом"
              testID="request.code-submit"
              busy={sending === "typed"}
              onPress={submitTypedCode}
            />
          </View>
          <Button
            title="Повернутися до камери"
            variant="quiet"
            testID="request.camera"
            disabled={sending === "typed"}
            onPress={() => changeEntryMode(false)}
          />
        </View>
      ) : null}

      {!manual && (
        <>
          <View style={{ flex: 1 }} />
          <View>
            <FormErrorStrip testID="request.error" error={form.formError} />
            <Button
              title="Ввести код вручну"
              variant="secondary"
              testID="request.manual"
              onPress={() => changeEntryMode(true)}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

function captionStyle(t: ReturnType<typeof useTheme>, onCamera: boolean) {
  return {
    fontSize: t.font.size.sm,
    fontFamily: fontFamily.body.semibold,
    color: onCamera ? t.color.neutral[100] : t.c.foreground,
    textAlign: "center" as const,
  };
}

const styles = StyleSheet.create({
  viewfinder: {
    alignSelf: "stretch",
    minHeight: 300,
    borderRadius: 20,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  viewfinderCaption: {
    // Clear of the corner brackets, which end 56 in from each edge.
    marginHorizontal: 60,
    marginVertical: 24,
    alignItems: "center",
    borderRadius: 8,
    padding: 8,
  },
});
