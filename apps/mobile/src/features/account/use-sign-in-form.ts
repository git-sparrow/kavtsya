import {
  PERSON_NAME_MAX_LENGTH,
  personNameSchema,
  SIGN_IN_RESEND_SECONDS,
} from "@kavtsya/shared";
import { type RefObject, useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";

import { signOut } from "./sign-out";
import {
  failureMessage,
  submitSocialSignIn,
  type SignInFailure,
  type SignInState,
} from "./social-sign-in";
import { type Provider } from "./social-sign-in-native";

function useSubmission<State>(initial: State) {
  const [state, setState] = useState(initial);
  const inFlight = useRef(false);

  async function run(
    pending: State,
    request: () => Promise<State>,
    onException?: () => State,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setState(pending);
    try {
      setState(await request());
    } catch (error) {
      if (!onException) throw error;
      setState(onException());
    } finally {
      inFlight.current = false;
    }
  }

  return { state, setState, run, isSubmitting: () => inFlight.current };
}

function remainingSeconds(resendAt: number) {
  return Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
}

export function useSignInForm(codeInput: RefObject<{ focus(): void } | null>) {
  const { state, setState, run, isSubmitting } = useSubmission<SignInState>({
    step: "email",
  });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [, setClock] = useState(0);
  const resendAt = state.step === "code" ? state.resendAt : 0;
  const seconds = remainingSeconds(resendAt);

  useEffect(() => {
    if (state.step === "code" && state.error && !state.busy)
      codeInput.current?.focus();
  }, [codeInput, state]);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setInterval(() => {
      setClock(Date.now());
      if (!remainingSeconds(resendAt)) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  function send() {
    if (isSubmitting() || (state.step !== "email" && state.step !== "code"))
      return;
    if (state.step === "code" && remainingSeconds(state.resendAt) > 0) return;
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
        if (error) return failure(failureMessage("send", error));
        setCode("");
        return {
          step: "code",
          email: address,
          resendAt: Date.now() + SIGN_IN_RESEND_SECONDS * 1000,
        };
      },
      () => failure(failureMessage("send")),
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
    const failure = (error: string): SignInState => ({
      ...state,
      busy: undefined,
      error,
    });
    return run(
      { ...state, busy: "verify", error: undefined },
      async () => {
        try {
          const { error } = await authClient.signIn.emailOtp({
            email: state.email,
            otp,
          });
          return error
            ? failure(failureMessage("verify", error))
            : { step: "verified", method: "email" };
        } finally {
          setCode("");
        }
      },
      () => failure(failureMessage("verify")),
    );
  }

  function changeEmail() {
    if (isSubmitting()) return;
    if (state.step !== "code" && state.step !== "confirmation") return;
    setState({ step: "email" });
    setCode("");
  }

  function startSocial(provider: Provider) {
    if (state.step !== "email") return;
    return run({ step: "email", busy: provider }, () =>
      submitSocialSignIn(provider),
    );
  }

  function confirmHiddenEmail() {
    if (state.step !== "confirmation") return;
    return run({ ...state, busy: true, error: undefined }, () =>
      submitSocialSignIn("apple", state),
    );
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
        return error ? { error: failureMessage(action, error) } : {};
      },
      () => ({ error: failureMessage(action) }),
    );
  }

  function save() {
    if (isSubmitting()) return;
    if (!name.trim()) return setState({ error: "Введи своє ім’я." });
    const parsed = personNameSchema.safeParse(name);
    if (!parsed.success)
      return setState({
        error: `Ім’я має бути одним рядком до ${PERSON_NAME_MAX_LENGTH} символів.`,
      });
    return submit("save", () => authClient.updateUser({ name: parsed.data }));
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
