import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findMisdecoded } from "./check-encoding.mjs";

const files = {
  "ok.ts": "const copy = «Зернятко»;\nconst sign = ±1;\n",
  "double.ts": "ok\n" + Buffer.from("«Зернятко»", "utf8").toString("latin1"),
  "broken.md": "Ð�\n",
  "image.png": "Ð·",
};
const read = (file) =>
  file === "image.png"
    ? Buffer.concat([Buffer.from([0]), Buffer.from(files[file])])
    : Buffer.from(files[file], "utf8");

describe("findMisdecoded", () => {
  it("reports each corrupted line and skips clean and binary files", () => {
    assert.deepEqual(findMisdecoded(Object.keys(files), read), [
      "double.ts:2",
      "broken.md:1",
    ]);
  });
});
