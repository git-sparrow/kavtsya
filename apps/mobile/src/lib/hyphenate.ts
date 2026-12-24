export const SOFT_HYPHEN = "\u00AD";

/** Codes, emails, URLs and file names: copied or dictated exactly, so never split. */
const LITERAL = /[\d@\\_]|^\/|:\/\/|\p{L}\.\p{L}/u;
const CYRILLIC_WORD =
  /(?<![\p{L}\p{M}])\p{Script=Cyrillic}[\p{Script=Cyrillic}'’ʼ\u0301]*(?![\p{L}\p{M}])/gu;
/** The brand stays whole in every case form. */
const BRAND = /^кавц(?:я|і|ю|ею|е)$/iu;
const VOWEL = /[аеєиіїоуюяёыэ]/iu;
/** What moves to the next line together: a consonant with the signs that follow it. */
const CONSONANT = /(?:дж|дз|[^аеєиіїоуюяёыэ'’ʼьъ])[ьъ'’ʼ]*/giu;

const STRESS_MARK = "\u0301";

const letterCount = (part: string) => part.replace(/['’ʼ\u0301]/g, "").length;

/** Reads as one onset: «про·грама», not «прог·рама». */
const ONSET_PAIR = /^[бгґкпф][рл]/iu;

/** A first part this long may fill a line and leave no room for its hyphen. */
const LONG_FIRST_PART = 5;

/**
 * Where the consonants between two vowels may split, as how many letters stay
 * on the first line, best split last. The last consonant leads the next line,
 * or the last onset; й leads only a vowel («ра·йон», «май·же»), and an
 * apostrophe ends the line it is on («кав'·ярня»).
 * Rules: https://ctan.csail.mit.edu/language/ukrainian/ukrhyph/rules60.pdf
 */
function consonantBreaks(cluster: string): number[] {
  const units = cluster.match(CONSONANT) ?? [];
  if (units.length === 0 || /['’ʼ]$/.test(cluster)) return [cluster.length];
  const last = units.length - 1;
  const onset = last > 0 && ONSET_PAIR.test(units[last - 1] + units[last]);
  return units
    .slice(0, onset ? last : units.length)
    .flatMap((unit, lead) =>
      lead < last && /^й/i.test(unit)
        ? []
        : [units.slice(0, lead).join("").length],
    );
}

function hyphenateWord(word: string): string {
  const nuclei = [...word].flatMap((c, i) => (VOWEL.test(c) ? [i] : []));
  const breaks: number[] = [];
  for (let n = 1; n < nuclei.length; n++) {
    const nucleus = nuclei[n - 1];
    const after = nucleus + (word[nucleus + 1] === STRESS_MARK ? 2 : 1);
    const from = breaks.at(-1) ?? 0;
    const allowed = consonantBreaks(word.slice(after, nuclei[n]))
      .map((kept) => after + kept)
      .filter(
        (at) =>
          letterCount(word.slice(from, at)) >= 2 &&
          letterCount(word.slice(at)) >= 2,
      );
    const best = allowed.at(-1);
    if (best === undefined) continue;
    const long =
      from === 0 && letterCount(word.slice(0, best)) >= LONG_FIRST_PART;
    breaks.push(...(long ? allowed : [best]));
  }
  return [0, ...breaks]
    .map((at, i) => word.slice(at, breaks[i]))
    .join(SOFT_HYPHEN);
}

/**
 * Marks where Ukrainian words longer than `maxLetters` may break, with soft
 * hyphens: invisible until a line ends on one. A break leaves a vowel and at
 * least two letters on each side. iOS 26.5 drops the hyphen when a word's first
 * part fits its line and the hyphen does not, so a long first part also gets its
 * earlier breaks: then iOS steps back to one of them.
 */
export function hyphenate(text: string, maxLetters: number): string {
  return text.replace(/\S+/g, (token) => {
    const composed = token.normalize("NFC");
    if (LITERAL.test(composed)) return token;
    return composed.replace(CYRILLIC_WORD, (word) =>
      letterCount(word) > maxLetters && !BRAND.test(word)
        ? hyphenateWord(word)
        : word,
    );
  });
}
