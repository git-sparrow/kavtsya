import {
  createRef,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  type GestureResponderEvent,
  type TextInput,
} from "react-native";
import { announce } from "@/lib/announce";
import {
  fieldErrorLabel,
  formReducer,
  type Rule,
  type SubmitOutcome,
} from "./form-state";

/** From here iOS treats a touch as a long press and opens the edit menu. */
const LONG_PRESS_MS = 500;

export type FieldGroup = { revealAfterFailedSubmit: () => void };

function controls() {
  return {
    ref: createRef<TextInput>(),
    groupRef: createRef<FieldGroup>(),
  };
}

export function useForm<K extends string>({
  values,
  labels,
  rules,
}: {
  values: Record<K, string>;
  labels: Record<K, string>;
  rules: Partial<Record<K, Rule>>;
}) {
  const [state, dispatch] = useReducer(formReducer<K>, {
    shown: new Set<K>(),
    server: {},
  });
  const [fields] = useState(
    () =>
      Object.fromEntries(
        Object.keys(values).map((key) => [key, controls()]),
      ) as Record<K, ReturnType<typeof controls>>,
  );
  const edited = useRef(new Set<K>());
  const pending = useRef<{ field: K; selectAll?: boolean } | null>(null);
  const refused = useRef(new Set<K>());
  const pressedAt = useRef(0);
  const validate = (k: K, value = values[k]) => rules[k]?.(value);
  function error(k: K) {
    return state.server[k] ?? (state.shown.has(k) ? validate(k) : undefined);
  }

  // Focus only after the native label holds the error, so the move speaks it.
  useLayoutEffect(() => {
    const request = pending.current;
    if (!request) return;
    pending.current = null;
    const k = request.field;
    const { ref, groupRef } = fields[k];
    const label = labels[k];
    const node = ref.current;
    const message = error(k);
    if (!message || !label) return;
    if (node && !node.isFocused()) {
      node.focus();
      AccessibilityInfo.sendAccessibilityEvent(node, "focus");
    } else {
      announce(fieldErrorLabel(label, message));
    }
    if (request.selectAll) selectAll(k);
    groupRef.current?.revealAfterFailedSubmit();
  });

  useLayoutEffect(() => {
    if (!state.formError) return;
    const { title, detail } = state.formError;
    announce(detail ? `${title}. ${detail}` : title);
  }, [state.formError]);

  function selectAll(k: K) {
    fields[k].ref.current?.setSelection(0, values[k].length);
  }

  function reselectRefused(k: K) {
    if (refused.current.has(k)) selectAll(k);
  }

  function field<R>(k: K, setValue: (v: string) => R) {
    const label = labels[k];
    return {
      ...fields[k],
      label,
      value: values[k],
      error: error(k),
      onChangeText(value: string) {
        edited.current.add(k);
        refused.current.delete(k);
        dispatch({ type: "edit", field: k, invalid: !!validate(k, value) });
        return setValue(value);
      },
      // The reveal may have closed the keyboard and dropped the selection.
      onFocus: () => reselectRefused(k),
      // A tap in the focused field drops the selection, and a full field then
      // takes no new character. After a long press, selecting would close the
      // edit menu that holds Paste.
      onPressIn(e: GestureResponderEvent) {
        pressedAt.current = e.nativeEvent.timestamp;
      },
      onPress(e: GestureResponderEvent) {
        if (e.nativeEvent.timestamp - pressedAt.current < LONG_PRESS_MS)
          reselectRefused(k);
      },
      onBlur() {
        const message = validate(k);
        const changed = edited.current.delete(k);
        if (changed && message && !error(k))
          announce(fieldErrorLabel(label, message));
        dispatch({
          type: "blur",
          field: k,
          edited: changed,
          invalid: !!message,
        });
      },
    };
  }

  function apply(outcome: SubmitOutcome<K>) {
    if ("ok" in outcome) {
      edited.current.clear();
      refused.current.clear();
    }
    if ("field" in outcome) {
      pending.current = outcome;
      if (outcome.selectAll) refused.current.add(outcome.field);
    }
    dispatch({ type: "result", outcome });
  }

  function start() {
    dispatch({ type: "submitStarted" });
  }
  async function submit(run: () => Promise<SubmitOutcome<K>>) {
    start();
    const invalid = (Object.keys(values) as K[]).filter((k) => validate(k));
    if (invalid.length) {
      pending.current = { field: invalid[0] };
      dispatch({ type: "submitFailed", invalid });
      return;
    }
    apply(await run());
  }
  function resetField(field: K) {
    edited.current.delete(field);
    refused.current.delete(field);
    dispatch({ type: "edit", field, invalid: false });
  }
  return {
    field,
    error,
    resetField,
    formError: state.formError,
    submit,
    apply,
    start,
  };
}
