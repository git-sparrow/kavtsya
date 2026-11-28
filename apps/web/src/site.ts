import { CONTACT_EMAIL } from "@kavtsya/shared";

export { CONTACT_EMAIL };

export const BRAND = "Кавця";

export const CONTROLLER_LEAD = `${BRAND} (Kavtsya) розробляє та підтримує`;

export const CONTROLLER_NAME = "Олександр Горобець (Oleksandr Horobets)";

export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}`;

export const POLICY_EFFECTIVE_DATE = "28 листопада 2026 року";

export const SENTRY_RETENTION =
  "Звіти про збої Sentry зберігає 30 днів на нашому поточному безкоштовному плані і 90 днів на платному.";

export const BACKUP_RETENTION =
  "Резервні копії бази даних видаляються автоматично через 30 днів після створення. Cloudflare стирає копію не в ту саму мить, а з невеликою затримкою після цього строку.";

export const BACKUP_RESTORE_RULE =
  "Якщо базу доведеться відновити з резервної копії, ми не запустимо застосунок, доки не повторимо видалення акаунтів і зміни згоди на новини від кав'ярень, зроблені після цієї копії.";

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
