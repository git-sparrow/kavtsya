import {
  sendCampaignBodySchema,
  createCafeBodySchema,
  normalizeMemberCode,
  isWellFormedMemberCode,
} from "@kavtsya/shared";

export const cafeNameLimit = createCafeBodySchema.shape.name.maxLength!;
export const cafeNameTooLong = `Назва — до ${cafeNameLimit} символів.`;
export function cafeNameError(name: string) {
  if (!name.trim()) return "Введи назву кав'ярні.";
  if (!createCafeBodySchema.safeParse({ name }).success) return cafeNameTooLong;
}

export function codeError(value: string, kind: "poster" | "member") {
  if (!value.trim())
    return kind === "poster" ? "Введи код з постера." : "Введи код гостя.";
  if (!isWellFormedMemberCode(normalizeMemberCode(value)))
    return "Код — 8 літер і цифр, наприклад K7Q4-M2ZX";
}

export const messageLimit = sendCampaignBodySchema.shape.message.maxLength!;
export function campaignError(message: string) {
  if (!message.trim()) return "Напиши повідомлення.";
  if (!sendCampaignBodySchema.safeParse({ message }).success)
    return `Повідомлення — до ${messageLimit} символів.`;
}
