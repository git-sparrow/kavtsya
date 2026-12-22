# 0021 — Passwordless sign-in

Decided 2026-12-12 (#26). Code length and guess limits changed 2026-12-22 (#558).

Use an eight-digit email code for both first and returning visits. Proof of
mailbox access creates the account on first use. Ask for a missing name
after sign-in so the greeting and Barista Roster can identify the person.
Remove password sign-in, registration and recovery. Show configured Apple and Google
buttons above email. Send the native ID token directly to Better Auth.
Keep browser redirects and explicit account linking closed.

Return by provider and subject. Link by matching email only when both
sides verify it. Accept Google's verification only for Gmail, Googlemail
or a hosted domain (`hd`). Other Google addresses can start an unverified
account. We currently trust Apple-verified email for linking on any domain
because [Apple](https://developer.apple.com/documentation/signinwithapple/receiving-a-users-identity-token)
documents no authoritative-domain rule like [Google’s](https://developers.google.com/identity/sign-in/web/backend-auth)
(checked 2026-12-13), a decision still open to the maintainer in #26.

When an email code first verifies an existing account, keep its
data and revoke all prior identities and sessions, including any social
sign-in still in flight. Ask before creating a new account with an Apple relay address.

Exchange the native Apple authorization code after sign-in. Encrypt the
refresh token and revoke it after account deletion commits. Neither flow
depends on Apple responding successfully. We log failed revocations without
retrying them: a retry would keep the token after the account is gone (#561).

Configure `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` together,
and `GOOGLE_WEB_CLIENT_ID` with `GOOGLE_IOS_CLIENT_ID`. Production requires
Apple alongside Google for a private sign-in option.

Store only hashed codes. A code lasts five minutes, allows three guesses
and is consumed on success. A resend replaces it.

Postgres shares limits across API processes for each lowercased address,
including App Review and development. Allow one send every 30 seconds
and five per rolling hour. Fifteen wrong guesses in a rolling hour block
both sending and verifying until fewer than fifteen remain, so one lockout
lasts at most an hour. Reserve guesses before verification to count
concurrent requests, and keep only those that compared a wrong code with a
live one. Prune expired entries on write.

These limits replace six digits and ten failures per 24 hours, under which a
stranger could lock an address for a day. Fifteen guesses an hour is 360 a
day against 10^8 codes, about 1 in 277,778 per address per day. The old
limits gave 1 in 100,000. A limit per address and source was rejected
because guessing from many sources would raise the odds.

**Remaining risk.** A stranger who knows an address can request codes and
spend their guesses, which locks the address again each hour for as long as
they continue. Using up the five sends blocks new codes for up to an hour
without a guess.
Existing sessions and Apple or Google sign-in keep working.

On shared café Wi-Fi, allow 20 requests per IP per 60 seconds on each
OTP route and on social sign-in in production. Better Auth 1.7.29 applies custom rules after
the plugin defaults of three per minute (checked 2026-12-12 in
`dist/api/rate-limiter/index.mjs` and `dist/plugins/email-otp/index.mjs`).

Resend sends sign-in codes. Keep the provider's API and email copy in one
sender module behind `SignInCodeSender` for a one-file provider swap. A
delivery failure releases the send reservation so the request can be
retried immediately. Production must fail to start without a sender.
Development can log codes locally and use a fixed code for all addresses
for automated tests. Production rejects that override.

App Review can use one dedicated address with a fixed code and no delivery.
Configure both values together. Anyone with that pair can access the account,
so keep it separate from real Customers and Cafés.
