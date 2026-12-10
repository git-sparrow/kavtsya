import { useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";

// Android emits only the `did` events; iOS's `will` events land in the same
// frame as KeyboardAvoidingView's padding change. One app-wide subscription
// lets a Screen mounting mid-animation read the last event already seen.
// The `did` events also correct the seed if the store missed a `will` event.

let visible = Keyboard.isVisible();
const subscribers = new Set<() => void>();

function setVisible(next: boolean) {
  visible = next;
  for (const notify of subscribers) notify();
}

// These listeners live for the app's lifetime. In development, Fast Refresh
// can re-evaluate this module and leave the old listeners until a full reload.
if (Platform.OS === "ios") {
  Keyboard.addListener("keyboardWillShow", () => setVisible(true));
  Keyboard.addListener("keyboardWillHide", () => setVisible(false));
}
Keyboard.addListener("keyboardDidShow", () => setVisible(true));
Keyboard.addListener("keyboardDidHide", () => setVisible(false));

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

export function useKeyboardVisible(): boolean {
  return useSyncExternalStore(subscribe, () => visible);
}
