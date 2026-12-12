import { useEffect, useRef } from "react";
import { AccessibilityInfo, type TextInput } from "react-native";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Screen } from "@/components/screen";
import { ErrorText, Heading, Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useSignedInAccountId } from "@/features/account/signed-in-account";
import {
  useNameForm,
  useSessionRecovery,
  useSignInForm,
} from "@/features/account/use-sign-in-form";

export { ScreenErrorBoundary as ErrorBoundary } from "@/components/render-error-fallback";

function Feedback({ text, error = false }: { text: string; error?: boolean }) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
  return error ? (
    <ErrorText testID="sign-in.error">{text}</ErrorText>
  ) : (
    <Text>{text}</Text>
  );
}

function NameStep() {
  const form = useNameForm();
  return (
    <Card>
      <Heading>Як тебе звати?</Heading>
      <TextField
        testID="sign-in.name"
        accessibilityLabel="Ім’я"
        placeholder="Ім’я"
        autoFocus
        autoCapitalize="words"
        value={form.name}
        onChangeText={form.setName}
        editable={!form.busy}
        returnKeyType="done"
        onSubmitEditing={form.save}
      />
      {form.error && <Feedback error text={form.error} />}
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

function WaitingForSession() {
  const { canRetry, retry } = useSessionRecovery();
  if (!canRetry) return <Feedback text="Готово! Відкриваємо Кавцю…" />;
  return (
    <Card>
      <Feedback text="Код підтверджено. Перевір з’єднання й спробуй ще раз." />
      <Button
        testID="sign-in.retry"
        title="Спробувати ще раз"
        onPress={retry}
      />
    </Card>
  );
}

function EmailSignIn() {
  const codeInput = useRef<TextInput>(null);
  const form = useSignInForm(codeInput);
  if (form.verified) return <WaitingForSession />;
  return (
    <Card>
      {form.state.step === "email" ? (
        <>
          <TextField
            testID="sign-in.email"
            accessibilityLabel="Email"
            placeholder="Email"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            value={form.email}
            onChangeText={form.setEmail}
            editable={!form.busy}
            returnKeyType="go"
            onSubmitEditing={form.send}
          />
          <Button
            testID="sign-in.submit"
            title="Продовжити з email"
            onPress={form.send}
            busy={!!form.busy}
          />
        </>
      ) : (
        <>
          <Heading>Введи код із листа</Heading>
          <Feedback
            text={`Надіслали 6 цифр на ${form.state.email}. Код діє 5 хвилин.`}
          />
          <TextField
            ref={codeInput}
            testID="sign-in.code"
            accessibilityLabel="Код із листа, 6 цифр"
            placeholder="Код із листа"
            autoFocus
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            keyboardType="number-pad"
            maxLength={6}
            value={form.code}
            onChangeText={form.enterCode}
            editable={!form.busy}
          />
          {form.busy === "verify" && <Feedback text="Перевіряємо код…" />}
          <Button
            testID="sign-in.resend"
            title={
              form.seconds
                ? `Надіслати код ще раз (${form.seconds} с)`
                : "Надіслати код ще раз"
            }
            variant="secondary"
            onPress={form.send}
            disabled={!!form.busy || form.seconds > 0}
            busy={form.busy === "send"}
          />
          <Button
            testID="sign-in.change-email"
            title="Змінити email"
            variant="quiet"
            onPress={form.changeEmail}
            disabled={!!form.busy}
          />
        </>
      )}
      {form.error && <Feedback error text={form.error} />}
    </Card>
  );
}

export default function SignIn() {
  const userId = useSignedInAccountId();
  return (
    <Screen>{userId ? <NameStep key={userId} /> : <EmailSignIn />}</Screen>
  );
}
