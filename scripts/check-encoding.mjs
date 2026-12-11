// Fails on text a byte-level rewrite corrupted: UTF-8 Cyrillic re-read as
// Latin-1 turns each letter into U+00D0 or U+00D1 plus a U+0080-U+00BF
// character, and a broken byte sequence into U+FFFD. This file and its test
// spell those characters as escapes so the check passes on itself.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

const MISDECODED = /[\xD0\xD1][\x80-\xBF]|\u{FFFD}/u;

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
  // New files count too: a check that skips them passes until the commit lands.
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8" },
  )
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
