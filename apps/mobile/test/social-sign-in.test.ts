import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
} from "@kavtsya/shared";
import { describe, expect, it, vi } from "vitest";

import {
  submitSocialSignIn,
  visibleSignInProviders,
  type AppleCredential,
  type SignInFailure,
} from "@/features/account/social-sign-in";

const apple: AppleCredential = {
  provider: "apple",
  authorizationCode: "apple-code",
  idToken: {
    token: "apple-token",
    nonce: "raw-nonce",
    user: { name: { firstName: "Олена" } },
  },
};

const google = {
  provider: "google",
  idToken: { token: "google-token" },
} as const;

describe("social sign-in", () => {
  it.each(["apple", "google"] as const)(
    "returns to email without feedback or an API request when %s is cancelled",
    async (provider) => {
      const signIn = vi.fn();
      await expect(
        submitSocialSignIn({ provider }, async () => null, signIn),
      ).resolves.toEqual({ step: "email" });
      expect(signIn).not.toHaveBeenCalled();
    },
  );

  it("asks for confirmation and reuses the original Apple credential", async () => {
    const authorize = vi.fn(async () => apple);
    const signIn = vi
      .fn<() => Promise<{ error: SignInFailure | null }>>()
      .mockResolvedValueOnce({
        error: { status: 409, code: HIDDEN_EMAIL_NEW_ACCOUNT },
      })
      .mockResolvedValueOnce({ error: null });

    const state = await submitSocialSignIn(
      { provider: "apple" },
      authorize,
      signIn,
    );
    const body = { provider: "apple", idToken: apple.idToken };
    expect(signIn).toHaveBeenNthCalledWith(1, body, {
      headers: { [APPLE_AUTHORIZATION_CODE_HEADER]: apple.authorizationCode },
    });

    expect(state).toEqual({ step: "confirmation", credential: apple });
    if (state.step !== "confirmation")
      throw new Error("Expected Apple confirmation");

    await expect(
      submitSocialSignIn(
        { provider: "apple", credential: state.credential },
        authorize,
        signIn,
      ),
    ).resolves.toEqual({ step: "verified", method: "apple" });
    expect(authorize).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenNthCalledWith(2, body, {
      headers: {
        [APPLE_AUTHORIZATION_CODE_HEADER]: apple.authorizationCode,
        [CONFIRM_NEW_ACCOUNT_HEADER]: "true",
      },
    });
  });

  it("sends only Google's ID token and enters the verified step on success", async () => {
    const signIn = vi.fn().mockResolvedValue({ error: null });
    await expect(
      submitSocialSignIn({ provider: "google" }, async () => google, signIn),
    ).resolves.toEqual({ step: "verified", method: "google" });
    expect(signIn).toHaveBeenCalledExactlyOnceWith(google);
  });

  it.each([
    [
      { status: 401, code: "OAUTH_LINK_ERROR" },
      "Цей email уже має акаунт Кавці. Увійди кодом із листа нижче.",
    ],
    [
      { status: 429 },
      "Забагато спроб. Зачекай хвилину й надішли запит на новий код.",
    ],
    [
      { status: 401, code: "INVALID_TOKEN" },
      "Не вдалося виконати запит. Перевір з’єднання й спробуй ще раз.",
    ],
    [
      { status: 500, code: "OAUTH_LINK_ERROR" },
      "Не вдалося виконати запит. Перевір з’єднання й спробуй ще раз.",
    ],
  ])("shows the appropriate feedback after %j", async (error, message) => {
    await expect(
      submitSocialSignIn(
        { provider: "google" },
        async () => google,
        async () => ({ error }),
      ),
    ).resolves.toEqual({ step: "email", error: message });
  });
});

describe("social button visibility", () => {
  const enabled = { apple: true, google: true };
  const ios = {
    platform: "ios",
    appleAvailable: true,
    googleAvailable: true,
    googleWebClientId: "web",
    googleIosClientId: "ios",
  };

  it("hides providers while API support is unknown or disabled", () => {
    const disabled = { apple: false, google: false };
    expect(visibleSignInProviders(null, ios)).toEqual(disabled);
    expect(visibleSignInProviders(disabled, ios)).toEqual(disabled);
  });

  it("shows each enabled provider independently on iOS", () => {
    expect(visibleSignInProviders(enabled, ios)).toEqual(enabled);
    expect(visibleSignInProviders({ apple: false, google: true }, ios)).toEqual(
      {
        apple: false,
        google: true,
      },
    );
    expect(
      visibleSignInProviders(enabled, { ...ios, appleAvailable: false }),
    ).toEqual({
      apple: false,
      google: true,
    });
  });

  it("requires native Google sign-in and the platform's client IDs", () => {
    for (const overrides of [
      { googleAvailable: false },
      { googleWebClientId: undefined },
      { googleIosClientId: undefined },
    ]) {
      expect(visibleSignInProviders(enabled, { ...ios, ...overrides })).toEqual(
        {
          apple: true,
          google: false,
        },
      );
    }
    expect(
      visibleSignInProviders(enabled, {
        ...ios,
        platform: "android",
        googleIosClientId: undefined,
      }),
    ).toEqual({ apple: false, google: true });
    expect(
      visibleSignInProviders(enabled, { ...ios, platform: "web" }),
    ).toEqual({
      apple: false,
      google: false,
    });
  });
});
