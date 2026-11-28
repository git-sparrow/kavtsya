import { useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";

// Android emits only the `did` events; iOS's `will` events land in the same
// frame as KeyboardAvoidingView's padding change. One app-wide subscription
// means a Screen mounting mid-animation reads the last event already seen;
// `Keyboard.isVisible()` would answer from the `did` events instead.
const keyboardShow =
  Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
const keyboardHide =
  Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

let visible = Keyboard.isVisible();
const subscribers = new Set<() => void>();

function setVisible(next: boolean) {
  visible = next;
  for (const notify of subscribers) notify();
}

Keyboard.addListener(keyboardShow, () => setVisible(true));
Keyboard.addListener(keyboardHide, () => setVisible(false));

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

export function useKeyboardVisible(): boolean {
  return useSyncExternalStore(subscribe, () => visible);
}
