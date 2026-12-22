import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
} from "@kavtsya/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitSocialSignIn } from "@/features/account/social-sign-in";
import { type AppleCredential } from "@/features/account/social-sign-in-native";

const { authorizeSocialSignIn, platform, reportNativeSignInError, signIn } =
  vi.hoisted(() => ({
    authorizeSocialSignIn: vi.fn(),
    platform: { OS: "ios" },
    reportNativeSignInError: vi.fn(),
    signIn: vi.fn(),
  }));
vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("@/features/account/social-sign-in-native", () => ({
  authorizeSocialSignIn,
}));
vi.mock("@/lib/crash-reporting", () => ({ reportNativeSignInError }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { social: signIn } },
}));

const apple: AppleCredential = {
  provider: "apple",
  user: "apple-user",
  authorizationCode: "apple-code",
  idToken: {
    token: "apple-token",
    nonce: "raw-nonce",
    user: { name: { firstName: "Олена" } },
  },
};

const refreshedApple: AppleCredential = {
  provider: "apple",
  user: apple.user,
  authorizationCode: "fresh-code",
  idToken: { token: "fresh-token", nonce: "fresh-nonce" },
};

const google = {
  provider: "google",
  idToken: { token: "google-token" },
} as const;

async function beginAppleConfirmation() {
  authorizeSocialSignIn.mockResolvedValueOnce(apple);
  signIn.mockResolvedValueOnce({
    error: { status: 409, code: HIDDEN_EMAIL_NEW_ACCOUNT },
  });
  const state = await submitSocialSignIn("apple");
  if (state.step !== "confirmation")
    throw new Error("Expected Apple confirmation");
  return state;
}

describe("social sign-in", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    platform.OS = "ios";
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["apple", "google"] as const)(
    "returns to email without feedback, an API request, or a report when %s is cancelled",
    async (provider) => {
      authorizeSocialSignIn.mockResolvedValueOnce(null);
      await expect(submitSocialSignIn(provider)).resolves.toEqual({
        step: "email",
      });
      expect(signIn).not.toHaveBeenCalled();
      expect(reportNativeSignInError).not.toHaveBeenCalled();
    },
  );

  it("asks for confirmation and reuses the original Apple credential at four minutes", async () => {
    const issuedAt = Date.now();
    const state = await beginAppleConfirmation();
    const body = { provider: "apple", idToken: apple.idToken };
    expect(signIn).toHaveBeenNthCalledWith(1, body, {
      headers: { [APPLE_AUTHORIZATION_CODE_HEADER]: apple.authorizationCode },
    });
    expect(state).toEqual({
      step: "confirmation",
      credential: apple,
      issuedAt,
    });

    vi.advanceTimersByTime(4 * 60 * 1000);
    signIn.mockResolvedValueOnce({ error: null });
    await expect(submitSocialSignIn("apple", state)).resolves.toEqual({
      step: "verified",
      method: "apple",
    });
    expect(authorizeSocialSignIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenNthCalledWith(2, body, {
      headers: {
        [APPLE_AUTHORIZATION_CODE_HEADER]: apple.authorizationCode,
        [CONFIRM_NEW_ACCOUNT_HEADER]: "true",
      },
    });
  });

  it("refreshes stale Apple credentials and submits the held name", async () => {
    const state = await beginAppleConfirmation();
    vi.advanceTimersByTime(4 * 60 * 1000 + 1);
    authorizeSocialSignIn.mockResolvedValueOnce(refreshedApple);
    signIn.mockResolvedValueOnce({ error: null });

    await expect(submitSocialSignIn("apple", state)).resolves.toEqual({
      step: "verified",
      method: "apple",
    });
    expect(authorizeSocialSignIn).toHaveBeenNthCalledWith(2, "apple");
    expect(signIn).toHaveBeenNthCalledWith(
      2,
      {
        provider: "apple",
        idToken: { ...refreshedApple.idToken, user: apple.idToken.user },
      },
      {
        headers: {
          [APPLE_AUTHORIZATION_CODE_HEADER]: refreshedApple.authorizationCode,
          [CONFIRM_NEW_ACCOUNT_HEADER]: "true",
        },
      },
    );
  });

  it("keeps confirmation open when the repeated Apple prompt is cancelled", async () => {
    const state = await beginAppleConfirmation();
    vi.advanceTimersByTime(4 * 60 * 1000 + 1);
    authorizeSocialSignIn.mockResolvedValueOnce(null);

    await expect(submitSocialSignIn("apple", state)).resolves.toMatchObject(
      state,
    );
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(reportNativeSignInError).not.toHaveBeenCalled();
  });

  it("keeps the held name and confirmation tied to the original Apple Account", async () => {
    const state = await beginAppleConfirmation();
    vi.advanceTimersByTime(4 * 60 * 1000 + 1);
    authorizeSocialSignIn.mockResolvedValueOnce({
      ...refreshedApple,
      user: "another-apple-user",
    });

    await expect(submitSocialSignIn("apple", state)).resolves.toMatchObject({
      ...state,
      error: { title: expect.stringContaining("Apple Account змінився") },
    });
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it("keeps confirmation open on an account-linking failure", async () => {
    const state = await beginAppleConfirmation();
    signIn.mockResolvedValueOnce({
      error: { status: 401, code: "OAUTH_LINK_ERROR" },
    });

    await expect(submitSocialSignIn("apple", state)).resolves.toMatchObject({
      ...state,
      error: {
        title: "Цей email уже має акаунт Кавці",
        detail: "Увійди кодом із листа.",
      },
    });
  });

  const connection = "Перевір з’єднання й спробуй ще раз.";
  const native = "Спробуй пізніше або продовж з email.";

  // Spec §5: what each failure of the pair says.
  it.each([
    [
      "apple",
      "ERR_REQUEST_UNKNOWN",
      "Увійди в Apple Account у Налаштуваннях або продовж з email.",
      false,
    ],
    [
      "google",
      "PLAY_SERVICES_NOT_AVAILABLE",
      "Онови Сервіси Google Play або продовж з email.",
      false,
    ],
    ["google", "7", connection, false],
    ["google", "10", native, true],
    ["apple", "ERR_REQUEST_FAILED", native, true],
    ["google", undefined, native, true],
  ] as const)(
    "names the fix when %s's native sign-in fails with %j",
    async (provider, code, detail, shouldReport) => {
      if (provider === "google") platform.OS = "android";
      authorizeSocialSignIn.mockRejectedValueOnce(
        Object.assign(new Error("Native failure for test@example.com"), {
          code,
          email: "test@example.com",
          token: "test-token",
          user: "test-user",
        }),
      );
      await expect(submitSocialSignIn(provider)).resolves.toEqual({
        step: "email",
        error: {
          title: `Не вдалося увійти через ${provider === "apple" ? "Apple" : "Google"}`,
          detail,
        },
      });
      expect(signIn).not.toHaveBeenCalled();
      if (shouldReport)
        expect(reportNativeSignInError).toHaveBeenCalledExactlyOnceWith(
          provider,
          code,
        );
      else expect(reportNativeSignInError).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["-1005", "NSURLErrorDomain", connection],
    ["-1009", "NSURLErrorDomain", connection],
    ["-1009", "OtherErrorDomain", native],
    ["7", undefined, native],
  ])("classifies Google iOS code %s in %s", async (code, domain, detail) => {
    authorizeSocialSignIn.mockRejectedValueOnce(
      Object.assign(new Error(), { code, domain }),
    );
    await expect(submitSocialSignIn("google")).resolves.toEqual({
      step: "email",
      error: { title: "Не вдалося увійти через Google", detail },
    });
    if (detail === connection)
      expect(reportNativeSignInError).not.toHaveBeenCalled();
    else
      expect(reportNativeSignInError).toHaveBeenCalledExactlyOnceWith(
        "google",
        code,
      );
  });

  it("blames the connection when the sign-in request throws", async () => {
    authorizeSocialSignIn.mockResolvedValueOnce(google);
    signIn.mockRejectedValueOnce(new Error());
    await expect(submitSocialSignIn("google")).resolves.toEqual({
      step: "email",
      error: { title: "Не вдалося увійти через Google", detail: connection },
    });
    expect(reportNativeSignInError).not.toHaveBeenCalled();
  });

  it("sends only Google's ID token and enters the verified step on success", async () => {
    authorizeSocialSignIn.mockResolvedValueOnce(google);
    signIn.mockResolvedValueOnce({ error: null });
    await expect(submitSocialSignIn("google")).resolves.toEqual({
      step: "verified",
      method: "google",
    });
    expect(signIn).toHaveBeenCalledExactlyOnceWith(google);
  });

  it.each([
    [
      { status: 401, code: "OAUTH_LINK_ERROR" },
      "Цей email уже має акаунт Кавці. Увійди кодом із листа нижче.",
    ],
    [{ status: 429 }, connection],
    [{ status: 401, code: "INVALID_TOKEN" }, connection],
    [{ status: 500, code: "OAUTH_LINK_ERROR" }, connection],
  ])("shows the §5 copy after the server answers %j", async (error, detail) => {
    authorizeSocialSignIn.mockResolvedValueOnce(apple);
    signIn.mockResolvedValueOnce({ error });
    await expect(submitSocialSignIn("apple")).resolves.toEqual({
      step: "email",
      error: { title: "Не вдалося увійти через Apple", detail },
    });
  });
});
