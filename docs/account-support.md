# Account support

## Shared intake

For requests to `hello@kavtsya.com`, distinguish deletion from mailbox recovery.
If unclear, ask which action the sender wants without disclosing whether an
account exists. A recovery request or its evidence never authorizes deletion.
Require a separate, explicit deletion request.

Keep one private case per request, accessible only to support operators. Record
the thread reference, action, receipt time (UTC), deadline, operator, bound
account ID, acknowledgement and confirmation times (sent and received or
pending), completion time, notice status and outcome, including any escalation.
Use the mailbox thread for correspondence. Keep addresses, message copies,
Café details, credentials and terminal output out of the case log and public
trackers. The maintainer decides record retention and any proof exceptions.

## Deletion by email

1. Set the [public deadline](../apps/web/src/pages/delete-account.astro#L43-L51)
   to **30 days from receipt**. Acknowledge receipt promptly without confirming
   account existence. Explain that deletion requires a reply to a separate
   confirmation. Track pending cases daily. Escalate any delivery failure,
   doubt about proof or risk of missing the deadline immediately to the
   maintainer. Keep the original deadline and never proceed on silence.
2. Open a private shell in the API container with `railway ssh -s api` (it
   needs an SSH key registered with Railway) and run
   `node dist/delete-account.mjs`. Enter the original sender's address at
   the prompt. Review the read-only preview. Stop if there is no unique live
   match, the account was created after receipt, or the sender differs from
   the registered address. Require a fresh request from the registered
   address. For Apple Hide My Email use the registered relay itself. Never
   substitute an underlying inbox, alias, display name or Reply-To.
3. Bind the case to the preview ID **before** sending a new message only to
   the stored address. Include a fresh unpredictable reference specific to
   this case and ID. Explain that deletion is permanent, loses all Зернятка
   and closes every owned Café, ending shifts and freezing guests' balances.
   Ask for an explicit reply from that mailbox confirming deletion and any
   closures with that reference. Never ask for a sign-in code. Stop on a
   bounce, mismatch, cancellation or missing confirmation.
4. Record the verified reply and repeat the preview. Compare the ID and
   mailbox with the original case and check `cafesToArchive` and affected
   Customer counts. If the identity changed, stop. Never rebind the case.
   Confirm changed closures again before acting. Only then run
   `node dist/delete-account.mjs --confirm ORIGINAL_ACCOUNT_ID`, replacing
   the placeholder with the ID recorded in step 3. Enter the exact registered
   address from the confirmation thread.
5. On `deleted` matching the case ID, record completion and send the completion
   notice to the confirmed mailbox. Record delivery failures and escalate.
   Apple revocation is best effort. Escalate any warning separately without
   repeating deletion. `Deletion record failed` means the [deletion
   record](deploy.md#deletion-records) was not confirmed and the account was
   not deleted. Retry before the original deadline, starting from step 4 each
   time, because the account may own a new Café by then. A record may already
   exist, and a restored backup would act on it. On an error or uncertain
   outcome, stop and reconcile the original ID with the maintainer before
   claiming success or retrying.

Checked 2026-12-22, before deletion records, against the [built command](../apps/api/scripts/delete-account.ts)
on isolated local test Postgres, including preview, confirmation and replay
after re-registration. No live mail or deployment was involved.

## Mailbox recovery

Support never moves an account to another address and never signs anyone in
(maintainer decision, 2026-12-22, #559). Someone who has lost their mailbox can:

- sign in with Apple or Google, if they have used that button with this account;
- recover the mailbox with its provider, then sign in with a code.

With neither, the account cannot be recovered. Offer a new account. Do not accept
a name, member code, screenshot or knowledge of a Café as proof, and do not say
whether an account exists. If a CafeOwner is stuck, tell the maintainer, who may
revisit this rule.
