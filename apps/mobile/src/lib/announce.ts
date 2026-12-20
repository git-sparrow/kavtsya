import { useEffect, useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";

const listeners = new Set<() => void>();
let current = "";
let frame: number | undefined;
function publish(text: string) {
  current = text;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function announce(message: string) {
  if (Platform.OS === "ios") {
    AccessibilityInfo.announceForAccessibilityWithOptions(message, {
      queue: true,
    });
  } else {
    if (frame !== undefined) cancelAnimationFrame(frame);
    publish("");
    frame = requestAnimationFrame(() => {
      frame = undefined;
      publish(message);
    });
  }
}

export function useLiveMessage() {
  return useSyncExternalStore(subscribe, () => current);
}

export function useAnnounce(text?: string) {
  useEffect(() => {
    if (text) announce(text);
  }, [text]);
}
