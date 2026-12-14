import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { ErrorText, Heading, Text } from "@/components/text";

import { appleSignInProgress } from "./social-sign-in";
import { useAnnounce } from "./use-announce";

export function HiddenEmailConfirmation({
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
  const heading = "Apple приховав твій email";
  const progress = busy ? appleSignInProgress : undefined;
  useAnnounce(heading);
  useAnnounce(progress);
  useAnnounce(error);

  return (
    <Card>
      <Heading accessibilityRole="header">{heading}</Heading>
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
      {progress && <Text>{progress}</Text>}
      {error && <ErrorText testID="sign-in.error">{error}</ErrorText>}
    </Card>
  );
}
