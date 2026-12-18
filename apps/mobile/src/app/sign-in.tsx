import { EMAIL_MAX_LENGTH, PERSON_NAME_MAX_LENGTH } from "@kavtsya/shared";
import { useRef } from "react";
import { Keyboard, type TextInput } from "react-native";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Screen } from "@/components/screen";
import { Body, ErrorText, Heading, Muted } from "@/components/text";
import { TextField } from "@/components/text-field";
import { AppleButton } from "@/features/account/apple-button";
import { HiddenEmailConfirmation } from "@/features/account/hidden-email-confirmation";
import { useSignedInAccountId } from "@/features/account/signed-in-account";
import { appleSignInProgress } from "@/features/account/social-sign-in";
import {
  type Provider,
  useSignInProviders,
} from "@/features/account/social-sign-in-native";
import { useAnnounce } from "@/features/account/use-announce";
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
  useAnnounce(form.error);
  return (
    <Card>
      <Heading>Як тебе звати?</Heading>
      <TextField
        testID="sign-in.name"
        accessibilityLabel="Ім’я"
        placeholder="Ім’я"
        autoFocus
        autoCapitalize="words"
        maxLength={PERSON_NAME_MAX_LENGTH}
        value={form.name}
        onChangeText={form.setName}
        editable={!form.busy}
        accessibilityState={{
          busy: form.busy === "save",
          disabled: !!form.busy,
        }}
        style={{ minHeight: 44 }}
        returnKeyType="done"
        onSubmitEditing={form.save}
      />
      {form.error && <ErrorText testID="sign-in.error">{form.error}</ErrorText>}
      <Button
        testID="sign-in.submit"
        title="Зберегти ім’я"
        onPress={form.save}
        busy={form.busy === "save"}
        disabled={!!form.busy}
      />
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
  const codeInput = useRef<TextInput>(null);
  const form = useSignInForm(codeInput);
  const providers = useSignInProviders();
  const { state } = form;
  useAnnounce(
    state.step === "email" || state.step === "code" ? state.error : undefined,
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
          error={state.error}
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
          <TextField
            testID="sign-in.email"
            accessibilityLabel="Email"
            accessibilityState={{
              disabled: busy,
              busy,
            }}
            style={{ minHeight: 44 }}
            placeholder="Email"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            maxLength={EMAIL_MAX_LENGTH}
            value={form.email}
            onChangeText={form.setEmail}
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={form.send}
          />
          <Button
            testID="sign-in.submit"
            title="Продовжити з email"
            onPress={form.send}
            busy={state.busy === "send"}
            disabled={busy}
          />
          {state.error && (
            <ErrorText testID="sign-in.error">{state.error}</ErrorText>
          )}
        </Card>
      );
    }
    case "code": {
      const busy = !!state.busy;
      return (
        <Card>
          <Heading>Введи код із листа</Heading>
          <AnnouncedText
            text={`Надіслали 6 цифр на ${state.email}. Код діє 5 хвилин.`}
          />
          <TextField
            ref={codeInput}
            testID="sign-in.code"
            accessibilityLabel="Код із листа, 6 цифр"
            accessibilityState={{
              disabled: busy,
              busy: state.busy === "verify",
            }}
            style={{ minHeight: 44 }}
            placeholder="Код із листа"
            autoFocus
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            keyboardType="number-pad"
            maxLength={6}
            value={form.code}
            onChangeText={form.enterCode}
            editable={!busy}
          />
          {state.busy === "verify" && <AnnouncedText text="Перевіряємо код…" />}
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
          <Button
            testID="sign-in.change-email"
            title="Змінити email"
            variant="quiet"
            onPress={form.changeEmail}
            disabled={busy}
          />
          {state.error && (
            <ErrorText testID="sign-in.error">{state.error}</ErrorText>
          )}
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
