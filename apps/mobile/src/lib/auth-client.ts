import { expoClient } from "@better-auth/expo/client";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { NativeModules } from "react-native";

/** Port the API listens on in local development (see `apps/api`, `PORT`). */
const DEV_API_PORT = 3000;

/**
 * Base URL of our API. The Better Auth client appends `/api/auth/*` itself.
 *
 * Resolution order matters, because `localhost` means something different on
 * every target:
 *
 * 1. `EXPO_PUBLIC_API_URL` wins when set — that is how a deployed build points
 *    at the real API, and how anyone overrides the guess below.
 * 2. Otherwise derive the host from Metro. `hostUri` is the address the bundle
 *    was actually served from, so it is `localhost:8081` on a simulator but the
 *    machine's LAN address (e.g. `192.168.0.32:8081`) on a physical device —
 *    exactly the host its API is reachable on. Deriving it means a device build
 *    needs no hand-edited IP, and keeps working when DHCP moves the machine.
 * 3. Otherwise derive it from the dev server's `scriptURL`. `hostUri` only
 *    exists where Metro serves a *manifest* — Expo Go and `expo-dev-client`.
 *    A plain `expo run:ios --device` build has neither, so step 2 finds
 *    nothing and the device silently fell back to `localhost`, i.e. itself
 *    (#155). `scriptURL` is the URL the JS bundle was actually fetched from
 *    ("http://192.168.0.32:8081/index.bundle?…"), which is populated in that
 *    build and carries the same host.
 * 4. Fall back to `localhost` when there is no dev server at all (a production
 *    build with no env var — misconfigured, but better than crashing at import
 *    time).
 *
 * Note this assumes the API runs on the same host as Metro, which holds for
 * local development and is the only case where steps 2–3 apply at all.
 */
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv;

  // hostUri is "host:port" — take the host and pair it with the API's port.
  const manifestHost = Constants.expoConfig?.hostUri?.split(":")[0];
  if (manifestHost) return `http://${manifestHost}:${DEV_API_PORT}`;

  const bundleHost = devServerHost();
  if (bundleHost) return `http://${bundleHost}:${DEV_API_PORT}`;

  return `http://localhost:${DEV_API_PORT}`;
}

/**
 * Host the JS bundle was served from, or undefined when it was loaded from
 * disk (any release build). Parsed by hand because React Native's `URL` is a
 * partial polyfill whose `hostname` is unreliable across versions.
 */
function devServerHost(): string | undefined {
  const scriptURL: unknown =
    NativeModules.SourceCode?.getConstants?.().scriptURL;
  if (typeof scriptURL !== "string") return undefined;

  // "http://192.168.0.32:8081/index.bundle?platform=ios" -> "192.168.0.32".
  // A file:// bundle has no "//host" to match, so it correctly yields nothing.
  return /^https?:\/\/([^/:]+)/.exec(scriptURL)?.[1];
}

const API_URL = resolveApiUrl();

class UnrecognizedSessionReply extends Error {
  constructor() {
    super("get-session answered with neither a session nor null");
  }
}

function parsedJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/** The user id of a `get-session` reply that carries a session. */
export function sessionUserId(reply: unknown): string | undefined {
  const { session, user } = (reply ?? {}) as {
    session?: { id?: unknown };
    user?: { id?: unknown };
  };
  return typeof session?.id === "string" && typeof user?.id === "string"
    ? user.id
    : undefined;
}

/**
 * Better Auth client for the app. The Expo plugin stores the session in
 * SecureStore, so it survives app restarts (acceptance criterion), and uses the
 * `kavtsya://` scheme for native redirects (needed later for Google/Apple).
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  fetchOptions: {
    plugins: [
      /**
       * Better Auth's client parses an empty `get-session` body to `null`, the
       * value the server sends for a revoked or expired session, so only the
       * raw text tells them apart. This rejects any 2xx body but a session or
       * the literal `null`. The session atom then keeps the cached session, as
       * on a network failure, and the Expo plugin does not cache the body.
       */
      {
        id: "session-reply-guard",
        name: "session-reply-guard",
        hooks: {
          async onResponse({ request, response }) {
            const { pathname } = new URL(String(request.url));
            if (!response.ok || !pathname.endsWith("/get-session")) return;
            const body = await response.clone().text();
            if (body !== "null" && !sessionUserId(parsedJson(body)))
              throw new UnrecognizedSessionReply();
          },
        },
      },
    ],
  },
  plugins: [
    emailOTPClient(),
    expoClient({
      scheme: "kavtsya",
      storagePrefix: "kavtsya",
      storage: SecureStore,
    }),
  ],
});

/**
 * Better Auth's client parses response bodies with a reviver that turns ISO
 * date strings into Date objects, which our shared schemas (wire format:
 * strings, e.g. `expiresAt: z.string().datetime()`) reject (#85). A per-call
 * jsonParser overrides that for our routes only — Better Auth's own session
 * handling keeps the parser it expects.
 */
function apiJsonParser(text: string): unknown {
  return text ? JSON.parse(text) : null;
}

/**
 * Fetch one of our own (non-auth) API routes through the Better Auth client so
 * the Expo plugin still attaches the SecureStore session cookie — but against
 * the API root, not Better Auth's `/api/auth` base. Without the `baseURL`
 * override, `$fetch("/api/me")` resolves to `/api/auth/api/me` and 404s.
 *
 * Loosely typed on purpose: `$fetch`'s generic signature is awkward to alias,
 * and every caller re-validates `data` against a shared Zod schema anyway.
 */
export function apiFetch(
  path: string,
  options?: { method?: string; body?: unknown },
): Promise<{ data: unknown; error: { message?: string } | null }> {
  return authClient.$fetch(path, {
    baseURL: API_URL,
    jsonParser: apiJsonParser,
    ...options,
  } as never);
}
