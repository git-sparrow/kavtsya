import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";

export function useAnnounce(text?: string) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}
