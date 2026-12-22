export const SOFT_HYPHEN = "\u00AD";

/** Codes, emails, URLs and file names: copied or dictated exactly, so never split. */
const LITERAL = /[\d@/\\_]|\p{L}\.\p{L}/u;
const CYRILLIC_WORD =
  /(?<![\p{L}\p{M}])\p{Script=Cyrillic}[\p{Script=Cyrillic}'’ʼ]*(?![\p{L}\p{M}])/gu;
/** The brand stays whole in every case form. */
const BRAND = /^кавц(?:я|і|ю|ею|е)$/iu;
const VOWEL = /[аеєиіїоуюяёыэ]/iu;
/** What moves to the next line together: a consonant with the signs that follow it. */
const CONSONANT = /(?:дж|дз|[^аеєиіїоуюяёыэ'’ʼьъ])[ьъ'’ʼ]*/giu;

const letterCount = (part: string) => part.replace(/['’ʼ]/g, "").length;

/** Reads as one onset: «про·грама», not «прог·рама». */
const ONSET_PAIR = /^[бгґкпф][рл]/iu;

/**
 * How many of the consonants between two vowels stay on the first line, or
 * null when the word may not break there. The last consonant leads the next
 * line; й never does, and an apostrophe ends the line it is on («кав'·ярня»).
 */
function consonantsKept(cluster: string): number | null {
  const units = cluster.match(CONSONANT) ?? [];
  if (units.length === 0 || /['’ʼ]$/.test(cluster)) return cluster.length;
  let lead = units.length - 1;
  while (lead >= 0 && /^й/i.test(units[lead])) lead--;
  if (lead < 0) return null;
  if (lead > 0 && ONSET_PAIR.test(units[lead - 1] + units[lead])) lead--;
  return units.slice(0, lead).join("").length;
}

function hyphenateWord(word: string): string {
  const nuclei = [...word].flatMap((c, i) => (VOWEL.test(c) ? [i] : []));
  const parts: string[] = [];
  let from = 0;
  for (let n = 1; n < nuclei.length; n++) {
    const after = nuclei[n - 1] + 1;
    const kept = consonantsKept(word.slice(after, nuclei[n]));
    if (kept === null) continue;
    const at = after + kept;
    if (letterCount(word.slice(from, at)) < 2) continue;
    if (letterCount(word.slice(at)) < 2) continue;
    parts.push(word.slice(from, at));
    from = at;
  }
  return [...parts, word.slice(from)].join(SOFT_HYPHEN);
}

/**
 * Marks where Ukrainian words longer than `maxLetters` may break, with soft
 * hyphens: invisible until a line ends on one. Every part keeps a vowel and at
 * least two letters.
 */
export function hyphenate(text: string, maxLetters: number): string {
  return text.replace(/\S+/g, (token) =>
    LITERAL.test(token)
      ? token
      : token.replace(CYRILLIC_WORD, (word) =>
          letterCount(word) > maxLetters && !BRAND.test(word)
            ? hyphenateWord(word)
            : word,
        ),
  );
}
