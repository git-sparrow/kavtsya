import { View } from "react-native";
import { FormErrorStrip } from "@/components/form-error";
import type { FormError } from "@/features/form/form-state";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Body, Heading } from "@/components/text";

import { appleSignInProgress } from "./social-sign-in";
import { useAnnounce } from "@/lib/announce";

export function HiddenEmailConfirmation({
  busy,
  error,
  confirm,
  useEmail,
}: {
  busy: boolean;
  error?: FormError;
  confirm: () => void;
  useEmail: () => void;
}) {
  const heading = "Apple приховав твій email";
  const progress = busy ? appleSignInProgress : undefined;
  useAnnounce(heading);
  useAnnounce(progress);

  return (
    <Card>
      <Heading accessibilityRole="header">{heading}</Heading>
      <Body>
        Тож ми не знайдемо акаунт, який ти створив раніше через email. Уже маєш
        акаунт Кавці? Увійди кодом із листа.
      </Body>
      <View>
        <FormErrorStrip testID="sign-in.error" error={error} />
        <Button
          testID="sign-in.create-hidden-email-account"
          title="Я тут уперше — створити акаунт"
          onPress={confirm}
          busy={busy}
        />
      </View>
      <Button
        testID="sign-in.use-email"
        title="У мене вже є акаунт"
        onPress={useEmail}
        variant="quiet"
        disabled={busy}
      />
      {progress && <Body>{progress}</Body>}
    </Card>
  );
}
