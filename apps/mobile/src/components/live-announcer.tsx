import { Platform } from "react-native";
import { useLiveMessage } from "@/lib/announce";
import { Text } from "./text";

export function LiveAnnouncer() {
  const message = useLiveMessage();
  return Platform.OS === "android" ? (
    <Text
      accessibilityLiveRegion="polite"
      accessible={false}
      style={{
        position: "absolute",
        width: 1,
        height: 1,
        color: "transparent",
      }}
    >
      {message}
    </Text>
  ) : null;
}
