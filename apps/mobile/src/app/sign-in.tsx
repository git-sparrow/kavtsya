import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  View,
  type TextInput,
} from "react-native";

import { BUTTON_MIN_HEIGHT, Button } from "@/components/button";
import { Card } from "@/components/card";
import { Screen } from "@/components/screen";
import { ErrorText, Heading, Muted, Text } from "@/components/text";
import { TextField } from "@/components/text-field";
import { useSignedInAccountId } from "@/features/account/signed-in-account";
import { type Provider } from "@/features/account/social-sign-in";
import { useSignInProviders } from "@/features/account/social-sign-in-native";
import {
  useNameForm,
  useSessionRecovery,
  useSignInForm,
} from "@/features/account/use-sign-in-form";

import { useTheme } from "@/theme";

export { ScreenErrorBoundary as ErrorBoundary } from "@/components/render-error-fallback";

function Feedback({
  text,
  error = false,
  heading = false,
}: {
  text: string;
  error?: boolean;
  heading?: boolean;
}) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
  if (heading) return <Heading accessibilityRole="header">{text}</Heading>;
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
        accessibilityState={{
          busy: form.busy === "save",
          disabled: !!form.busy,
        }}
        style={{ minHeight: 44 }}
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

function WaitingForSession({ method }: { method: "email" | Provider }) {
  const { canRetry, retry } = useSessionRecovery();
  if (!canRetry) return <Feedback text="Готово! Відкриваємо Кавцю…" />;
  return (
    <Card>
      <Feedback
        text={`${method === "email" ? "Код" : "Вхід"} підтверджено. Перевір з’єднання й спробуй ще раз.`}
      />
      <Button
        testID="sign-in.retry"
        title="Спробувати ще раз"
        onPress={retry}
      />
    </Card>
  );
}

function AppleButton({
  height,
  disabled,
  busy,
  onPress,
}: {
  height: number;
  disabled: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const dark = t.themeName === "dark";
  const activate = () => {
    if (!disabled) onPress();
  };

  return (
    <View>
      <AppleAuthenticationButton
        testID="sign-in.apple"
        accessible
        accessibilityLabel="Продовжити з Apple"
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        onAccessibilityTap={activate}
        pointerEvents={disabled ? "none" : "auto"}
        buttonType={AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          dark
            ? AppleAuthenticationButtonStyle.WHITE
            : AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={t.radius.md}
        style={{ height, width: "100%", opacity: disabled ? 0.6 : 1 }}
        onPress={activate}
      />
      {busy && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              alignItems: "center",
              justifyContent: "center",
              borderRadius: t.radius.md,
              backgroundColor: dark ? "#fff" : "#000",
            },
          ]}
        >
          <ActivityIndicator color={dark ? "#000" : "#fff"} />
        </View>
      )}
    </View>
  );
}

function HiddenEmailConfirmation({
  busy,
  error,
  confirm,
  useEmail,
}: {
  busy: boolean;
  error?: string;
  confirm: () => void;
  useEmail: () => void;
}) {
  return (
    <Card>
      <Feedback heading text="Apple приховав твій email" />
      <Text>
        Тож ми не знайдемо акаунт, який ти створив раніше через email. Уже маєш
        акаунт Кавці? Увійди кодом із листа.
      </Text>
      <Button
        testID="sign-in.create-hidden-email-account"
        title="Я тут уперше — створити акаунт"
        onPress={confirm}
        busy={busy}
      />
      <Button
        testID="sign-in.use-email"
        title="У мене вже є акаунт"
        onPress={useEmail}
        variant="quiet"
        disabled={busy}
      />
      {busy && <Feedback text="Входимо через Apple…" />}
      {error && <Feedback error text={error} />}
    </Card>
  );
}

function CustomerSignIn() {
  const codeInput = useRef<TextInput>(null);
  const form = useSignInForm(codeInput);
  const providers = useSignInProviders();
  const [googleHeight, setGoogleHeight] = useState(BUTTON_MIN_HEIGHT);
  const { state } = form;

  if (state.step === "verified")
    return <WaitingForSession method={state.method} />;

  const social = state.step === "social" ? state.provider : undefined;
  if (
    state.step === "confirmation" ||
    (state.step === "social" && state.credential)
  )
    return (
      <HiddenEmailConfirmation
        busy={!!social}
        error={state.step === "confirmation" ? state.error : undefined}
        confirm={form.confirmHiddenEmail}
        useEmail={form.changeEmail}
      />
    );

  const busy = state.step === "social" || !!state.busy;
  const error = state.step === "social" ? undefined : state.error;

  function startSocial(provider: Provider) {
    Keyboard.dismiss();
    return form.startSocial(provider);
  }

  return (
    <Card>
      {state.step !== "code" ? (
        <>
          {providers?.apple && (
            <AppleButton
              height={Math.max(BUTTON_MIN_HEIGHT, googleHeight)}
              busy={social === "apple"}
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
              onLayout={({ nativeEvent }) =>
                setGoogleHeight(nativeEvent.layout.height)
              }
              busy={social === "google"}
              disabled={busy}
            />
          )}
          {social && (
            <Feedback
              text={`Входимо через ${social === "apple" ? "Apple" : "Google"}…`}
            />
          )}
          {(providers?.apple || providers?.google) && <Muted>або</Muted>}
          <TextField
            testID="sign-in.email"
            accessibilityLabel="Email"
            accessibilityState={{
              disabled: busy,
              busy: state.step === "email" && busy,
            }}
            style={{ minHeight: 44 }}
            placeholder="Email"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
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
            busy={state.step === "email" && busy}
            disabled={busy}
          />
        </>
      ) : (
        <>
          <Heading>Введи код із листа</Heading>
          <Feedback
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
          {state.busy === "verify" && <Feedback text="Перевіряємо код…" />}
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
        </>
      )}
      {error && <Feedback error text={error} />}
    </Card>
  );
}

export default function SignIn() {
  const userId = useSignedInAccountId();
  return (
    <Screen>{userId ? <NameStep key={userId} /> : <CustomerSignIn />}</Screen>
  );
}
