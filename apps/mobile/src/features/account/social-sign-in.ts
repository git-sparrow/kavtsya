import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
} from "@kavtsya/shared";
import { Platform } from "react-native";

import { type FormError, formMessage } from "@/features/form/form-state";
import { authClient } from "@/lib/auth-client";
import { reportNativeSignInError } from "@/lib/crash-reporting";

import {
  authorizeSocialSignIn,
  type AppleCredential,
  type Provider,
  type SocialCredential,
} from "./social-sign-in-native";

export type SignInAction = "send" | Provider;

/** What the shared announcer says while each sign-in action runs (spec §2.4). */
export const signInProgress: Record<SignInAction, string> = {
  apple: "Входимо через Apple…",
  google: "Входимо через Google…",
  send: "Надсилаємо код…",
};

/** Said when a press lands while another sign-in action runs (spec §4). */
export function waitMessage(running: SignInAction) {
  const progress = signInProgress[running];
  return `Зачекай: ${progress[0].toLowerCase()}${progress.slice(1)}`;
}

const providerName: Record<Provider, string> = {
  apple: "Apple",
  google: "Google",
};

type SocialFailure =
  "connection" | "appleAccount" | "playServices" | "native" | "accountExists";

const socialFailureDetail: Record<SocialFailure, string> = {
  connection: "Перевір з’єднання й спробуй ще раз.",
  appleAccount: "Увійди в Apple Account у Налаштуваннях або продовж з email.",
  playServices: "Онови Сервіси Google Play або продовж з email.",
  native: "Спробуй пізніше або продовж з email.",
  accountExists: "Цей email уже має акаунт Кавці. Увійди кодом із листа нижче.",
};

/** The form-level strip for a failed Apple or Google sign-in (spec §5). */
export function socialFailure(
  provider: Provider,
  failure: SocialFailure,
): FormError {
  return {
    title: `Не вдалося увійти через ${providerName[provider]}`,
    detail: socialFailureDetail[failure],
  };
}

function nativeFailure(
  provider: Provider,
  code: string | undefined,
  domain: unknown,
): SocialFailure {
  if (provider === "apple" && code === "ERR_REQUEST_UNKNOWN")
    return "appleAccount";
  if (provider === "google") {
    if (code === "PLAY_SERVICES_NOT_AVAILABLE") return "playServices";
    // Google Play services' NETWORK_ERROR crosses the Android bridge as "7".
    if (code === "7" && Platform.OS === "android") return "connection";
    // The iOS bridge also forwards NSError domains and stringified codes.
    if (
      Platform.OS === "ios" &&
      domain === "NSURLErrorDomain" &&
      (code === "-1005" || code === "-1009")
    )
      return "connection";
  }
  return "native";
}

type AppleConfirmation = {
  step: "confirmation";
  credential: AppleCredential;
  issuedAt: number;
  busy?: true;
  error?: FormError;
};

export type SignInState =
  | { step: "email"; busy?: SignInAction; error?: FormError }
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

type Action = "send" | "verify" | "save" | "signOut" | "confirmApple";

export function failureMessage(action: Action, error?: SignInFailure) {
  if (!error) return "Перевір з’єднання з інтернетом і спробуй ще раз.";
  if (action === "confirmApple" && error.code === "APPLE_ACCOUNT_CHANGED")
    return "Твій Apple Account змінився. Увійди кодом із листа.";
  if (error.code === "SIGN_IN_ADDRESS_LOCKED")
    return "Забагато невдалих спроб для цієї адреси. Спробуй ще раз через годину.";
  if (error.code === "SIGN_IN_HOURLY_LIMIT")
    return "На цю адресу вже надіслали 5 кодів за годину. Спробуй пізніше.";
  if (error.status === 429 || error.code === "TOO_MANY_ATTEMPTS")
    return "Забагато спроб. Зачекай хвилину й надішли запит на новий код.";
  if (error.code === "OTP_EXPIRED")
    return "Час дії коду минув. Запроси новий код.";
  if (error.code === "INVALID_OTP")
    return "Код не підходить. Перевір цифри або запроси новий код.";
  if (
    action === "confirmApple" &&
    error.status === 401 &&
    error.code === "OAUTH_LINK_ERROR"
  )
    return "Цей email уже має акаунт Кавці. Увійди кодом із листа.";
  if (action === "confirmApple" && error.code === "ERR_REQUEST_UNKNOWN")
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
  let credential: SocialCredential | undefined = confirmation?.credential;
  let issuedAt = confirmation?.issuedAt ?? 0;
  // The hidden-email confirmation keeps its own copy; spec §5 covers the pair.
  const fail = (failure: SocialFailure, error?: SignInFailure) => ({
    ...previous,
    error: confirmation
      ? formMessage(failureMessage("confirmApple", error))
      : socialFailure(provider, failure),
  });

  if (!credential || Date.now() - issuedAt > APPLE_CONFIRMATION_MAX_AGE_MS) {
    let fresh: SocialCredential | null;
    try {
      fresh = await authorizeSocialSignIn(provider);
    } catch (error) {
      const details = typeof error === "object" && error !== null ? error : {};
      const code =
        "code" in details && typeof details.code === "string"
          ? details.code
          : undefined;
      const failure = nativeFailure(
        provider,
        code,
        "domain" in details ? details.domain : undefined,
      );
      if (failure === "native") reportNativeSignInError(provider, code);
      return fail(
        failure,
        code === "ERR_REQUEST_UNKNOWN" ? { code } : undefined,
      );
    }
    if (!fresh) return previous;
    issuedAt = Date.now();
    credential = fresh;

    if (confirmation && fresh.provider === "apple") {
      if (fresh.user !== confirmation.credential.user)
        return fail("native", { code: "APPLE_ACCOUNT_CHANGED" });
      const user = confirmation.credential.idToken.user ?? fresh.idToken.user;
      credential = {
        ...fresh,
        idToken: { ...fresh.idToken, ...(user && { user }) },
      };
      previous = { step: "confirmation", credential, issuedAt };
    }
  }

  let error: (SignInFailure & { status: number }) | null;
  try {
    const { idToken } = credential;
    ({ error } =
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
        : await authClient.signIn.social({ provider, idToken }));
  } catch {
    return fail("connection");
  }

  if (!error) return { step: "verified", method: provider };
  if (
    credential.provider === "apple" &&
    !confirmation &&
    error.status === 409 &&
    error.code === HIDDEN_EMAIL_NEW_ACCOUNT
  )
    return { step: "confirmation", credential, issuedAt };
  return fail(
    error.status === 401 && error.code === "OAUTH_LINK_ERROR"
      ? "accountExists"
      : "connection",
    error,
  );
}
