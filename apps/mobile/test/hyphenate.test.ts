import { describe, expect, it } from "vitest";

import { hyphenate, SOFT_HYPHEN } from "@/lib/hyphenate";

const parts = (text: string, maxLetters = 0) =>
  hyphenate(text, maxLetters).replaceAll(SOFT_HYPHEN, "·");

describe("hyphenate", () => {
  it.each([
    ["Налаштування", "На·лаш·ту·ван·ня"],
    ["Зареєструвати", "За·ре·єст·ру·ва·ти"],
    ["Приєднатися", "При·єд·на·ти·ся"],
    ["Кавоваром", "Ка·во·ва·ром"],
    ["Програма", "Про·гра·ма"],
    ["КАВОВАР", "КА·ВО·ВАР"],
  ])("breaks %s between syllables", (word, expected) => {
    expect(parts(word)).toBe(expected);
  });

  it.each([
    ["кільце", "кіль·це"],
    ["кольору", "ко·льо·ру"],
    ["майже", "май·же"],
    ["район", "ра·йон"],
    ["зйомка", "зйом·ка"],
    ["кав'ярня", "кав'·яр·ня"],
    ["кав’ярня", "кав’·яр·ня"],
    ["ходжу", "хо·джу"],
    ["дзеркало", "дзер·ка·ло"],
  ])(
    "never splits %s before ь, й or an apostrophe, or inside дж/дз",
    (w, e) => {
      expect(parts(w)).toBe(e);
    },
  );

  it.each([
    ["Олекса\u0301ндра", "Олек·са\u0301нд·ра"],
    ["Несподі\u0301ванка", "Нес·по·ді\u0301·ван·ка"],
    ["Спра\u0301вжня", "Спра\u0301·в·ж·ня"],
  ])("keeps the stress mark in %s with its vowel", (w, e) => {
    expect(parts(w)).toBe(e);
  });

  it("hyphenates a word whose ї or й is a letter plus a combining mark", () => {
    const word = "Безкофеїновий";
    expect(parts(word.normalize("NFD"))).toBe(parts(word));
    expect(parts(word)).toContain("·");
  });

  it("hyphenates each word joined by a slash", () => {
    expect(parts("Американо/Капучино")).toBe("Аме·ри·ка·но/Ка·пу·чи·но");
  });

  // iOS shows «Справж / ня» with no hyphen when «Справж-» is too wide.
  it.each([
    ["Справжня", "Спра·в·ж·ня"],
    ["Прийшли", "Прий·ш·ли"],
    ["Скриньку", "Скри·нь·ку"],
    ["Знайомство", "Зна·йомст·во"],
  ])("offers earlier breaks when the first part of %s is long", (w, e) => {
    expect(parts(w)).toBe(e);
  });

  it("leaves no single letter and no part without a vowel", () => {
    for (const word of ["Аналітика", "об'єднання", "мрія", "з'явиться", "Ія"])
      for (const part of parts(word).split("·")) {
        expect(part.replace(/['’]/g, "").length).toBeGreaterThanOrEqual(2);
        expect(part).toMatch(/[аеєиіїоуюя]/i);
      }
  });

  it.each([
    "KAVA-2026",
    "demo.customer@kavtsya.test",
    "пошта@приклад.укр",
    "https://kavtsya.com/privacy/",
    "kavtsya.com",
    "/меню/Капучино",
    "https://localhost/винагороди",
    "Київський.укр".normalize("NFD"),
    "₴390/міс",
    "30-денний",
    "Telegram",
    "Kавовар",
    "Кавця",
    "Кавцю",
  ])("leaves %s alone", (text) => {
    expect(hyphenate(text, 0)).toBe(text);
  });

  it("marks only words longer than the limit and keeps the rest of the text", () => {
    expect(parts("«Нова програма»,\n лояльності з\u00A0Pro", 8)).toBe(
      "«Нова програма»,\n ло·яль·нос·ті з\u00A0Pro",
    );
  });
});
