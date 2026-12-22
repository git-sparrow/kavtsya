# Raw SQL over an ORM

We write plain SQL using the `postgres.js` driver rather than an ORM (Drizzle, Prisma, etc.).

The data model is straightforward and the project's learning goals include backend fundamentals. An ORM would abstract away the SQL, which is the opposite of what we want. Raw SQL also removes a dependency, keeps queries readable, and avoids ORM-specific gotchas (N+1 queries hidden behind relations, migration conflicts). Schema migrations are managed with numbered `.sql` files and a simple runner.

This is a deliberate trade-off: more boilerplate per query, but full understanding and control of every database operation.

## Sanctioned exception: Better Auth (issue #16)

Better Auth (the chosen auth library) has no `postgres.js` adapter and uses a `pg` Pool + Kysely internally for its own four tables (`user`, `session`, `account`, `verification`). Their schema lives in numbered `.sql` migrations under our own runner. Better Auth owns runtime reads, inserts and updates. _Amended 2026-09-29 (ADR 0018): raw SQL may delete rows to enforce a data policy. Account deletion (ADR 0014) removes a user's `session` and `account` rows, and session retention (ADR 0018) removes expired `session` rows._ The cost is a second connection pool to the same database. All **project-owned** domain tables (the event ledger, cafés, memberships, …) stay on raw SQL via `postgres.js`.

_Amended for #565: migration `0019_clear_account_passwords.sql` has a one-time exception to clear obsolete hashes from `account.password`. It retains the nullable vendor column and constrains it to `NULL`._
