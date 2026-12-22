import { z } from "zod";

export const SIGN_IN_CODE_LENGTH = 8;
export const signInCodeSchema = z
  .string()
  .regex(
    new RegExp(`^\\d{${SIGN_IN_CODE_LENGTH}}$`),
    `Expected exactly ${SIGN_IN_CODE_LENGTH} digits`,
  );
export const SIGN_IN_RESEND_SECONDS = 30;

/**
 * Which native sign-in providers this API accepts (`GET /api/sign-in/providers`).
 * A provider whose credentials are not configured is `false`, and the app hides
 * its button.
 */
export const signInProvidersSchema = z.object({
  apple: z.boolean(),
  google: z.boolean(),
});
export type SignInProviders = z.infer<typeof signInProvidersSchema>;

/**
 * Apple «Hide My Email» gives a relay address that never matches an email-code
 * account, so the API refuses to create a new account for it with this error
 * code until the request repeats with {@link CONFIRM_NEW_ACCOUNT_HEADER} set to
 * `"true"`, after the person has said they have no Кавця account yet.
 */
export const HIDDEN_EMAIL_NEW_ACCOUNT = "HIDDEN_EMAIL_NEW_ACCOUNT";
export const CONFIRM_NEW_ACCOUNT_HEADER = "x-kavtsya-confirm-new-account";

/**
 * Carries the native Apple `authorizationCode` beside the ID token on
 * `/sign-in/social`. The API exchanges it for the refresh token that account
 * deletion revokes (App Store guideline 5.1.1(v)).
 */
export const APPLE_AUTHORIZATION_CODE_HEADER =
  "x-kavtsya-apple-authorization-code";

/**
 * The café business day's timezone — the ONE place the app names it (#177).
 *
 * Every Kyiv-day rule reads it: the API's JS helpers and SQL fragments (#112,
 * `apps/api/src/clock.ts`) bucket Purchases, the Ворожка pool and the shift
 * board by it, and the mobile app renders shift times in it. It lives here, not
 * in either app, because those two uses must agree: the «Зміна» board pairs a
 * server-computed «closed today» with a client-rendered «з HH:MM», and a shift
 * labelled today at a time reading like yesterday is the kind of contradiction
 * `AGENTS.md`'s consistency floor rules out.
 *
 * That this is a platform-wide constant rather than a per-Café or
 * Platform-tunable setting is a deliberate v1 decision; the reasoning has one
 * home, **Business day** in `GLOSSARY.md`.
 */
export const KYIV_TIME_ZONE = "Europe/Kyiv";

/** Kavtsya's one public mail address; kavtsya.app has no MX record and receives no mail. */
export const CONTACT_EMAIL = "hello@kavtsya.com";

/**
 * Contract for the `/health` endpoint, shared by the API (which produces it)
 * and the mobile app (which validates it). This is the first link in the
 * client -> API -> DB chain the walking skeleton proves out.
 */
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  db: z.literal("ok"),
  time: z.string().datetime(),
  /**
   * Today's Ворожка pool (#116). The scan falls back silently when the pool is
   * empty (ADR 0009), so a failed generation job is otherwise invisible; the
   * count is always present — 0 when the pool is empty — and `day` names the
   * Europe/Kyiv calendar day it belongs to, the same convention generation uses.
   */
  fortunePool: z.object({
    // The Europe/Kyiv calendar day the count belongs to, as a `YYYY-MM-DD` date
    // literal — the same convention generation keys the pool to.
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    count: z.number().int().nonnegative(),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/**
 * Roles an account can hold (ADR 0003). Every account is a `customer`;
 * `cafe_owner` is unlocked by registering a Café and is derived from ownership,
 * not stored as a flag.
 */
export const roleSchema = z.enum(["customer", "cafe_owner"]);
export type Role = z.infer<typeof roleSchema>;

/**
 * Body for registering a Café (`POST /api/cafes`) — the CafeOwner signup step
 * that unlocks the `cafe_owner` role. Trimmed so leading/trailing whitespace
 * can't smuggle in an "empty" name.
 */
export const createCafeBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
});
export type CreateCafeBody = z.infer<typeof createCafeBodySchema>;

/** RFC 5321 limits a mail path to 256 octets, two of them the angle brackets. */
export const EMAIL_MAX_LENGTH = 254;

export const PERSON_NAME_MAX_LENGTH = 50;

/**
 * A person's name as Кавця stores and shows it: one line, at most
 * {@link PERSON_NAME_MAX_LENGTH} characters after NFC. NFC composes the marks
 * real alphabets use, so three stacked combining marks only come from «Zalgo»
 * text, which spills outside its line.
 */
export const personNameSchema = z
  .string()
  .normalize()
  .trim()
  .min(1)
  .max(PERSON_NAME_MAX_LENGTH)
  .refine((name) => !/[\p{Cc}\p{Zl}\p{Zp}]|\p{M}{3}/u.test(name));

/**
 * A Café's Plan (#24, ADR 0011 — per-Café pricing, GLOSSARY → Plan). Default
 * `free`; in v1 only the Platform's hand flips it (billing deferred). Read at
 * exactly one server boundary — the requires-Pro guard — never in the loyalty
 * loop.
 */
export const planSchema = z.enum(["free", "pro"]);
export type Plan = z.infer<typeof planSchema>;

/** A registered Café as the API returns it. `plan` drives the mobile Pro section. */
export const cafeSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  plan: planSchema,
});
export type Cafe = z.infer<typeof cafeSchema>;

/**
 * A Café as its owner sees it on the café home (`/api/me`): the Café plus the
 * single free teaser stat (#25, ADR 0011) — how many Customers came back in the
 * last 30 Kyiv days. It rides on the owner's existing café data for Free and Pro
 * alike (one cheap aggregate, no separate endpoint, no gating), and equals the
 * `repeatCustomers` an analytics read reports for the same 30-day window. The
 * fence (ADR 0011): this is the ONE permanent free stat — any further free-tier
 * number requires amending that ADR, not citing this precedent.
 */
export const ownerCafeSchema = cafeSchema.extend({
  returningCustomers30d: z.number().int().nonnegative(),
});
export type OwnerCafe = z.infer<typeof ownerCafeSchema>;

/**
 * The platform-default Reward types a Café can choose from (GLOSSARY → Reward).
 * The set of types is fixed in code, but *which* of them a Café may pick is
 * gated by the platform-default set stored in `platform_config` (story 38), so
 * the Platform can retire a type without a code deploy.
 */
export const rewardTypeSchema = z.enum([
  "free_drink",
  "free_specific_drink",
  "fixed_discount",
  "percent_discount",
]);
export type RewardType = z.infer<typeof rewardTypeSchema>;

/**
 * A configured Reward. Each type carries only the params it needs: a free drink
 * needs nothing, a specific free drink needs the item name, and the two discount
 * types carry their amount (whole ₴) or percentage (1–100).
 */
export const rewardSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("free_drink") }),
  z.object({
    type: z.literal("free_specific_drink"),
    item: z.string().trim().min(1).max(80),
  }),
  z.object({
    type: z.literal("fixed_discount"),
    amountUah: z.number().int().positive().max(100000),
  }),
  z.object({
    type: z.literal("percent_discount"),
    percent: z.number().int().min(1).max(100),
  }),
]);
export type Reward = z.infer<typeof rewardSchema>;

/**
 * A Café's loyalty program (GLOSSARY → Зернятко, Reward): the Зернятко threshold
 * a Customer reaches to redeem, and the chosen Reward. `reward` is null until
 * the CafeOwner picks one. The threshold defaults to 10.
 */
export const loyaltyProgramSchema = z.object({
  threshold: z.number().int().min(1).max(1000),
  reward: rewardSchema.nullable(),
});
export type LoyaltyProgram = z.infer<typeof loyaltyProgramSchema>;

/**
 * The redemption-readiness rule (GLOSSARY → Redemption): a Customer can claim a
 * Reward when the balance meets the Café's threshold and the Café has actually
 * configured a Reward to claim. One predicate, called by the API's authoritative
 * eligibility check and by every mobile display that shows a «готово» state — so
 * the three sites can never drift (an off-by-one on any client would silently
 * show the wrong readiness to a Customer or a barista). The server still
 * re-checks under its `FOR UPDATE` lock on confirm; this is the shape of the
 * rule, not the authorization.
 */
export function isRedemptionReady({
  balance,
  threshold,
  reward,
  archived = false,
}: {
  balance: number;
  threshold: number;
  reward: Reward | null;
  /**
   * Whether the Café has closed (#81). A closed Café redeems nothing, so the
   * rule lives here with the rest of readiness rather than beside it — otherwise
   * a surface that forgot to check would keep offering «готово» at a counter
   * that the server will refuse. Optional because the callers that pass a fresh
   * scan or reveal have, by construction, just proved the Café is open.
   */
  archived?: boolean;
}): boolean {
  return !archived && reward !== null && balance >= threshold;
}

/**
 * Body for `PUT /api/cafes/:id/program`. Same shape as the program itself —
 * the CafeOwner sets the threshold and (optionally) the Reward in one write.
 * The API additionally rejects a Reward whose type isn't in the current
 * platform-default set.
 */
export const updateLoyaltyProgramBodySchema = loyaltyProgramSchema;
export type UpdateLoyaltyProgramBody = z.infer<
  typeof updateLoyaltyProgramBodySchema
>;

/**
 * One entry in the platform-default Reward set, as `GET /api/reward-defaults`
 * returns it: the Reward `type` plus a human label for the CafeOwner's chooser.
 * Read from `platform_config`, so the list is Platform-tunable (story 38).
 */
export const rewardDefaultSchema = z.object({
  type: rewardTypeSchema,
  label: z.string(),
});
export type RewardDefault = z.infer<typeof rewardDefaultSchema>;

export const rewardDefaultsSchema = z.array(rewardDefaultSchema);
export type RewardDefaults = z.infer<typeof rewardDefaultsSchema>;

/**
 * Contract for `GET /api/qr-token`: the Customer's short-lived, rotating QR
 * token (ADR 0006), its id and the instant it expires. The app renders `token`
 * as a QR and refreshes before `expiresAt`, or as soon as `jti` reads as used
 * (`GET /api/qr-token/:jti`); the CafeOwner's scanner validates it server-side
 * (the scan slice, #20).
 */
export const qrTokenResponseSchema = z.object({
  token: z.string(),
  jti: z.string(),
  expiresAt: z.string().datetime(),
});
export type QrTokenResponse = z.infer<typeof qrTokenResponseSchema>;

/**
 * Contract for `GET /api/qr-token/:jti` (#373): whether a Purchase has already
 * earned on the caller's token, so the app can swap it before the next scan
 * hits `token_used`. Only the caller's own Purchases count.
 */
export const qrTokenStatusSchema = z.object({ used: z.boolean() });
export type QrTokenStatus = z.infer<typeof qrTokenStatusSchema>;

/**
 * Platform-tunable QR-token settings, stored in `platform_config` under the
 * `qr_token` key (ADR 0006 → "Token lifetime and grace are Platform-tunable").
 * `ttlSeconds` is the token's lifetime; `graceSeconds` is the slack past expiry
 * the scanner accepts to absorb clock skew / brief signal loss.
 */
export const qrTokenConfigSchema = z.object({
  ttlSeconds: z.number().int().positive().max(3600),
  graceSeconds: z.number().int().nonnegative().max(3600),
});
export type QrTokenConfig = z.infer<typeof qrTokenConfigSchema>;

/**
 * Platform-tunable manual-entry settings, stored in `platform_config` under
 * the `manual_entry` key (#21, ADR 0006): how many member-code issuances one
 * Customer can receive at one Café per Kyiv day. Tunable without a deploy so a
 * pilot café with a legitimate pattern (office bulk orders) can be
 * accommodated.
 */
export const manualEntryConfigSchema = z.object({
  dailyLimit: z.number().int().positive().max(1000),
});
export type ManualEntryConfig = z.infer<typeof manualEntryConfigSchema>;

/**
 * Platform-tunable campaign pacing (#24), stored in `platform_config` under
 * the `campaigns` key: how many campaigns one Café may send per Kyiv day.
 * Tunable without a deploy so a legitimate special case (a café's anniversary
 * week) can be accommodated — same pattern as the manual-entry ceiling.
 */
export const campaignConfigSchema = z.object({
  dailyLimit: z.number().int().positive().max(100),
});
export type CampaignConfig = z.infer<typeof campaignConfigSchema>;

/**
 * Contract for `GET /api/me`: the account, its derived roles, and the Cafés it
 * owns. The mobile app reads `roles` to decide whether to offer CafeOwner Mode.
 */
export const meResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  roles: z.array(roleSchema),
  cafes: z.array(ownerCafeSchema),
  /** Café-news consent (#24): explicit opt-in, default false — the settings toggle reads this. */
  pushConsent: z.boolean(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/**
 * Body for `PUT /api/me/push-consent` (#24): the Customer's explicit café-news
 * opt-in — asked in-app after their first earned Зернятко, togglable any time.
 * Checked server-side at every fan-out; off means excluded, whatever tokens exist.
 */
export const pushConsentBodySchema = z.object({
  consent: z.boolean(),
});
export type PushConsentBody = z.infer<typeof pushConsentBodySchema>;

/**
 * Body for `POST /api/me/push-token` (#24): register/refresh THIS device's
 * Expo push token. Per device, not per account — `deviceId` is an opaque
 * stable device identity the app supplies.
 */
export const registerPushTokenBodySchema = z.object({
  token: z.string().min(1).max(400),
  deviceId: z.string().min(1).max(200),
});
export type RegisterPushTokenBody = z.infer<typeof registerPushTokenBodySchema>;

/**
 * The header the app sends its `deviceId` in when it signs out (#330), so the
 * sign-out itself stops THIS device's pushes for the account signing out.
 */
export const DEVICE_ID_HEADER = "x-device-id";
export const deviceIdSchema = registerPushTokenBodySchema.shape.deviceId;

/**
 * The member-code alphabet (#21): Crockford base32 — digits and uppercase
 * letters minus the look-alikes I, L, O, U, so the Customer can read the code
 * aloud and the CafeOwner can type it right on the first try. 8 characters
 * ≈ 40 bits: guessing a valid code is impractical (the rate limit isn't the
 * only defence).
 */
export const MEMBER_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Length of a member code, in alphabet characters (hyphen not counted). */
export const MEMBER_CODE_LENGTH = 8;

const memberCodePattern = new RegExp(
  `^[${MEMBER_CODE_ALPHABET}]{${MEMBER_CODE_LENGTH}}$`,
);

/**
 * Fold a typed member code into canonical form (#21): uppercase, separators
 * (hyphens/spaces) stripped, Crockford confusables mapped (O→0, I/L→1) — so
 * `k7q4-m2zx`, `K7Q4 M2ZX`, and `K7Q4M2ZX` all name the same Customer. Both
 * sides speak this: the API before lookup, the app before submitting.
 */
export function normalizeMemberCode(typed: string): string {
  return typed
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

/** Whether a normalized code is even lookup-worthy — the app's pre-submit check. */
export function isWellFormedMemberCode(normalized: string): boolean {
  return memberCodePattern.test(normalized);
}

/** A stored code as the Customer's screen shows it: grouped `XXXX-XXXX` (#21). */
export function formatMemberCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * Contract for `GET /api/me/member-code`: the Customer's stable offline
 * fallback identity (#21, ADR 0006). Minted lazily on first request, then
 * permanent; the app caches it locally so it displays with no connectivity.
 */
export const memberCodeResponseSchema = z.object({
  memberCode: z.string().regex(memberCodePattern),
});
export type MemberCodeResponse = z.infer<typeof memberCodeResponseSchema>;

/**
 * Every way `POST /api/purchases` can turn down an authenticated, well-formed
 * scan, with the HTTP status each code travels under. (Auth and body-validation
 * failures stay outside the taxonomy — they signal a broken client, not a scan
 * the CafeOwner can act on.) This is the single declaration of the
 * scan-rejection taxonomy (#50): the API derives its wire responses from it and
 * the mobile scanner keys its Ukrainian copy by it, so a new rejection reason
 * (e.g. the ones #21/#22 add) is a compile error anywhere it isn't handled yet.
 */
export const scanRejectionStatuses = {
  /** The token's life (+ grace) is over — the Customer must show a fresh code. */
  expired_token: 401,
  /** Not a token we minted: tampered, truncated, or not a Kavtsya QR at all. */
  invalid_token: 401,
  /** Scanner ≠ scanned (ADR 0013): the issuing user scanned their OWN code — owner and barista alike. */
  self_scan: 403,
  /** Self-farming guard (ADR 0003): the scanned Customer owns this Café — they earn nothing here, whoever scans. */
  own_cafe: 403,
  /** The Café doesn't exist or the caller doesn't own it (indistinguishable). */
  not_found: 404,
  /** Single-use guard (ADR 0006): this token already earned its Зернятко. */
  token_used: 409,
  /** No Customer holds this member code — ask them to re-read it (#21). */
  unknown_member_code: 404,
  /** The Customer's manual issuances at this Café hit today's ceiling (#21). */
  manual_limit_reached: 429,
} as const;

export type ScanRejection = keyof typeof scanRejectionStatuses;

/** Narrows an error code off the wire to the scan-rejection taxonomy. */
export function isScanRejection(code: string): code is ScanRejection {
  // Own keys only — `in` would also admit `Object.prototype` names
  // ("toString", "constructor") arriving in a hostile or garbled error body.
  return Object.hasOwn(scanRejectionStatuses, code);
}

/**
 * Body for `POST /api/purchases` — one issuance seam, two ways to identify the
 * Customer (#21, ADR 0006): the Café plus *either* the scanned rotating QR
 * token (#20) *or* the typed member code — the offline fallback when the QR
 * can't be scanned. Same ledger, same guards, same success contract.
 */
export const issuePurchaseBodySchema = z.union([
  z.object({
    cafeId: z.string().uuid(),
    qrToken: z.string().min(1),
  }),
  z.object({
    cafeId: z.string().uuid(),
    memberCode: z.string().min(1),
  }),
]);
export type IssuePurchaseBody = z.infer<typeof issuePurchaseBodySchema>;

/**
 * Contract for a successful `POST /api/purchases`: who earned the Зернятко and
 * where they now stand against the Café's program, so the scan screen can
 * confirm ("Олена — 5/10") without a second request. `balance` is derived from
 * the ledger (ADR 0010), never a stored counter. `customerId` is what makes
 * Redemption "off the same single scan" (#22, ADR 0006): the one scan
 * identified the Customer, so the confirm references them without a new token.
 */
export const purchaseResultSchema = z.object({
  customerId: z.string(),
  customerName: z.string(),
  balance: z.number().int().nonnegative(),
  threshold: z.number().int(),
  reward: rewardSchema.nullable(),
  /**
   * The Customer's Ворожка for this Purchase (#23, ADR 0009): drawn from the
   * day's pre-generated pool (never a live AI call on the scan), with a
   * built-in fallback — so it is always present, even when the daily job
   * failed. Displayed on the Customer's side after the scan.
   */
  fortune: z.string().min(1),
});
export type PurchaseResult = z.infer<typeof purchaseResultSchema>;

/**
 * The Customer's pending Ворожка reveal (#23, redesign turn 1). The ritual lives
 * on the Customer's device now: each scan records a fortune, and the app polls
 * `GET /api/me/fortune/pending` for the most recent unrevealed one. It carries
 * the scan's Зернятко context — Café name, current balance, threshold, Reward —
 * so the reveal can draw the bean-row card and switch to its reward-ready
 * variant (1l) via {@link isRedemptionReady}. `GET` returns this or `null`;
 * `POST /api/me/fortune/:id/seen` marks it revealed.
 */
export const pendingFortuneSchema = z.object({
  id: z.string(),
  fortune: z.string().min(1),
  cafeId: z.string(),
  cafeName: z.string(),
  balance: z.number().int().nonnegative(),
  threshold: z.number().int(),
  reward: rewardSchema.nullable(),
});
export type PendingFortune = z.infer<typeof pendingFortuneSchema>;

/** `GET /api/me/fortune/pending`: the reveal, or null when there is none. */
export const pendingFortuneResponseSchema = pendingFortuneSchema.nullable();
export type PendingFortuneResponse = z.infer<
  typeof pendingFortuneResponseSchema
>;

/**
 * Every way `POST /api/redemptions` can turn down an authenticated, well-formed
 * confirm, with the HTTP status each code travels under — the same single-
 * declaration taxonomy pattern as the scan (#50), so the CafeOwner screen's
 * Ukrainian copy is a compile error to leave incomplete.
 */
export const redemptionRejectionStatuses = {
  /** The retry key already belongs to another Café or Customer. */
  idempotency_conflict: 409,
  /** Self-farming guard (ADR 0003): Redemption is also rejected at one's own Café. */
  own_cafe: 403,
  /** Scanner ≠ scanned (ADR 0013): nobody confirms their own Redemption. */
  self_scan: 403,
  /** The Café doesn't exist or the caller doesn't own it (indistinguishable). */
  not_found: 404,
  /** The Customer's balance is below the Café's current threshold. */
  insufficient_balance: 409,
  /** The Café has no Reward configured — there is nothing to claim. */
  no_reward: 409,
} as const;

export type RedemptionRejection = keyof typeof redemptionRejectionStatuses;

/** Narrows an error code off the wire to the redemption-rejection taxonomy. */
export function isRedemptionRejection(
  code: string,
): code is RedemptionRejection {
  return Object.hasOwn(redemptionRejectionStatuses, code);
}

/**
 * Body for `POST /api/redemptions` — the CafeOwner confirms a Redemption as a
 * distinct action off the one scan (#22): `customerId` comes from the scan's
 * `PurchaseResult`, and `idempotencyKey` is minted per confirm tap so a flaky
 * retry replays instead of double-spending, while an intentional second
 * confirm (banking) carries a fresh key.
 */
export const confirmRedemptionBodySchema = z.object({
  cafeId: z.string().uuid(),
  customerId: z.string().min(1),
  idempotencyKey: z.string().min(1).max(200),
});
export type ConfirmRedemptionBody = z.infer<typeof confirmRedemptionBodySchema>;

/**
 * Contract for a confirmed `POST /api/redemptions`: the Customer's new derived
 * balance, and the `beansSpent` + `reward` the Redemption snapshotted at
 * confirm time (ADR 0010) — later program changes never re-price it.
 */
export const redemptionResultSchema = z.object({
  balance: z.number().int().nonnegative(),
  beansSpent: z.number().int().positive(),
  reward: rewardSchema,
});
export type RedemptionResult = z.infer<typeof redemptionResultSchema>;

/**
 * A shift the barista's app carries (#98, ADR 0013): which Café the near-kiosk
 * Scanner Mode is scoped to, and when the grant self-expires (a rolling ~16h
 * cap, #99). One poster scan starts it and `GET /api/me/shift` reads it back, so
 * the banner renders from a single type.
 */
export const shiftSchema = z.object({
  cafeId: z.string().uuid(),
  cafeName: z.string(),
  expiresAt: z.string().datetime(),
});
export type Shift = z.infer<typeof shiftSchema>;

/**
 * Body for `POST /api/poster-scans` (#98, ADR 0013): the barista (or the owner)
 * presents a Café's non-secret wall poster code — same 8-char Crockford base32
 * shape + normalization as the member code (#21), normalized server-side, so a
 * sloppily typed code still resolves. `confirmSwitch` is the second step of the
 * one-active-shift switch (#99): a scan that meets an active shift at another
 * Café comes back `switch_required`; re-sending it with `confirmSwitch: true`
 * ends that shift and starts this one.
 */
export const posterScanBodySchema = z.object({
  posterCode: z.string().min(1),
  confirmSwitch: z.boolean().optional(),
});
export type PosterScanBody = z.infer<typeof posterScanBodySchema>;

/**
 * Contract for `POST /api/poster-scans` (#98, #99). Security rests on the
 * roster, not the poster (ADR 0013): a non-rostered scan only ever raises a
 * `pending` request that grants nothing. A rostered barista starts a shift —
 * `shift_started` carries the live shift — unless one already runs at another
 * Café, in which case `switch_required` names both Cafés and awaits
 * `confirmSwitch`. The owner scanning their OWN poster gets `owner_cafe`: the
 * poster is the staff's affordance, and the owner already scans Customers from
 * CafeOwner Mode — so a self-scan starts nothing, it just says "this is yours".
 * A discriminated union so the app's handling is compile-checked exhaustive.
 */
export const posterScanResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending"), cafeName: z.string() }),
  z.object({ status: z.literal("shift_started"), shift: shiftSchema }),
  z.object({
    status: z.literal("switch_required"),
    cafeName: z.string(),
    currentCafeName: z.string(),
  }),
  z.object({ status: z.literal("owner_cafe"), cafeName: z.string() }),
]);
export type PosterScanResult = z.infer<typeof posterScanResultSchema>;

/**
 * One entry of `GET /api/cafes/:id/shifts` «НА ЗМІНІ» list — an active shift on
 * the owner's board (5c): who is behind the counter, when the shift `startedAt`,
 * how many Зернятка they've issued this shift (`scanCount`), and when the grant
 * self-expires. `id` is what `DELETE /api/cafes/:id/shifts/:grantId` revokes.
 * A "scan" is a Зернятко issuance attributed to the barista via
 * `purchases.issued_by_user_id` (#62 audit column) within the shift window.
 */
export const shiftGrantSchema = z.object({
  id: z.string().uuid(),
  baristaName: z.string(),
  startedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  scanCount: z.number().int().nonnegative(),
});
export type ShiftGrant = z.infer<typeof shiftGrantSchema>;

/**
 * One entry of the board's «ЗАВЕРШЕНІ СЬОГОДНІ» list (5c): a shift that ended
 * today (Kyiv day) — whether the owner ended it, the barista did, or it hit the
 * rolling cap. `endedAt` is the revoke or expiry instant; `scanCount` is the
 * Зернятка issued across its window. No `id` — a closed shift is not revocable.
 */
export const completedShiftSchema = z.object({
  baristaName: z.string(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  scanCount: z.number().int().nonnegative(),
});
export type CompletedShift = z.infer<typeof completedShiftSchema>;

/**
 * `GET /api/cafes/:id/shifts` (5c): the two-part board — who is on shift now, and
 * which shifts already closed today. "Today" is the Europe/Kyiv business day
 * (like analytics), so an evening never rolls over mid-shift.
 */
export const shiftsResponseSchema = z.object({
  active: z.array(shiftGrantSchema),
  completedToday: z.array(completedShiftSchema),
});
export type ShiftsResponse = z.infer<typeof shiftsResponseSchema>;

/**
 * Contract for `GET /api/me/shift` — the barista side: the active shift this
 * account holds (Scanner Mode's scope + the banner's expiry), or null once it
 * lapsed, was revoked, or the barista was removed from the roster (#99). Same
 * shape a poster scan hands back, so the app renders both from one type.
 */
export const myShiftResponseSchema = z.object({
  shift: shiftSchema.nullable(),
});
export type MyShiftResponse = z.infer<typeof myShiftResponseSchema>;

/** One pending join request on the owner's Roster board — awaiting approval. */
export const rosterPendingEntrySchema = z.object({
  userId: z.string(),
  name: z.string(),
  requestedAt: z.string().datetime(),
});
export type RosterPendingEntry = z.infer<typeof rosterPendingEntrySchema>;

/**
 * One rostered barista on the owner's Roster board (5b) — approved, removable.
 * `onShift` is a live «● на зміні» dot: whether they hold an active scanner grant
 * at this Café right now (derived, not stored — the Shift module owns the grant).
 */
export const rosterMemberEntrySchema = z.object({
  userId: z.string(),
  name: z.string(),
  approvedAt: z.string().datetime(),
  onShift: z.boolean(),
});
export type RosterMemberEntry = z.infer<typeof rosterMemberEntrySchema>;

/**
 * Contract for `GET /api/cafes/:id/roster` (#97): the CafeOwner's Roster board —
 * the Café's printable poster code, plus the pending requests (badge source)
 * and the rostered baristas. Approve moves an account from `pending` to
 * `rostered`; remove drops it back to none.
 */
export const rosterBoardResponseSchema = z.object({
  posterCode: z.string(),
  pending: z.array(rosterPendingEntrySchema),
  rostered: z.array(rosterMemberEntrySchema),
});
export type RosterBoardResponse = z.infer<typeof rosterBoardResponseSchema>;

/**
 * Body for `POST /api/cafes/:id/campaigns` (#24): the short push message a
 * Pro CafeOwner sends to their Café's recently-active, consenting Customers.
 * Trimmed and capped — push notifications truncate long text anyway.
 */
export const sendCampaignBodySchema = z.object({
  message: z.string().trim().min(1).max(200),
});
export type SendCampaignBody = z.infer<typeof sendCampaignBodySchema>;

/**
 * Contract for a sent campaign (#24): the result summary the owner sees —
 * how many recipients the send actually reached (consenting, recently-active
 * members with live tokens).
 */
export const campaignResultSchema = z.object({
  recipients: z.number().int().nonnegative(),
});
export type CampaignResult = z.infer<typeof campaignResultSchema>;

/**
 * Every way `POST /api/cafes/:id/campaigns` can turn down an authenticated,
 * well-formed send — the same single-declaration taxonomy pattern as the scan
 * (#50), so the campaigns screen's Ukrainian copy is compile-checked complete.
 * `pro_required` is THE Plan-gate code (#24): #25's analytics reuses it.
 */
export const campaignRejectionStatuses = {
  /** The Café doesn't exist or the caller doesn't own it (indistinguishable). */
  not_found: 404,
  /** The Café is on Free — the campaign section is the upgrade pitch (ADR 0011). */
  pro_required: 403,
  /** Today's campaign already went out — 1 per Café per Kyiv day (Platform-tunable). */
  campaign_limit_reached: 429,
} as const;

export type CampaignRejection = keyof typeof campaignRejectionStatuses;

/** Narrows an error code off the wire to the campaign-rejection taxonomy. */
export function isCampaignRejection(code: string): code is CampaignRejection {
  return Object.hasOwn(campaignRejectionStatuses, code);
}

/**
 * The period an analytics read covers (#25): the last 7 or 30 *Kyiv* days,
 * today inclusive. Presets only — no custom ranges (ratified 2026-07-10);
 * `30d` is the default the screen opens on. The query string carries it, so a
 * missing/unknown value falls back to `30d` server-side.
 */
export const analyticsPeriodSchema = z.enum(["7d", "30d"]);
export type AnalyticsPeriod = z.infer<typeof analyticsPeriodSchema>;

/**
 * The number of Kyiv hours in a day — the peak-hours histogram has exactly one
 * bucket per hour (index = Kyiv hour of day, 0–23), so a chart can render it
 * without knowing which hours had traffic.
 */
export const HOURS_IN_DAY = 24;

/**
 * Contract for `GET /api/cafes/:id/analytics` (#25, ADR 0011) — the Pro-gated
 * summary a CafeOwner reads for one Café, derived live from the Purchase ledger
 * (ADR 0010). `hourly[h]` is the number of Зернятка earned in Kyiv hour `h`
 * over the period (DST-correct), so the buckets always sum to the period's total
 * Purchases. `newCustomers`/`repeatCustomers` split the **Active Customers**
 * (distinct Customers with ≥1 Purchase at this Café in the period): *new* first
 * ever visited inside the period, *repeat* had a Purchase here before it, and
 * `newCustomers + repeatCustomers === activeCustomers` always. Active Customer
 * is analytics-only — it never gates billing or anything else (#25).
 */
export const analyticsSummarySchema = z.object({
  period: analyticsPeriodSchema,
  hourly: z.array(z.number().int().nonnegative()).length(HOURS_IN_DAY),
  activeCustomers: z.number().int().nonnegative(),
  newCustomers: z.number().int().nonnegative(),
  repeatCustomers: z.number().int().nonnegative(),
});
export type AnalyticsSummary = z.infer<typeof analyticsSummarySchema>;

/**
 * Every way `GET /api/cafes/:id/analytics` can turn down an authenticated
 * request — the same single-declaration taxonomy pattern as the scan (#50) and
 * campaign gates, so the analytics screen's Ukrainian copy is compile-checked
 * complete. Gating reuses #24's `pro_required` code and status: analytics adds
 * no new gate mechanism (#25).
 */
export const analyticsRejectionStatuses = {
  /** The Café doesn't exist or the caller doesn't own it (indistinguishable). */
  not_found: 404,
  /** The Café is on Free — analytics is the same upgrade pitch (ADR 0011). */
  pro_required: 403,
} as const;

export type AnalyticsRejection = keyof typeof analyticsRejectionStatuses;

/** Narrows an error code off the wire to the analytics-rejection taxonomy. */
export function isAnalyticsRejection(code: string): code is AnalyticsRejection {
  return Object.hasOwn(analyticsRejectionStatuses, code);
}

/**
 * One entry of `GET /api/me/balances` — a Café where the Customer holds
 * Зернятка, with the program context the balance is read against. Ordered most
 * recently visited first.
 */
export const cafeBalanceSchema = z.object({
  cafeId: z.string().uuid(),
  cafeName: z.string(),
  balance: z.number().int().nonnegative(),
  threshold: z.number().int(),
  reward: rewardSchema.nullable(),
  /**
   * The Café closed — its CafeOwner deleted their account, so it was archived
   * (#81, ADR 0014). The Зернятка earned here are kept and shown, frozen: no
   * further Purchase or Redemption is possible. The entry deliberately stays in
   * the list, because a balance that silently vanished would read as data loss
   * rather than as a closed café.
   */
  archived: z.boolean(),
});
export type CafeBalance = z.infer<typeof cafeBalanceSchema>;

export const cafeBalancesResponseSchema = z.array(cafeBalanceSchema);
export type CafeBalancesResponse = z.infer<typeof cafeBalancesResponseSchema>;

/**
 * A Café the account owns, as the deletion confirm names it (#81, #143 screen
 * 7d): the name that goes in the title, and how many Customers hold Зернятка
 * there — the «37 гостей втратять свої зернятка тут» the screen quantifies.
 * The count is the promise's weight; it is never a reason to block the deletion
 * (ADR 0014 — a legally required action is never blocked).
 */
export const ownedCafeClosureSchema = z.object({
  cafeId: z.string().uuid(),
  cafeName: z.string(),
  affectedCustomers: z.number().int().nonnegative(),
});
export type OwnedCafeClosure = z.infer<typeof ownedCafeClosureSchema>;

/**
 * Contract for `GET /api/me/deletion-preview` — the inventory the confirm screen
 * shows before `DELETE /api/me` (#81: "regret happens before the tap, not
 * after"). It is a pure read that changes nothing.
 *
 * `balances` is the Customer's side, byte-identical to `GET /api/me/balances`
 * (same query, so the screen can never quote a number the list contradicts);
 * `cafes` is the CafeOwner's side, empty for a pure Customer.
 */
export const deletionPreviewSchema = z.object({
  balances: z.array(cafeBalanceSchema),
  cafes: z.array(ownedCafeClosureSchema),
});
export type DeletionPreview = z.infer<typeof deletionPreviewSchema>;
