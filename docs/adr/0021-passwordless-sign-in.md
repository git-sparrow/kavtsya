# 0021 — Passwordless sign-in

Decided 2026-12-12 (#26).

Use a six-digit email code for both first and returning visits. Proof of
mailbox access creates the account on first use. Ask for a missing name
after sign-in so the greeting and Barista Roster can identify the person.
Remove password sign-in, registration and recovery. Apple and Google are
the next slice and will sit above email.

Store only hashed codes. A code lasts five minutes, allows three guesses
and is consumed on success. A resend replaces it.

Postgres shares limits across API processes for each lowercased address,
including App Review and development. Allow one send every 30 seconds
and five per rolling hour. Ten failed guesses in a rolling 24 hours block
both sending and verifying until fewer than ten remain. Reserve guesses
before verification to count concurrent requests, keeping only invalid
and exhausted guesses after a response. Prune expired entries on write.

On shared café Wi-Fi, allow 20 requests per IP per 60 seconds on each
OTP route in production. Better Auth 1.7.29 applies custom rules after
the plugin defaults of three per minute (checked 2026-12-12 in
`dist/api/rate-limiter/index.mjs` and `dist/plugins/email-otp/index.mjs`).

The mail provider remains open. Production must fail to start without a
sender. Development logs codes locally and may use a fixed code for all
addresses for automated tests. Production rejects that override.

App Review can use one dedicated address with a fixed code and no delivery.
Configure both values together. Anyone with that pair can access the account,
so keep it separate from real Customers and Cafés.
