/**
 * The single leading letter an `Avatar` shows, uppercased — «Олена» → «О»,
 * «bogdan» → «B», «'Ян» → «Я». A name with no letter yields an empty string (the
 * avatar then renders its plain circle, and the visible name text carries
 * identity for assistive tech either way).
 */
export function initial(name: string): string {
  const letter = /\p{L}/u.exec(name)?.[0] ?? "";
  // Some letters uppercase to several («ß» → «SS»); keep the circle to one.
  return Array.from(letter.toUpperCase())[0] ?? "";
}
