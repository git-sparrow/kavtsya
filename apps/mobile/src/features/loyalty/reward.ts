import { rewardSchema, type Reward, type RewardType } from "@kavtsya/shared";

/** Reward types that carry a parameter, and the keyboard/hint to collect it. */
export const REWARD_PARAM: Partial<
  Record<RewardType, { label: string; hint: string; numeric: boolean }>
> = {
  free_specific_drink: {
    label: "Напій",
    hint: "Наприклад Капучино",
    numeric: false,
  },
  fixed_discount: {
    label: "Знижка, ₴",
    hint: "Наприклад 30",
    numeric: true,
  },
  percent_discount: {
    label: "Знижка, %",
    hint: "Наприклад 10",
    numeric: true,
  },
};

/** The «₴» / «%» unit shown inline on a discount Reward's config row (3b). */
export function rewardUnit(type: RewardType): string | undefined {
  if (type === "fixed_discount") return "₴";
  if (type === "percent_discount") return "%";
  return undefined;
}

/** The editable param of a Reward as a text-input string ("" when none). */
export function rewardParamValue(reward: Reward | null): string {
  if (!reward) return "";
  if (reward.type === "free_specific_drink") return reward.item;
  if (reward.type === "fixed_discount") return String(reward.amountUah);
  if (reward.type === "percent_discount") return String(reward.percent);
  return "";
}

/** A configured Reward as one display line (balances list, scan confirmation). */
export function rewardLabel(reward: Reward | null): string {
  if (!reward) return "";
  switch (reward.type) {
    case "free_drink":
      return "Безкоштовний напій";
    case "free_specific_drink":
      return `Безкоштовно: ${reward.item}`;
    case "fixed_discount":
      return `Знижка ₴${reward.amountUah}`;
    case "percent_discount":
      return `Знижка ${reward.percent}%`;
  }
}

/** Assemble a Reward from the chosen type + raw param; throws if the param is missing. */
export function buildReward(
  type: RewardType | null,
  param: string,
): Reward | null {
  if (type === null) return null;
  const trimmed = param.trim();
  switch (type) {
    case "free_drink":
      return { type };
    case "free_specific_drink":
      if (!trimmed) throw new Error("missing item");
      return { type, item: trimmed };
    case "fixed_discount":
      if (!trimmed) throw new Error("missing amount");
      return { type, amountUah: Number(trimmed) };
    case "percent_discount":
      if (!trimmed) throw new Error("missing percent");
      return { type, percent: Number(trimmed) };
  }
}

export function rewardRefusal(type: RewardType) {
  switch (type) {
    case "free_specific_drink":
      return "Назва напою — до 80 символів.";
    case "fixed_discount":
      return "Знижка має бути більшою за 0 ₴.";
    case "percent_discount":
      return "Знижка — від 1 до 100 %.";
  }
}

export function rewardParamError(type: RewardType | null, value: string) {
  if (!type || !REWARD_PARAM[type]) return;
  if (!value.trim())
    return type === "free_specific_drink"
      ? "Введи назву напою."
      : "Введи знижку.";
  const result = rewardSchema.safeParse(buildReward(type, value));
  if (result.success) return;
  if (
    type === "fixed_discount" &&
    (Number.isNaN(Number(value)) || Number(value) > 0)
  )
    return "Знижка — ціле число до 100000 ₴.";
  return rewardRefusal(type);
}
