import { hash } from "node:crypto";
import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
} from "@kavtsya/shared";
import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { decryptOAuthToken, setTokenUtil } from "better-auth/oauth2";
import { decodeJwt } from "jose";
import type { Pool } from "pg";
import { AppleError, type AppleClient } from "./apple";

export const socialPath = "/sign-in/social";

function matcher({ path }: { path?: string }) {
  return path === socialPath;
}

// Better Auth also accepts the public claim itself as the submitted nonce.
function matchesAppleNonce(token: string, nonce: unknown) {
  if (typeof nonce !== "string" || !nonce) return false;
  try {
    return decodeJwt(token).nonce === hash("sha256", nonce, "hex");
  } catch {
    return false;
  }
}

// Only our fixed messages are safe. Drivers and parsers can echo credentials.
function logFailure(operation: string, error: unknown) {
  console.error(
    error instanceof AppleError ? operation + ": " + error.message : operation,
  );
}

export function socialSignIn(database: Pool, apple?: AppleClient) {
  return {
    id: "social-sign-in",
    init(context) {
      return {
        context: {
          async revokeAppleTokens(tokens: string[]) {
            for (const encrypted of tokens) {
              if (!apple) {
                console.error(
                  "Apple token revocation skipped: Apple sign-in not configured",
                );
                continue;
              }
              try {
                await apple.revoke(await decryptOAuthToken(encrypted, context));
              } catch (error) {
                logFailure(
                  "Apple token revocation failed after account deletion",
                  error,
                );
              }
            }
          },
        },
        options: { databaseHooks: socialDatabaseHooks(database) },
      };
    },
    hooks: {
      before: [
        {
          matcher,
          handler: createAuthMiddleware(async ({ body }) => {
            const token = body?.idToken;
            if (
              !token ||
              token.accessToken !== undefined ||
              token.refreshToken !== undefined ||
              (body.provider === "apple" &&
                !matchesAppleNonce(token.token, token.nonce))
            )
              throw new APIError("BAD_REQUEST");
          }),
        },
      ],
      after: [
        {
          matcher,
          handler: createAuthMiddleware(async ({ body, context, headers }) => {
            if (!apple || body?.provider !== "apple" || !context.newSession)
              return;
            const code = headers?.get(APPLE_AUTHORIZATION_CODE_HEADER);
            if (!code) return;
            try {
              const { sub: subject } = decodeJwt(body.idToken.token);
              if (typeof subject !== "string" || !subject)
                throw new AppleError("Missing Apple subject");
              const token = await apple.exchange(code, subject);
              const adapter = context.internalAdapter;
              const account = await adapter.findAccountByKey({
                providerId: "apple",
                accountId: subject,
              });
              // Deletion may commit during exchange or between lookup and update.
              if (
                account?.userId !== context.newSession.user.id ||
                !(await adapter.updateAccount(account.id, {
                  refreshToken: await setTokenUtil(token, context),
                }))
              )
                await apple.revoke(token);
            } catch (error) {
              logFailure(
                "Apple sign-in token exchange, storage or revocation failed",
                error,
              );
            }
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}

function socialDatabaseHooks(
  database: Pool,
): BetterAuthOptions["databaseHooks"] {
  return {
    session: {
      create: {
        async after(session, ctx) {
          if (ctx?.path !== socialPath) return;
          // Better Auth 1.7.29 removes identities before sessions on OTP
          // promotion. Recheck after insertion in case we missed that sweep.
          const { sub } = decodeJwt(ctx.body.idToken.token);
          const removed = await database.query(
            `delete from "session" where id = $1 and not exists (
               select 1 from "account"
               where "userId" = $2 and "providerId" = $3 and "accountId" = $4
             )`,
            [session.id, session.userId, ctx.body.provider, sub],
          );
          if (removed.rowCount)
            throw new APIError("UNAUTHORIZED", {
              code: "OAUTH_LINK_ERROR",
            });
        },
      },
    },
    user: {
      create: {
        async before(user, ctx) {
          if (
            ctx?.path === socialPath &&
            ctx.body?.provider === "apple" &&
            user.email.toLowerCase().endsWith("@privaterelay.appleid.com") &&
            ctx.headers?.get(CONFIRM_NEW_ACCOUNT_HEADER) !== "true"
          ) {
            throw new APIError("CONFLICT", {
              code: HIDDEN_EMAIL_NEW_ACCOUNT,
              message: "Confirm a new account with a hidden email",
            });
          }
        },
      },
    },
  };
}
