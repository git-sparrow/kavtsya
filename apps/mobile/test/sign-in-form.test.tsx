import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "./support/render-hook";

const signOut = vi.fn();
const refetch = vi.fn();
vi.mock("@/features/account/sign-out", () => ({ signOut }));
const send = vi.fn();
const verify = vi.fn();
const updateUser = vi.fn();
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

async function begin(focus = vi.fn()) {
  const { result } = renderHook(useSignInForm, {
    initialProps: { current: { focus } },
  });
  act(() => result.current.setEmail(" " + email + " "));
  await act(async () => {
    await Promise.all([result.current.send(), result.current.send()]);
  });
  return result;
}

it("sends once and submits the sixth digit automatically", async () => {
  const result = await begin();
  expect(send).toHaveBeenCalledExactlyOnceWith({ email, type: "sign-in" });
  expect(result.current.state).toEqual({ step: "code", email });
  await act(() => result.current.enterCode("01a234"));
  expect(verify).not.toHaveBeenCalled();
  await act(() => result.current.enterCode("012345"));
  expect(verify).toHaveBeenCalledExactlyOnceWith({ email, otp: "012345" });
  expect(result.current.verified).toBe(true);
});

it("counts down before resending and lets the Customer correct the address", async () => {
  const result = await begin();
  act(() => vi.advanceTimersByTime(29000));
  expect(result.current.seconds).toBe(1);
  await act(async () => {
    await result.current.send();
  });
  expect(send).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(1000));
  await act(async () => {
    await result.current.send();
  });
  expect(send).toHaveBeenCalledTimes(2);
  expect(result.current.seconds).toBe(30);
  act(() => result.current.changeEmail());
  expect(result.current.state.step).toBe("email");
});

it.each([
  ["SIGN_IN_ADDRESS_LOCKED", "невдалих спроб"],
  ["INVALID_OTP", "не підходить"],
  ["OTP_EXPIRED", "минув"],
  ["TOO_MANY_ATTEMPTS", "Забагато"],
])("explains %s and clears the field", async (code, copy) => {
  const result = await begin();
  verify.mockResolvedValueOnce({ error: { code, status: 400 } });
  await act(() => result.current.enterCode("123456"));
  expect(result.current.error).toContain(copy);
  expect(result.current.code).toBe("");
});

it("keeps the address editable when offline", async () => {
  send.mockRejectedValueOnce(new Error());
  const result = await begin();
  expect(result.current.state.step).toBe("email");
  expect(result.current.error).toContain("інтернет");
  expect(result.current.busy).toBeNull();
});

it("saves a trimmed, nonempty name", async () => {
  const { result } = renderHook(useNameForm);
  act(() => result.current.save());
  expect(updateUser).not.toHaveBeenCalled();
  act(() => result.current.setName(" Оля "));
  await act(async () => {
    await result.current.save();
  });
  expect(updateUser).toHaveBeenCalledExactlyOnceWith({ name: "Оля" });
});

it("returns focus to the empty code field after a failed verification", async () => {
  const focus = vi.fn();
  const result = await begin(focus);
  verify.mockResolvedValueOnce({ error: { code: "INVALID_OTP", status: 400 } });
  await act(() => result.current.enterCode("123456"));
  expect(result.current.busy).toBeNull();
  expect(result.current.code).toBe("");
  expect(focus).toHaveBeenCalledOnce();
  await act(() => result.current.enterCode("654321"));
  expect(result.current.verified).toBe(true);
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
