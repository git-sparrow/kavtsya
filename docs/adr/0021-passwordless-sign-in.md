# 0021 — Passwordless sign-in

Decided 2026-12-12 (#26).

Use a six-digit email code for both first and returning visits. Proof of
mailbox access creates the account on first use. Ask for a missing name
after sign-in so the greeting and Barista Roster can identify the person.
Remove password sign-in, registration and recovery. Apple and Google are
the next slice and will sit above email.

Store only hashed codes. A code lasts five minutes, allows three guesses
and is consumed on success. A resend replaces it. In production, limit
sends by IP and by email. The per-address cooldown is local to one API
process and must move to shared storage before scaling out.

The mail provider remains open. Production must fail to start without a
sender. Development logs codes locally and may use a fixed code for all
addresses for automated tests. Production rejects that override.

App Review can use one dedicated address with a fixed code and no delivery.
Configure both values together. Anyone with that pair can access the account,
so keep it separate from real Customers and Cafés.
