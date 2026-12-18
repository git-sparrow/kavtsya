import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { it } from "node:test";

const flows = path.resolve(import.meta.dirname, "../../apps/mobile/.maestro");

// On iOS 26.5 Maestro's hideKeyboard can land a tap on the screen's bottom
// button: it registered a café and signed an account out mid-flow (#576).
// Close the keyboard with `pressKey: Enter` instead.
it("no Maestro flow uses hideKeyboard", () => {
  const offenders = readdirSync(flows, { recursive: true })
    .filter((file) => file.endsWith(".yaml"))
    .filter((file) =>
      /^\s*-\s*hideKeyboard\b/m.test(
        readFileSync(path.join(flows, file), "utf8"),
      ),
    );
  assert.deepEqual(offenders, []);
});
