import { expect, test } from "vitest";

import { CardGround, ThemeProvider, useTheme } from "../src/theme/theme";
import { tokens } from "../src/theme/theme.generated";
import { renderHook } from "./support/render-hook";

test.each(["light", "dark"] as const)(
  "quiet text takes the card level only on a card in %s",
  (theme) => {
    const palette = tokens[theme];
    const quiet = (onCard: boolean) => {
      const { c } = renderHook(() => useTheme(), {
        wrapper: ({ children }) => (
          <ThemeProvider theme={theme}>
            {onCard ? <CardGround>{children}</CardGround> : children}
          </ThemeProvider>
        ),
      }).result.current;
      return [c["text-secondary"], c["text-muted"]];
    };
    expect(quiet(false)).toEqual([
      palette["text-secondary"],
      palette["text-muted"],
    ]);
    expect(quiet(true)).toEqual([
      palette["card-text-secondary"],
      palette["card-text-muted"],
    ]);
  },
);
