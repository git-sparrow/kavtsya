import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
} from "@kavtsya/shared";

import { authClient } from "@/lib/auth-client";

import {
  authorizeSocialSignIn,
  type AppleCredential,
  type Provider,
  type SocialCredential,
} from "./social-sign-in-native";

export const appleSignInProgress = "Входимо через Apple…";

type AppleConfirmation = {
  step: "confirmation";
  credential: AppleCredential;
  issuedAt: number;
  busy?: true;
  error?: string;
};

export type SignInState =
  | { step: "email"; busy?: "send" | Provider; error?: string }
  | {
      step: "code";
      email: string;
      resendAt: number;
      busy?: "send" | "verify";
      error?: string;
    }
  | AppleConfirmation
  | { step: "verified"; method: "email" | Provider };

export type SignInFailure = { status?: number; code?: string | undefined };

type Action =
  "send" | "verify" | "save" | "signOut" | Provider | "confirmApple";

export function failureMessage(action: Action, error?: SignInFailure) {
  if (!error) return "Перевір з’єднання з інтернетом і спробуй ще раз.";
  if (action === "confirmApple" && error.code === "APPLE_ACCOUNT_CHANGED")
    return "Твій Apple Account змінився. Увійди кодом із листа.";
  if (error.code === "SIGN_IN_ADDRESS_LOCKED")
    return "Забагато невдалих спроб для цієї адреси. Спробуй пізніше.";
  if (error.code === "SIGN_IN_HOURLY_LIMIT")
    return "На цю адресу вже надіслали 5 кодів за годину. Спробуй пізніше.";
  if (error.status === 429 || error.code === "TOO_MANY_ATTEMPTS")
    return "Забагато спроб. Зачекай хвилину й надішли запит на новий код.";
  if (error.code === "OTP_EXPIRED")
    return "Час дії коду минув. Запроси новий код.";
  if (error.code === "INVALID_OTP")
    return "Код не підходить. Перевір цифри або запроси новий код.";
  if (error.status === 401 && error.code === "OAUTH_LINK_ERROR")
    return action === "confirmApple"
      ? "Цей email уже має акаунт Кавці. Увійди кодом із листа."
      : "Цей email уже має акаунт Кавці. Увійди кодом із листа нижче.";
  if (
    (action === "apple" || action === "confirmApple") &&
    error.code === "ERR_REQUEST_UNKNOWN"
  )
    return "Не вдалося увійти через Apple. Перевір, чи ти увійшов в Apple Account у Налаштуваннях, або увійди кодом із листа.";
  if (action === "send" && error.status === 400) return "Перевір адресу email.";
  return "Не вдалося виконати запит. Перевір з’єднання й спробуй ще раз.";
}

// Leave a minute to exchange the code before Apple expires it.
const APPLE_CONFIRMATION_MAX_AGE_MS = 4 * 60 * 1000;

export async function submitSocialSignIn(
  provider: Provider,
  confirmation?: AppleConfirmation,
): Promise<SignInState> {
  let previous: Extract<SignInState, { step: "email" | "confirmation" }> =
    confirmation
      ? { ...confirmation, busy: undefined, error: undefined }
      : { step: "email" };
  const action = confirmation ? "confirmApple" : provider;
  let credential: SocialCredential | undefined = confirmation?.credential;
  let issuedAt = confirmation?.issuedAt ?? 0;

  try {
    if (!credential || Date.now() - issuedAt > APPLE_CONFIRMATION_MAX_AGE_MS) {
      const fresh = await authorizeSocialSignIn(provider);
      if (!fresh) return previous;
      issuedAt = Date.now();
      credential = fresh;

      if (confirmation && fresh.provider === "apple") {
        if (fresh.user !== confirmation.credential.user)
          return {
            ...previous,
            error: failureMessage(action, { code: "APPLE_ACCOUNT_CHANGED" }),
          };
        const user = confirmation.credential.idToken.user ?? fresh.idToken.user;
        credential = {
          ...fresh,
          idToken: { ...fresh.idToken, ...(user && { user }) },
        };
        previous = { step: "confirmation", credential, issuedAt };
      }
    }

    const { idToken } = credential;
    const { error } =
      credential.provider === "apple"
        ? await authClient.signIn.social(
            { provider, idToken },
            {
              headers: {
                [APPLE_AUTHORIZATION_CODE_HEADER]: credential.authorizationCode,
                ...(confirmation && { [CONFIRM_NEW_ACCOUNT_HEADER]: "true" }),
              },
            },
          )
        : await authClient.signIn.social({ provider, idToken });

    if (!error) return { step: "verified", method: provider };
    if (
      credential.provider === "apple" &&
      !confirmation &&
      error.status === 409 &&
      error.code === HIDDEN_EMAIL_NEW_ACCOUNT
    )
      return { step: "confirmation", credential, issuedAt };

    return { ...previous, error: failureMessage(action, error) };
  } catch (error) {
    const nativeError =
      provider === "apple" &&
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ERR_REQUEST_UNKNOWN"
        ? { code: error.code }
        : undefined;
    return { ...previous, error: failureMessage(action, nativeError) };
  }
}
