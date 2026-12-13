import { SIGN_IN_RESEND_SECONDS } from "@kavtsya/shared";
import { type RefObject, useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";

import { signOut } from "./sign-out";
import {
  REQUEST_FAILED,
  TOO_MANY_ATTEMPTS,
  socialFailure,
  submitSocialSignIn,
  type Provider,
  type SignInFailure,
  type SignInState,
  type SocialAttempt,
} from "./social-sign-in";
import { authorizeSocialSignIn } from "./social-sign-in-native";

type Action = "send" | "verify" | "save" | "signOut";

const OFFLINE = "Перевір з’єднання з інтернетом і спробуй ще раз.";

function message(action: Action, error: SignInFailure) {
  if (error.code === "SIGN_IN_ADDRESS_LOCKED")
    return "Забагато невдалих спроб для цієї адреси. Спробуй пізніше.";
  if (error.code === "SIGN_IN_HOURLY_LIMIT")
    return "На цю адресу вже надіслали 5 кодів за годину. Спробуй пізніше.";
  if (error.status === 429 || error.code === "TOO_MANY_ATTEMPTS")
    return TOO_MANY_ATTEMPTS;
  if (error.code === "OTP_EXPIRED")
    return "Час дії коду минув. Запроси новий код.";
  if (error.code === "INVALID_OTP")
    return "Код не підходить. Перевір цифри або запроси новий код.";
  if (action === "send" && error.status === 400) return "Перевір адресу email.";
  return REQUEST_FAILED;
}

function useSubmission<State>(initial: State) {
  const [state, setState] = useState(initial);
  const inFlight = useRef(false);

  async function run(
    pending: State,
    request: () => Promise<State>,
    onException: () => State,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setState(pending);
    try {
      setState(await request());
    } catch {
      setState(onException());
    } finally {
      inFlight.current = false;
    }
  }

  return { state, setState, run, isSubmitting: () => inFlight.current };
}

export function useSignInForm(codeInput: RefObject<{ focus(): void } | null>) {
  const { state, setState, run, isSubmitting } = useSubmission<SignInState>({
    step: "email",
  });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [seconds, setSeconds] = useState(0);
  const resendAt = state.step === "code" ? state.resendAt : 0;

  useEffect(() => {
    if (state.step === "code" && state.error && !state.busy)
      codeInput.current?.focus();
  }, [codeInput, state]);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  function send() {
    if (isSubmitting() || (state.step !== "email" && state.step !== "code"))
      return;
    if (state.step === "code" && seconds > 0) return;
    const address = state.step === "email" ? email.trim() : state.email;
    const failure = (error: string): SignInState => ({
      ...state,
      busy: undefined,
      error,
    });
    if (!address) return setState(failure("Введи email."));

    return run(
      { ...state, busy: "send", error: undefined },
      async () => {
        const { error } = await authClient.emailOtp.sendVerificationOtp({
          email: address,
          type: "sign-in",
        });
        if (error) return failure(message("send", error));
        setCode("");
        setSeconds(SIGN_IN_RESEND_SECONDS);
        return {
          step: "code",
          email: address,
          resendAt: Date.now() + SIGN_IN_RESEND_SECONDS * 1000,
        };
      },
      () => failure(OFFLINE),
    );
  }

  function enterCode(value: string) {
    if (state.step !== "code" || isSubmitting()) return;
    const otp = value.replace(/\D/g, "").slice(0, 6);
    setCode(otp);
    if (otp.length !== 6) {
      if (state.error) setState({ ...state, error: undefined });
      return;
    }
    const failure = (error: string): SignInState => {
      setCode("");
      return { ...state, busy: undefined, error };
    };
    return run(
      { ...state, busy: "verify", error: undefined },
      async () => {
        const { error } = await authClient.signIn.emailOtp({
          email: state.email,
          otp,
        });
        return error
          ? failure(message("verify", error))
          : { step: "verified", method: "email" };
      },
      () => failure(OFFLINE),
    );
  }

  function changeEmail() {
    if (isSubmitting()) return;
    if (state.step !== "code" && state.step !== "confirmation") return;
    setState({ step: "email" });
    setCode("");
  }

  function signInSocial(attempt: SocialAttempt) {
    return run(
      { step: "social", ...attempt },
      () =>
        submitSocialSignIn(
          attempt,
          authorizeSocialSignIn,
          authClient.signIn.social,
        ),
      () => socialFailure(attempt),
    );
  }

  function startSocial(provider: Provider) {
    if (state.step === "email") return signInSocial({ provider });
  }

  function confirmHiddenEmail() {
    if (state.step === "confirmation")
      return signInSocial({ provider: "apple", credential: state.credential });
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
    startSocial,
    confirmHiddenEmail,
  };
}

export function useNameForm() {
  const [name, setName] = useState("");
  const { state, setState, run, isSubmitting } = useSubmission<{
    busy?: "save" | "signOut";
    error?: string;
  }>({});

  function submit(
    action: "save" | "signOut",
    request: () => Promise<{ error: SignInFailure | null }>,
  ) {
    return run(
      { busy: action },
      async () => {
        const { error } = await request();
        return error ? { error: message(action, error) } : {};
      },
      () => ({ error: OFFLINE }),
    );
  }

  function save() {
    if (isSubmitting()) return;
    if (!name.trim()) return setState({ error: "Введи своє ім’я." });
    return submit("save", () => authClient.updateUser({ name: name.trim() }));
  }
  function leave() {
    return submit("signOut", async () => {
      await signOut();
      return { error: null };
    });
  }
  return { name, setName, ...state, save, leave };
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
