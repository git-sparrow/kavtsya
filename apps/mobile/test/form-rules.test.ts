import { expect, it } from "vitest";
import { cafeNameError, campaignError, codeError } from "@/features/form/rules";
import { rewardParamError } from "@/features/loyalty/reward";
import { clampThreshold } from "@/features/loyalty/program";

it("requires a Café name and accepts up to 80 characters", () => {
  expect(cafeNameError("   ")).toBe("Введи назву кав'ярні.");
  expect(cafeNameError("а".repeat(80))).toBeUndefined();
  expect(cafeNameError("а".repeat(81))).toBe("Назва — до 80 символів.");
});
it.each(["member", "poster"] as const)(
  "checks the normalized %s code",
  (kind) => {
    expect(codeError("", kind)).toBe(
      kind === "member" ? "Введи код гостя." : "Введи код з постера.",
    );
    expect(codeError("k7q4-m2zx", kind)).toBeUndefined();
    for (const code of ["K7Q4-M2Z", "K7Q4-M2ZXX", "K7Q4-M2ZU"]) {
      expect(codeError(code, kind)).toBe(
        "Код — 8 літер і цифр, наприклад K7Q4-M2ZX",
      );
    }
  },
);
it("checks the fixed discount in whole hryvnias", () => {
  const check = (v: string) => rewardParamError("fixed_discount", v);
  expect(check("")).toBe("Введи знижку.");
  expect(check("0")).toBe("Знижка має бути більшою за 0 ₴.");
  expect(check("1")).toBeUndefined();
  expect(check("1.5")).toBeTruthy();
  expect(check("100000")).toBeUndefined();
  expect(check("100001")).toBeTruthy();
});
it("accepts 1–100 percent inclusive", () => {
  const check = (v: string) => rewardParamError("percent_discount", v);
  expect(check("")).toBe("Введи знижку.");
  expect(check("0")).toBe("Знижка — від 1 до 100 %.");
  expect(check("1")).toBeUndefined();
  expect(check("100")).toBeUndefined();
  expect(check("101")).toBe("Знижка — від 1 до 100 %.");
});
it("accepts a named drink up to 80 characters", () => {
  const check = (v: string) => rewardParamError("free_specific_drink", v);
  expect(check("  ")).toBe("Введи назву напою.");
  expect(check("а".repeat(80))).toBeUndefined();
  expect(check("а".repeat(81))).toBe("Назва напою — до 80 символів.");
});
it("stops the threshold stepper at the shared upper bound", () => {
  expect(clampThreshold(999, 1)).toBe(1000);
  expect(clampThreshold(1000, 1)).toBe(1000);
});
it("requires a message up to 200 characters", () => {
  expect(campaignError("")).toBe("Напиши повідомлення.");
  expect(campaignError("   ")).toBe("Напиши повідомлення.");
  expect(campaignError("а".repeat(200))).toBeUndefined();
  expect(campaignError("а".repeat(201))).toBe(
    "Повідомлення — до 200 символів.",
  );
});
