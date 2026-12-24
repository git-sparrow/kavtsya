import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { defineConfig, type Plugin } from "vitest/config";

// The app ships compiled by the React Compiler (`reactCompiler` in app.json), and
// some bugs exist only in compiled code (#629). Both packages are resolved through
// Expo, so tests use the compiler version the app is built with.
function reactCompiler(): Plugin {
  const fromExpo = createRequire(
    createRequire(import.meta.url).resolve("expo/package.json"),
  );
  const fromPreset = createRequire(fromExpo.resolve("babel-preset-expo"));
  const babel = fromPreset("@babel/core");
  const compiler = fromPreset.resolve("babel-plugin-react-compiler");
  const src = fileURLToPath(new URL("./src/", import.meta.url));
  return {
    name: "react-compiler",
    enforce: "pre",
    async transform(code, id) {
      if (!id.startsWith(src) || !/\.tsx?$/.test(id)) return;
      const result = await babel.transformAsync(code, {
        filename: id,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [compiler],
      });
      return { code: result.code, map: result.map };
    },
  };
}

// Unit tests for pure logic (`lib/`, and the copy/derivation modules under
// `features/`), plus the hooks — all in Node, with no DOM anywhere. Hooks render
// through `test/support/render-hook.tsx`, which builds an in-memory tree instead
// of DOM nodes (#53), so no jsdom environment and no react-dom are involved.
// Anything rendering React Native itself stays out of here entirely; on-device
// checks go through Argent instead (docs/argent-howto.md).
export default defineConfig({
  plugins: [reactCompiler()],
  // Mirror the app's `@/*` → `src/*` path alias (tsconfig.json) so a tested
  // module imports its neighbours the same way the app does.
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  // `__DEV__` is not a variable at runtime — the bundler substitutes it, `true`
  // in a dev bundle and `false` in a release one, and Node defines nothing. Code
  // guarding developer-only diagnostics behind it (`warnOnRunawayReloads` in
  // `use-api-resource.ts`) would throw a ReferenceError here without this, so
  // tests run the same substitution a dev bundle does — which is where those
  // diagnostics are meant to fire.
  define: { __DEV__: "true" },
  test: {
    environment: "node",
    server: {
      deps: {
        // Externalized packages import Expo native modules with node's own
        // loader, bypassing vi.mock — inline this one so its imports hit the
        // test's mock registry.
        inline: [/@better-auth\/expo/],
      },
    },
  },
});
