import { useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/button";
import { FormErrorStrip } from "@/components/form-error";
import { TextField } from "@/components/text-field";
import { connectionDetail } from "@/features/form/form-state";
import { useForm } from "@/features/form/use-form";
import {
  cafeNameError,
  cafeNameLimit,
  cafeNameTooLong,
} from "@/features/form/rules";
import { Surface } from "@/components/surface";
import { Muted, Text } from "@/components/text";
import { registerCafe, InvalidRequestError } from "@/lib/api";
import { fontFamily, useTheme } from "@/theme";

/**
 * «Стати Кавоваром» — the register-café subscreen body (#137, redesign turn 5d):
 * a subtitle promise, one labelled field, a what-you-unlock card, and the CTA,
 * with the «безкоштовно» footer (ADR 0011 — Pro is separate, opt-in). Registering
 * a Café is what unlocks CafeOwner Mode (ADR 0003); on success it asks the caller
 * to refetch /api/me, which is what flips the app into the new Mode.
 *
 * City is deliberately not collected in v1 — the mockup shows a Місто field, but
 * the `cafes` table and `POST /api/cafes` carry only a name; wiring city is a
 * later data slice, not this restyle.
 */
export function RegisterCafeForm({
  onRegistered,
}: {
  onRegistered: () => Promise<void>;
}) {
  const t = useTheme();
  const [name, setName] = useState("");
  const form = useForm({
    values: { name },
    labels: { name: "Назва кав'ярні" },
    rules: { name: cafeNameError },
  });
  const [busy, setBusy] = useState(false);
  function submit() {
    if (busy) return;
    return form.submit(async () => {
      setBusy(true);
      try {
        await registerCafe(name.trim());
        await onRegistered();
        return { ok: true };
      } catch (error) {
        if (error instanceof InvalidRequestError)
          return { field: "name", error: cafeNameTooLong };
        return {
          form: {
            title: "Не вдалося зареєструвати кав'ярню",
            detail: connectionDetail,
          },
        };
      } finally {
        setBusy(false);
      }
    });
  }
  return (
    <View style={{ flex: 1, alignSelf: "stretch", gap: t.space[4] }}>
      <Muted style={{ textAlign: "left" }}>
        Зареєструй свою кав&apos;ярню — і зернятка запрацюють за кілька хвилин.
      </Muted>
      <View style={{ gap: t.space[6] }}>
        <TextField
          testID="register-cafe.name"
          {...form.field("name", setName)}
          hint={`Як на вивісці, до ${cafeNameLimit} символів`}
          maxLength={cafeNameLimit}
          busy={busy}
          returnKeyType="done"
        />
        <Surface emphasis="promise">
          <Text
            style={{
              fontSize: t.font.size.base,
              lineHeight: t.font.size.base * t.font.lineHeight.snug,
              fontFamily: fontFamily.body.regular,
              color: t.c.foreground,
            }}
          >
            Після реєстрації з&apos;явиться{" "}
            <Text style={{ fontFamily: fontFamily.body.bold }}>
              Режим Кавовара
            </Text>
            : програма зернят, постер для каси, ростер бариста.
          </Text>
        </Surface>
      </View>
      <View style={{ flex: 1 }} />
      <View>
        <FormErrorStrip testID="register-cafe.error" error={form.formError} />
        <Button
          title="Зареєструвати кав'ярню"
          testID="register-cafe.submit"
          onPress={submit}

          busy={busy}
        />
      </View>{" "}
      <Muted>Безкоштовно. Pro-функції — окремо, коли захочеш</Muted>
    </View>
  );
}
