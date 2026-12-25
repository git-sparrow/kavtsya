import { CONTACT_EMAIL } from "@kavtsya/shared";

export { CONTACT_EMAIL };

export const BRAND = "Кавця";

export const CONTROLLER_LEAD = "Кавцю (Kavtsya) розробляє та підтримує";

export const CONTROLLER_NAME = "Олександр Горобець (Oleksandr Horobets)";

export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}`;

export const POLICY_EFFECTIVE_DATE = "24 грудня 2026 року";

export const SENTRY_RETENTION =
  "Звіти про збої Sentry зберігає 30 днів на нашому поточному безкоштовному плані і 90 днів на платному.";

export const BACKUP_RETENTION =
  "Резервні копії бази даних видаляються автоматично через 30 днів після створення. Cloudflare стирає копію не в ту саму мить, а з невеликою затримкою після цього строку.";

export const BACKUP_RESTORE_RULE =
  "Якщо базу доведеться відновити з резервної копії, ми не запустимо застосунок, доки не повторимо видалення акаунтів, зроблені після цієї копії. Новини від кав'ярень після відновлення будуть вимкнені для всіх, і ввімкнути їх знову можна в налаштуваннях.";

export const DELETION_RECORD =
  "Щоб видалений акаунт не повернувся з резервної копії, ми окремо зберігаємо його внутрішній ідентифікатор і час видалення в Cloudflare R2 в ЄС. Імені й пошти в цьому записі немає. Він видаляється автоматично через 60 днів, з такою самою невеликою затримкою.";

interface StoreListing {
  store: string;
  url: string | null;
}

export const STORE_LISTINGS: readonly StoreListing[] = [
  { store: "App Store", url: null },
  { store: "Google Play", url: null },
];

export const PAGES = {
  home: { path: "/" },
  privacy: { path: "/privacy/", title: "Політика конфіденційності" },
  deleteAccount: { path: "/delete-account/", title: "Видалення акаунта" },
  support: { path: "/support/", title: "Підтримка" },
} as const;
