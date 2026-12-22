// `pnpm -s dev:sign-in <email>`: signs in to the local API with
// DEV_SIGN_IN_CODE and prints the session cookie for curl.
//
// The API is http://localhost:$PORT (3000), or API_URL; both, and the code, are
// read from the environment first, then the checkout's .env.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export async function signIn(email, { apiUrl, code }) {
  const api = new URL(apiUrl);
  if (!LOCAL_HOSTS.has(api.hostname))
    throw new Error(`Refusing ${api.origin}: only a localhost API is allowed.`);
  if (!code)
    throw new Error("Set the same DEV_SIGN_IN_CODE as the local API's.");

  const post = async (route, body) => {
    const response = await fetch(new URL(`/api/auth/${route}`, api), {
      method: "POST",
      // Node's fetch sends fetch metadata, so Better Auth demands an Origin;
      // the app's own scheme is trusted whatever URL the API is reached on.
      headers: { "content-type": "application/json", origin: "kavtsya://" },
      body: JSON.stringify(body),
      // A redirect could carry the code to another host.
      redirect: "error",
    }).catch((error) => {
      throw new Error(
        `Cannot reach ${api.origin}: ${error.cause?.message || error.cause?.code || error.message}`,
      );
    });
    if (!response.ok)
      throw new Error(
        `${route} answered ${response.status}: ${await response.text()}`,
      );
    return response;
  };

  await post("email-otp/send-verification-otp", { email, type: "sign-in" });
  const response = await post("sign-in/email-otp", { email, otp: code });
  const cookie = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
  if (!cookie) throw new Error("The API sent no session cookie.");
  return cookie;
}

async function main(args) {
  const [email] = args;
  if (args.length !== 1) throw new Error("Usage: pnpm -s dev:sign-in <email>");
  const envFile = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../.env",
  );
  const env = {
    ...(existsSync(envFile) && parseEnv(readFileSync(envFile, "utf8"))),
    ...process.env,
  };
  console.log(
    await signIn(email, {
      apiUrl: env.API_URL ?? `http://localhost:${env.PORT ?? 3000}`,
      code: env.DEV_SIGN_IN_CODE,
    }),
  );
}

if (import.meta.main) {
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
