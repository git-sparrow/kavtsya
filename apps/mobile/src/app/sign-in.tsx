import { EMAIL_MAX_LENGTH, PERSON_NAME_MAX_LENGTH } from "@kavtsya/shared";
import { FormErrorStrip } from "@/components/form-error";
import { useTheme } from "@/theme";
import { Keyboard, View } from "react-native";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Screen } from "@/components/screen";
import { Body, Heading, Muted } from "@/components/text";
import { TextField } from "@/components/text-field";
import { AppleButton } from "@/features/account/apple-button";
import { HiddenEmailConfirmation } from "@/features/account/hidden-email-confirmation";
import { useSignedInAccountId } from "@/features/account/signed-in-account";
import { appleSignInProgress } from "@/features/account/social-sign-in";
import {
  type Provider,
  useSignInProviders,
} from "@/features/account/social-sign-in-native";
import { useAnnounce } from "@/lib/announce";
import {
  useNameForm,
  useSessionRecovery,
  useSignInForm,
} from "@/features/account/use-sign-in-form";

export { ScreenErrorBoundary as ErrorBoundary } from "@/components/render-error-fallback";

function AnnouncedText({ text }: { text: string }) {
  useAnnounce(text);
  return <Body>{text}</Body>;
}

function NameStep() {
  const form = useNameForm();
  const t = useTheme();
  return (
    <Card>
      <Heading>Як тебе звати?</Heading>
      <View style={{ gap: t.space[6] }}>
        <TextField
          testID="sign-in.name"
          {...form.name}
          autoFocus
          autoCapitalize="words"
          maxLength={PERSON_NAME_MAX_LENGTH}
          busy={!!form.busy}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={form.save}
        />
        <View>
          <FormErrorStrip error={form.formError} testID="sign-in.error" />
          <Button
            testID="sign-in.submit"
            title="Зберегти ім’я"
            onPress={form.save}
            busy={form.busy === "save"}
            disabled={!!form.busy}
          />
        </View>
      </View>
      <Button
        testID="sign-in.sign-out"
        title="Вийти"
        variant="quiet"
        onPress={form.leave}
        busy={form.busy === "signOut"}
        disabled={!!form.busy}
      />
    </Card>
  );
}

function WaitingForSession({ method }: { method: "email" | Provider }) {
  const { canRetry, retry } = useSessionRecovery();
  const message = canRetry
    ? `${method === "email" ? "Код" : "Вхід"} підтверджено. Перевір з’єднання й спробуй ще раз.`
    : "Готово! Відкриваємо Кавцю…";
  useAnnounce(message);
  if (!canRetry) return <Body>{message}</Body>;
  return (
    <Card>
      <Body>{message}</Body>
      <Button
        testID="sign-in.retry"
        title="Спробувати ще раз"
        onPress={retry}
      />
    </Card>
  );
}

function CustomerSignIn() {
  const t = useTheme();
  const form = useSignInForm();
  const providers = useSignInProviders();
  const { state } = form;
  useAnnounce(
    state.step === "code" && state.busy === "verify"
      ? "Перевіряємо код…"
      : undefined,
  );

  function startSocial(provider: Provider) {
    Keyboard.dismiss();
    return form.startSocial(provider);
  }

  switch (state.step) {
    case "verified":
      return <WaitingForSession method={state.method} />;
    case "confirmation":
      return (
        <HiddenEmailConfirmation
          busy={state.busy === true}
          error={form.formError}
          confirm={form.confirmHiddenEmail}
          useEmail={form.changeEmail}
        />
      );
    case "email": {
      const busy = !!state.busy;
      return (
        <Card>
          {providers?.apple && (
            <AppleButton
              busy={state.busy === "apple"}
              disabled={busy}
              onPress={() => startSocial("apple")}
            />
          )}
          {providers?.google && (
            <Button
              testID="sign-in.google"
              title="Продовжити з Google"
              variant="secondary"
              onPress={() => startSocial("google")}
              busy={state.busy === "google"}
              disabled={busy}
            />
          )}
          {state.busy === "apple" && (
            <AnnouncedText text={appleSignInProgress} />
          )}
          {state.busy === "google" && (
            <AnnouncedText text="Входимо через Google…" />
          )}
          {(providers?.apple || providers?.google) && <Muted>або</Muted>}
          <View style={{ gap: t.space[6] }}>
            <TextField
              testID="sign-in.email"
              {...form.email}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              maxLength={EMAIL_MAX_LENGTH}
              returnKeyType="go"
              submitBehavior="submit"
              onSubmitEditing={form.send}
              busy={busy}
            />
            <View>
              <FormErrorStrip error={form.formError} testID="sign-in.error" />
              <Button
                testID="sign-in.submit"
                title="Продовжити з email"
                onPress={form.send}
                busy={state.busy === "send"}
                disabled={busy}
              />
            </View>
          </View>
        </Card>
      );
    }
    case "code": {
      const busy = !!state.busy;
      return (
        <Card>
          <Heading>Введи код із листа</Heading>
          <AnnouncedText text={`Надіслали код на ${state.email}.`} />
          <View style={{ gap: t.space[6] }}>
            <TextField
              testID="sign-in.code"
              {...form.code}
              hint="6 цифр. Код діє 5 хвилин."
              busy={busy}
              busyText={
                state.busy === "verify" ? "Перевіряємо код…" : undefined
              }
              autoFocus
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              keyboardType="number-pad"
              maxLength={6}
            />
            <View>
              <FormErrorStrip error={form.formError} testID="sign-in.error" />
              <Button
                testID="sign-in.resend"
                title={
                  form.seconds
                    ? `Надіслати код ще раз (${form.seconds} с)`
                    : "Надіслати код ще раз"
                }
                variant="secondary"
                onPress={form.send}
                disabled={busy || form.seconds > 0}
                busy={state.busy === "send"}
              />
            </View>
          </View>
          <Button
            testID="sign-in.change-email"
            title="Змінити email"
            variant="quiet"
            onPress={form.changeEmail}
            disabled={busy}
          />
        </Card>
      );
    }
  }
}

export default function SignIn() {
  const userId = useSignedInAccountId();
  return (
    <Screen>{userId ? <NameStep key={userId} /> : <CustomerSignIn />}</Screen>
  );
}
