import { useEffect, useRef } from "react";
import { View } from "react-native";
import type { FormError } from "@/features/form/form-state";
import { useTheme } from "@/theme";
import { useScreen } from "./screen-context";
import { StatusStrip } from "./status-strip";

export function FormErrorStrip({
  error,
  testID,
}: {
  error?: FormError;
  testID: string;
}) {
  const ref = useRef<View>(null);
  const screen = useScreen();
  const t = useTheme();
  useEffect(() => {
    if (!error) return;
    screen.reveal(ref);
    return () => screen.forget(ref);
  }, [error, screen]);
  return error ? (
    <View ref={ref} collapsable={false} style={{ marginBottom: t.space[4] }}>
      <StatusStrip {...error} silent intent="danger" testID={testID} />
    </View>
  ) : null;
}
