import type { SignInProviders } from "@kavtsya/shared";
import type { Hono } from "hono";
import type { AppDeps, AppEnv } from "../app";

export function registerSignInRoutes(
  app: Hono<AppEnv>,
  { auth }: AppDeps,
): void {
  const providers = auth.options.socialProviders;
  app.get("/api/sign-in/providers", (c) =>
    c.json({
      apple: !!providers.apple,
      google: !!providers.google,
    } satisfies SignInProviders),
  );
}
