import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
  type SignInProviders,
} from "@kavtsya/shared";

export type Provider = keyof SignInProviders;
export type AppleCredential = {
  provider: "apple";
  authorizationCode: string;
  idToken: {
    token: string;
    nonce: string;
    user?: { name: { firstName?: string; lastName?: string } };
  };
};

export type SocialCredential =
  AppleCredential | { provider: "google"; idToken: { token: string } };

export type SocialAttempt =
  | { provider: Provider; credential?: never }
  | { provider: "apple"; credential: AppleCredential };

export type SignInState =
  | { step: "email"; busy?: "send"; error?: string }
  | {
      step: "code";
      email: string;
      resendAt: number;
      busy?: "send" | "verify";
      error?: string;
    }
  | ({ step: "social" } & SocialAttempt)
  | { step: "confirmation"; credential: AppleCredential; error?: string }
  | { step: "verified"; method: "email" | Provider };

export type SignInFailure = { status: number; code?: string | undefined };

export const REQUEST_FAILED =
  "Не вдалося виконати запит. Перевір з’єднання й спробуй ще раз.";
export const TOO_MANY_ATTEMPTS =
  "Забагато спроб. Зачекай хвилину й надішли запит на новий код.";

export function visibleSignInProviders(
  providers: SignInProviders | null,
  {
    platform,
    appleAvailable,
    googleAvailable,
    googleWebClientId,
    googleIosClientId,
  }: {
    platform: string;
    appleAvailable: boolean;
    googleAvailable: boolean;
    googleWebClientId?: string;
    googleIosClientId?: string;
  },
): SignInProviders {
  return {
    apple: providers?.apple === true && platform === "ios" && appleAvailable,
    google:
      providers?.google === true &&
      googleAvailable &&
      !!googleWebClientId &&
      (platform === "android" || (platform === "ios" && !!googleIosClientId)),
  };
}

export function socialFailure(
  attempt: SocialAttempt,
  error?: SignInFailure,
): SignInState {
  if (error?.status === 401 && error.code === "OAUTH_LINK_ERROR") {
    return {
      step: "email",
      error: "Цей email уже має акаунт Кавці. Увійди кодом із листа нижче.",
    };
  }
  const message = error?.status === 429 ? TOO_MANY_ATTEMPTS : REQUEST_FAILED;
  return attempt.credential
    ? { step: "confirmation", credential: attempt.credential, error: message }
    : { step: "email", error: message };
}

export async function submitSocialSignIn(
  attempt: SocialAttempt,
  authorize: (provider: Provider) => Promise<SocialCredential | null>,
  signIn: (
    body: { provider: Provider; idToken: SocialCredential["idToken"] },
    options?: { headers: Record<string, string> },
  ) => Promise<{ error: SignInFailure | null }>,
): Promise<SignInState> {
  const credential = attempt.credential ?? (await authorize(attempt.provider));
  if (!credential) return { step: "email" };

  const { provider, idToken } = credential;
  const { error } =
    credential.provider === "apple"
      ? await signIn(
          { provider, idToken },
          {
            headers: {
              [APPLE_AUTHORIZATION_CODE_HEADER]: credential.authorizationCode,
              ...(attempt.credential && {
                [CONFIRM_NEW_ACCOUNT_HEADER]: "true",
              }),
            },
          },
        )
      : await signIn({ provider, idToken });

  if (!error) return { step: "verified", method: provider };
  if (
    credential.provider === "apple" &&
    !attempt.credential &&
    error.status === 409 &&
    error.code === HIDDEN_EMAIL_NEW_ACCOUNT
  ) {
    return { step: "confirmation", credential };
  }
  return socialFailure(attempt, error);
}
