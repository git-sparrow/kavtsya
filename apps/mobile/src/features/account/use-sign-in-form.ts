import {
  PERSON_NAME_MAX_LENGTH,
  personNameSchema,
  SIGN_IN_CODE_LENGTH,
  SIGN_IN_RESEND_SECONDS,
} from "@kavtsya/shared";
import { useEffect, useRef, useState } from "react";

import { formMessage } from "@/features/form/form-state";
import { useForm } from "@/features/form/use-form";
import { announce } from "@/lib/announce";
import { authClient } from "@/lib/auth-client";

import { signOut } from "./sign-out";
import {
  failureMessage,
  submitSocialSignIn,
  type SignInAction,
  type SignInFailure,
  type SignInState,
  waitMessage,
} from "./social-sign-in";
import { type Provider } from "./social-sign-in-native";

function useSubmission<State>(initial: State) {
  const [state, setState] = useState(initial);
  const inFlight = useRef<State | null>(null);

  async function run(
    pending: State,
    request: () => Promise<State>,
    onException?: () => State,
  ) {
    if (inFlight.current) return;
    inFlight.current = pending;
    setState(pending);
    try {
      setState(await request());
    } catch (error) {
      if (!onException) throw error;
      setState(onException());
    } finally {
      inFlight.current = null;
    }
  }

  return {
    state,
    setState,
    run,
    isSubmitting: () => !!inFlight.current,
    /** The pending state of the running request, before React renders it. */
    running: () => inFlight.current,
  };
}

const RESEND_TICK_MS = 1000;

export function useSignInForm() {
  const { state, setState, run, isSubmitting, running } =
    useSubmission<SignInState>({ step: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [lastAction, setLastAction] = useState<SignInAction>();
  const [resendMs, setResendMs] = useState(0);
  const seconds = Math.ceil(resendMs / 1000);
  const counting = resendMs > 0;

  const form = useForm<"email" | "code">({
    values: { email, code },
    labels: { email: "Email", code: "Код із листа" },
    rules: { email: (value) => (value.trim() ? undefined : "Введи email.") },
  });

  // The wall clock also covers time in the background, where timers stop. If it
  // is moved back, the tick length stands in for the elapsed time.
  useEffect(() => {
    if (!counting) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const elapsed = now < last ? RESEND_TICK_MS : now - last;
      last = now;
      setResendMs((ms) => Math.max(0, ms - elapsed));
    }, RESEND_TICK_MS);
    return () => clearInterval(timer);
  }, [counting]);

  // While one sign-in runs, a press on another says what runs and starts
  // nothing; a press on the running one does nothing (spec §4).
  function inert(action: SignInAction) {
    const pending = running();
    if (!pending) return false;
    if (pending.step === "email" && pending.busy && pending.busy !== action)
      announce(waitMessage(pending.busy));
    return true;
  }

  function send() {
    if (inert("send") || (state.step !== "email" && state.step !== "code"))
      return;
    if (counting) return;
    const address = state.step === "email" ? email.trim() : state.email;
    setLastAction("send");
    return form.submit(async () => {
      let refusal: SignInFailure | undefined;
      let sent = false;
      await run(
        { ...state, busy: "send" },
        async () => {
          const { error } = await authClient.emailOtp.sendVerificationOtp({
            email: address,
            type: "sign-in",
          });
          if (error) {
            refusal = error;
            return state;
          }
          sent = true;
          setCode("");
          setResendMs(SIGN_IN_RESEND_SECONDS * 1000);
          return { step: "code", email: address };
        },
        () => state,
      );
      if (sent) return { ok: true };
      const message = failureMessage("send", refusal);
      if (
        state.step === "email" &&
        refusal?.status === 400 &&
        ![
          "SIGN_IN_ADDRESS_LOCKED",
          "SIGN_IN_HOURLY_LIMIT",
          "TOO_MANY_ATTEMPTS",
        ].includes(refusal.code ?? "")
      )
        return { field: "email", error: message };
      return { form: formMessage(message) };
    });
  }

  function enterCode(value: string) {
    if (state.step !== "code" || isSubmitting()) return;
    const otp = value.replace(/\D/g, "").slice(0, SIGN_IN_CODE_LENGTH);
    setCode(otp);
    if (otp.length !== SIGN_IN_CODE_LENGTH) return;
    form.start();
    function failure(error?: SignInFailure) {
      const message = failureMessage("verify", error);
      if (error?.code === "INVALID_OTP" || error?.code === "OTP_EXPIRED") {
        form.apply({ field: "code", error: message, selectAll: true });
      } else form.apply({ form: formMessage(message) });
      return state;
    }
    return run(
      { ...state, busy: "verify" },
      async () => {
        const { error } = await authClient.signIn.emailOtp({
          email: state.email,
          otp,
        });
        if (error) return failure(error);
        form.apply({ ok: true });
        return { step: "verified", method: "email" };
      },
      failure,
    );
  }

  function changeEmail() {
    if (isSubmitting()) return;
    if (state.step !== "code" && state.step !== "confirmation") return;
    form.apply({ ok: true });
    setState({ step: "email" });
    setCode("");
    setResendMs(0);
  }

  function social(provider: Provider) {
    if (
      inert(provider) ||
      (state.step !== "email" && state.step !== "confirmation")
    )
      return;
    const confirmation = state.step === "confirmation" ? state : undefined;
    setLastAction(provider);
    form.start();
    return run(
      confirmation
        ? { ...confirmation, busy: true }
        : { step: "email", busy: provider },
      async () => {
        const next = await submitSocialSignIn(provider, confirmation);
        if (next.step === "email" || next.step === "confirmation") {
          const { error, ...step } = next;
          if (error) form.apply({ form: error });
          else if (next.step !== state.step) form.apply({ ok: true });
          return step;
        }
        form.apply({ ok: true });
        return next;
      },
    );
  }

  return {
    state,
    email: form.field("email", setEmail),
    code: form.field("code", enterCode),
    formError: form.formError,
    /** The action whose strip shows, so it sits above that action (spec §5). */
    failedAction: form.formError ? lastAction : undefined,
    seconds,
    send,
    changeEmail,
    startSocial: social,
    confirmHiddenEmail: () => social("apple"),
  };
}

export function personNameError(value: string) {
  if (!value.trim()) return "Введи своє ім’я.";
  if (!personNameSchema.safeParse(value).success)
    return `Ім’я має бути одним рядком до ${PERSON_NAME_MAX_LENGTH} символів.`;
}

export function useNameForm() {
  const [name, setName] = useState("");
  const form = useForm({
    values: { name },
    labels: { name: "Ім’я" },
    rules: { name: personNameError },
  });
  const { state, run, isSubmitting } = useSubmission<{
    busy?: "save" | "signOut";
  }>({});
  function save() {
    if (isSubmitting()) return;
    return form.submit(async () => {
      let failure: string | undefined;
      await run(
        { busy: "save" },
        async () => {
          const { error } = await authClient.updateUser({
            name: personNameSchema.parse(name),
          });
          if (error) failure = failureMessage("save", error);
          return {};
        },
        () => {
          failure = failureMessage("save");
          return {};
        },
      );
      return failure ? { form: formMessage(failure) } : { ok: true };
    });
  }
  function leave() {
    if (isSubmitting()) return;
    form.start();
    return run(
      { busy: "signOut" },
      async () => {
        await signOut();
        form.apply({ ok: true });
        return {};
      },
      () => {
        form.apply({ form: formMessage(failureMessage("signOut")) });
        return {};
      },
    );
  }
  return {
    name: form.field("name", setName),
    busy: state.busy,
    formError: form.formError,
    save,
    leave,
  };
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
