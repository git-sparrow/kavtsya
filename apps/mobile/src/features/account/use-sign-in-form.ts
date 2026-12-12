import { SIGN_IN_RESEND_SECONDS } from "@kavtsya/shared";
import { type RefObject, useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";

import { signOut } from "./sign-out";

type Step = { step: "email" } | { step: "code"; email: string };
type Action = "send" | "verify" | "save" | "signOut";
type Failure = { status: number; code?: string | undefined };

function message(action: Action, error: Failure) {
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
  if (action === "send" && error.status === 400) return "Перевір адресу email.";
  return "Не вдалося виконати запит. Перевір з’єднання й спробуй ще раз.";
}

function useSubmission() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const inFlight = useRef(false);
  async function run(
    action: Action,
    request: () => Promise<{ error: Failure | null }>,
    success?: () => void,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setBusy(action);
    try {
      const { error } = await request();
      if (error) setError(message(action, error));
      else success?.();
    } catch {
      setError("Перевір з’єднання з інтернетом і спробуй ще раз.");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }
  return { error, setError, busy, run };
}

export function useSignInForm(codeInput: RefObject<{ focus(): void } | null>) {
  const [state, setState] = useState<Step>({ step: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [verified, setVerified] = useState(false);
  const { error, setError, busy, run } = useSubmission();

  useEffect(() => {
    if (error && !busy && state.step === "code") codeInput.current?.focus();
  }, [busy, codeInput, error, state]);

  useEffect(() => {
    if (state.step !== "code") return;
    const until = Date.now() + SIGN_IN_RESEND_SECONDS * 1000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [state]);

  function send() {
    if (state.step === "code" && seconds > 0) return;
    const address = state.step === "email" ? email.trim() : state.email;
    if (!address) return setError("Введи email.");
    return run(
      "send",
      () =>
        authClient.emailOtp.sendVerificationOtp({
          email: address,
          type: "sign-in",
        }),
      () => {
        setCode("");
        setSeconds(SIGN_IN_RESEND_SECONDS);
        setState({ step: "code", email: address });
      },
    );
  }

  async function enterCode(value: string) {
    if (state.step !== "code" || busy || verified) return;
    const otp = value.replace(/\D/g, "").slice(0, 6);
    setCode(otp);
    setError(null);
    if (otp.length !== 6) return;
    await run(
      "verify",
      () => authClient.signIn.emailOtp({ email: state.email, otp }),
      () => setVerified(true),
    );
    setCode("");
  }
  function changeEmail() {
    if (busy) return;
    setState({ step: "email" });
    setCode("");
    setError(null);
  }

  return {
    state,
    email,
    setEmail,
    code,
    enterCode,
    seconds,
    send,
    changeEmail,
    error,
    busy,
    verified,
  };
}

export function useNameForm() {
  const [name, setName] = useState("");
  const { error, setError, busy, run } = useSubmission();
  function save() {
    if (!name.trim()) return setError("Введи своє ім’я.");
    return run("save", () => authClient.updateUser({ name: name.trim() }));
  }
  function leave() {
    return run("signOut", async () => {
      await signOut();
      return { error: null };
    });
  }
  return { name, setName, error, busy, save, leave };
}

export function useSessionRecovery() {
  const { refetch } = authClient.useSession();
  const [canRetry, setCanRetry] = useState(false);
  useEffect(() => {
    if (canRetry) return;
    const timer = setTimeout(() => setCanRetry(true), 5000);
    return () => clearTimeout(timer);
  }, [canRetry]);

  function retry() {
    setCanRetry(false);
    return refetch();
  }
  return { canRetry, retry };
}
