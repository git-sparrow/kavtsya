export type FormError = { title: string; detail?: string };
export type Rule = (value: string) => string | undefined;
export type SubmitOutcome<K extends string> =
  | { ok: true }
  | { field: K; error: string; selectAll?: boolean }
  | { form: FormError };

export type FormState<K extends string> = {
  shown: ReadonlySet<K>;
  server: Partial<Record<K, string>>;
  formError?: FormError;
};

type Event<K extends string> =
  | { type: "edit"; field: K; invalid: boolean }
  | { type: "blur"; field: K; edited: boolean; invalid: boolean }
  | { type: "submitStarted" }
  | { type: "submitFailed"; invalid: K[] }
  | { type: "result"; outcome: SubmitOutcome<K> };

export function formReducer<K extends string>(
  state: FormState<K>,
  event: Event<K>,
): FormState<K> {
  switch (event.type) {
    case "edit": {
      const server = { ...state.server };
      delete server[event.field];
      const shown = new Set(state.shown);
      if (!event.invalid) shown.delete(event.field);
      return { ...state, server, shown };
    }
    case "blur":
      return event.edited && event.invalid
        ? { ...state, shown: new Set(state.shown).add(event.field) }
        : state;
    case "submitStarted":
      return { ...state, formError: undefined };
    case "submitFailed":
      return { ...state, shown: new Set(event.invalid) };
    case "result": {
      const { outcome } = event;
      if ("ok" in outcome) return { shown: new Set(), server: {} };
      if ("form" in outcome)
        return { shown: new Set(), server: {}, formError: outcome.form };
      return {
        ...state,
        server: { ...state.server, [outcome.field]: outcome.error },
      };
    }
  }
}

export function fieldErrorLabel(label: string, error: string) {
  return `${label}. Помилка: ${error}`;
}

export const connectionDetail = "Перевір з'єднання й спробуй ще раз.";

export function formMessage(message: string): FormError {
  const [title, ...detail] = message.split(". ");
  return {
    title: title.replace(/\.$/, ""),
    detail:
      detail.join(". ") ||
      (title.startsWith("Не вдалося") ? connectionDetail : undefined),
  };
}
