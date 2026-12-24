import type { TextInput } from "react-native";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "./support/render-hook";
vi.mock("react-native", () => ({
  AccessibilityInfo: { sendAccessibilityEvent: vi.fn() },
  Platform: { OS: "android" },
}));
const announce = vi.fn();
vi.mock("@/lib/announce", () => ({ announce }));

const signOut = vi.fn();
const refetch = vi.fn();
vi.mock("@/features/account/sign-out", () => ({ signOut }));
const send = vi.fn();
const verify = vi.fn();
const updateUser = vi.fn();
const authorizeSocialSignIn = vi.fn();
vi.mock("@/features/account/social-sign-in-native", () => ({
  authorizeSocialSignIn,
}));
vi.mock("@/lib/crash-reporting", () => ({ reportNativeSignInError: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    emailOtp: { sendVerificationOtp: send },
    signIn: { emailOtp: verify },
    updateUser,
    useSession: () => ({ refetch }),
  },
}));
const { useSignInForm, useNameForm, useSessionRecovery } =
  await import("../src/features/account/use-sign-in-form");
const email = "olia@example.com";
beforeEach(() => {
  vi.useFakeTimers();
  send.mockResolvedValue({ error: null });
  verify.mockResolvedValue({ error: null });
  updateUser.mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function begin() {
  const { result } = renderHook(useSignInForm);
  act(() => result.current.email.onChangeText(" " + email + " "));
  await act(async () => {
    await Promise.all([result.current.send(), result.current.send()]);
  });
  return result;
}

it("sends once and submits the eighth digit automatically", async () => {
  const result = await begin();
  expect(send).toHaveBeenCalledExactlyOnceWith({ email, type: "sign-in" });
  expect(result.current.state).toMatchObject({ step: "code", email });
  await act(() => result.current.code.onChangeText("01a23456"));
  expect(verify).not.toHaveBeenCalled();
  await act(() => result.current.code.onChangeText("01234567"));
  expect(verify).toHaveBeenCalledExactlyOnceWith({ email, otp: "01234567" });
  expect(result.current.state).toEqual({ step: "verified", method: "email" });
});

it("counts down before resending and lets the Customer correct the address", async () => {
  const result = await begin();
  expect(result.current.seconds).toBe(30);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.seconds).toBe(29);
  act(() => vi.advanceTimersByTime(28000));
  expect(result.current.seconds).toBe(1);
  await act(async () => {
    await result.current.send();
  });
  expect(send).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.seconds).toBe(0);
  await act(async () => {
    await result.current.send();
  });
  expect(send).toHaveBeenCalledTimes(2);
  expect(result.current.seconds).toBe(30);
  act(() => vi.advanceTimersByTime(5000));
  expect(result.current.seconds).toBe(25);
  act(() => result.current.changeEmail());
  expect(result.current.state.step).toBe("email");
  act(() => result.current.email.onChangeText("nova@example.com"));
  await act(async () => {
    await result.current.send();
  });
  expect(send).toHaveBeenLastCalledWith({
    email: "nova@example.com",
    type: "sign-in",
  });
  expect(result.current.seconds).toBe(30);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.seconds).toBe(29);
});

it("keeps counting and resends when the device clock moves back", async () => {
  const result = await begin();
  const hour = 60 * 60 * 1000;
  act(() => vi.advanceTimersByTime(1000));
  vi.setSystemTime(Date.now() - hour);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.seconds).toBe(28);
  act(() => vi.advanceTimersByTime(28000));
  expect(result.current.seconds).toBe(0);
  vi.setSystemTime(Date.now() - hour);
  await act(async () => {
    await result.current.send();
  });
  expect(send).toHaveBeenCalledTimes(2);
  expect(result.current.seconds).toBe(30);
});

it("counts the time the app spent in the background", async () => {
  const result = await begin();
  vi.setSystemTime(Date.now() + 20000);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.seconds).toBe(9);
});

it.each([
  ["SIGN_IN_ADDRESS_LOCKED", "через годину"],
  ["INVALID_OTP", "не підходить"],
  ["OTP_EXPIRED", "минув"],
  ["TOO_MANY_ATTEMPTS", "Забагато"],
])("explains %s and keeps the digits", async (code, copy) => {
  const result = await begin();
  verify.mockResolvedValueOnce({ error: { code, status: 400 } });
  await act(() => result.current.code.onChangeText("12345678"));
  const { formError } = result.current;
  expect(
    result.current.code.error ?? `${formError?.title}. ${formError?.detail}`,
  ).toContain(copy);
  expect(result.current.code.value).toBe("12345678");
});

it("keeps the address editable when offline", async () => {
  send.mockRejectedValueOnce(new Error());
  const result = await begin();
  expect(result.current.state).toMatchObject({
    step: "email",
  });
  expect(result.current.formError?.title).toContain("інтернет");
  await act(() => result.current.send());
  expect(result.current.state.step).toBe("code");
});

it("blocks another sign-in while the social sheet is open, then lets email proceed after cancellation", async () => {
  const { result } = renderHook(useSignInForm);
  const sheet = Promise.withResolvers<null>();
  authorizeSocialSignIn.mockReturnValueOnce(sheet.promise);
  act(() => result.current.email.onChangeText(email));
  let cancelled: Promise<void> | undefined;
  act(() => {
    cancelled = result.current.startSocial("apple");
    void result.current.startSocial("google");
    void result.current.send();
  });
  expect(result.current.state).toEqual({ step: "email", busy: "apple" });
  expect(authorizeSocialSignIn).toHaveBeenCalledExactlyOnceWith("apple");
  expect(send).not.toHaveBeenCalled();
  // Pressed before the busy state rendered, each still says what runs.
  expect(announce.mock.calls).toEqual([
    ["Зачекай: входимо через Apple…"],
    ["Зачекай: входимо через Apple…"],
  ]);

  await act(async () => {
    sheet.resolve(null);
    await cancelled;
  });
  expect(result.current.state).toEqual({ step: "email" });
  await act(() => result.current.send());
  expect(send).toHaveBeenCalledExactlyOnceWith({ email, type: "sign-in" });
});

it("keeps other sign-ins inert while one runs: a press says what runs and starts nothing", async () => {
  const { result } = renderHook(useSignInForm);
  const sheet = Promise.withResolvers<null>();
  authorizeSocialSignIn.mockReturnValueOnce(sheet.promise);
  act(() => result.current.email.onChangeText(email));
  let running: Promise<void> | undefined;
  act(() => {
    running = result.current.startSocial("apple");
  });
  act(() => void result.current.startSocial("google"));
  expect(announce).toHaveBeenCalledExactlyOnceWith(
    "Зачекай: входимо через Apple…",
  );
  act(() => void result.current.send());
  expect(announce).toHaveBeenLastCalledWith("Зачекай: входимо через Apple…");
  act(() => void result.current.startSocial("apple"));
  expect(announce).toHaveBeenCalledTimes(2);
  expect(authorizeSocialSignIn).toHaveBeenCalledExactlyOnceWith("apple");
  expect(send).not.toHaveBeenCalled();
  await act(async () => {
    sheet.resolve(null);
    await running;
  });
});

it("says the code is on its way when a provider is pressed during the send", async () => {
  const { result } = renderHook(useSignInForm);
  const sending = Promise.withResolvers<{ error: null }>();
  send.mockReturnValueOnce(sending.promise);
  act(() => result.current.email.onChangeText(email));
  let sent: Promise<void> | undefined;
  act(() => {
    sent = result.current.send();
  });
  act(() => void result.current.startSocial("google"));
  expect(announce).toHaveBeenCalledExactlyOnceWith("Зачекай: надсилаємо код…");
  expect(authorizeSocialSignIn).not.toHaveBeenCalled();
  await act(async () => {
    sending.resolve({ error: null });
    await sent;
  });
});

it("shows and says nothing when the provider sheet is cancelled", async () => {
  const { result } = renderHook(useSignInForm);
  authorizeSocialSignIn.mockResolvedValueOnce(null);
  await act(() => result.current.startSocial("google"));
  expect(result.current.state).toEqual({ step: "email" });
  expect(result.current.formError).toBeUndefined();
  expect(result.current.failedAction).toBeUndefined();
  expect(announce).not.toHaveBeenCalled();
});

it("records which action failed, so its strip sits above it", async () => {
  const { result } = renderHook(useSignInForm);
  authorizeSocialSignIn.mockRejectedValueOnce(new Error());
  await act(() => result.current.startSocial("google"));
  expect(result.current.failedAction).toBe("google");
  expect(result.current.formError).toEqual({
    title: "Не вдалося увійти через Google",
    detail: "Спробуй пізніше або продовж з email.",
  });
  act(() => result.current.email.onChangeText(email));
  send.mockResolvedValueOnce({ error: { status: 500 } });
  await act(() => result.current.send());
  expect(result.current.failedAction).toBe("send");
});

it("saves a trimmed, nonempty name", async () => {
  const { result } = renderHook(useNameForm);
  await act(async () => {
    await result.current.save();
  });
  expect(updateUser).not.toHaveBeenCalled();
  act(() => result.current.name.onChangeText(" Оля "));
  await act(async () => {
    await result.current.save();
  });
  expect(updateUser).toHaveBeenCalledExactlyOnceWith({ name: "Оля" });
});

it("selects the retained digits after a failed verification", async () => {
  const focus = vi.fn();
  const result = await begin();
  const setSelection = vi.fn();
  result.current.code.ref.current = {
    focus,
    setSelection,
    isFocused: () => false,
  } as unknown as TextInput;
  verify.mockResolvedValueOnce({ error: { code: "INVALID_OTP", status: 400 } });
  await act(() => result.current.code.onChangeText("12345678"));
  expect(result.current.code.value).toBe("12345678");
  expect(focus).toHaveBeenCalledOnce();
  expect(setSelection).toHaveBeenCalledExactlyOnceWith(0, 8);
  await act(() => result.current.code.onChangeText("87654321"));
  expect(result.current.state).toEqual({ step: "verified", method: "email" });
});

it("lets an unnamed account leave through device sign-out without saving", async () => {
  const { result } = renderHook(useNameForm);
  await act(async () => {
    await result.current.leave();
  });
  expect(signOut).toHaveBeenCalledOnce();
  expect(updateUser).not.toHaveBeenCalled();
});

it("offers another session fetch after five seconds, even if a retry stalls", () => {
  const { result } = renderHook(useSessionRecovery);
  act(() => vi.advanceTimersByTime(4999));
  expect(result.current.canRetry).toBe(false);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.canRetry).toBe(true);
  refetch.mockReturnValueOnce(new Promise(() => {}));
  act(() => {
    void result.current.retry();
  });
  expect(refetch).toHaveBeenCalledOnce();
  expect(verify).not.toHaveBeenCalled();
  expect(result.current.canRetry).toBe(false);
  act(() => vi.advanceTimersByTime(5000));
  expect(result.current.canRetry).toBe(true);
});

it("keeps a refused email and clears the field error on edit", async () => {
  send.mockResolvedValueOnce({ error: { status: 400 } });
  const result = await begin();
  expect(result.current.email.error).toBe("Перевір адресу email.");
  expect(result.current.email.value.trim()).toBe(email);
  act(() => result.current.email.onChangeText("new"));
  expect(result.current.email.error).toBeUndefined();
});

it("requires an email before sending", async () => {
  const { result } = renderHook(useSignInForm);
  await act(async () => {
    await result.current.send();
  });
  expect(result.current.email.error).toBe("Введи email.");
  expect(send).not.toHaveBeenCalled();
});
it("accepts one line up to 50 characters for the person's name", async () => {
  const { result } = renderHook(useNameForm);
  for (const value of ["а".repeat(51), "Оля\nОля"]) {
    act(() => result.current.name.onChangeText(value));
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.name.error).toBe(
      "Ім’я має бути одним рядком до 50 символів.",
    );
  }
  expect(updateUser).not.toHaveBeenCalled();
  act(() => result.current.name.onChangeText("а".repeat(50)));
  await act(async () => {
    await result.current.save();
  });
  expect(updateUser).toHaveBeenCalledExactlyOnceWith({ name: "а".repeat(50) });
});
