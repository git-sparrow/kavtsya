import { expect, it } from "vitest";

import * as generated from "../src/features/account/provider-logos.generated";
import { readLogos } from "../scripts/build-provider-logos.mjs";

// Apple's and Google's logo files ship unmodified (social-sign-in-spec §2.2):
// the module the app draws must hold each file byte for byte, and nothing else.
it("embeds every logo file exactly as shipped", () => {
  const files = Object.fromEntries(
    readLogos().map(({ name, xml }) => [name, xml]),
  );
  expect({ ...generated }).toEqual(files);
});
