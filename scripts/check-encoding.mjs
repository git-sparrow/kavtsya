// Fails on text a byte-level rewrite corrupted: UTF-8 Cyrillic re-read as
// Latin-1 turns «з» into «Ð·», and a broken byte sequence into U+FFFD.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

const MISDECODED = /[ÐÑ][\u0080-¿]|�/u;

/** `path:line` for each line of the given text files that holds misdecoded text. */
export function findMisdecoded(files, read = readFileSync) {
  return files.flatMap((file) => {
    const bytes = read(file);
    if (bytes.includes(0)) return []; // binary
    return bytes
      .toString("utf8")
      .split("\n")
      .flatMap((line, index) =>
        MISDECODED.test(line) ? [`${file}:${index + 1}`] : [],
      );
  });
}

if (import.meta.main) {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(
      (file) => file && lstatSync(file, { throwIfNoEntry: false })?.isFile(),
    );
  const hits = findMisdecoded(files);
  if (hits.length > 0) {
    console.error(
      `Misdecoded text (a byte-level edit, such as perl without -CSD, re-encoded UTF-8):\n${hits.join("\n")}`,
    );
    process.exit(1);
  }
}
