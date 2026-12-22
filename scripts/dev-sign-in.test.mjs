import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { signIn } from "./dev-sign-in.mjs";

/** A stand-in API on localhost; returns its URL and the requests it saw. */
async function fakeApi(t, respond) {
  const seen = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    seen.push({ url: request.url, body: JSON.parse(body) });
    respond(request, response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return { url: `http://127.0.0.1:${server.address().port}`, seen };
}

const options = (apiUrl) => ({ apiUrl, code: "a-dev-code" });

test("requests a code, signs in with it and returns the cookie", async (t) => {
  const api = await fakeApi(t, (request, response) => {
    if (request.url.endsWith("/sign-in/email-otp"))
      response.setHeader("set-cookie", [
        "better-auth.session_token=abc.def; Path=/; HttpOnly",
      ]);
    response.end("{}");
  });
  const cookie = await signIn("demo@kavtsya.test", options(api.url));
  assert.equal(cookie, "better-auth.session_token=abc.def");
  assert.deepEqual(api.seen, [
    {
      url: "/api/auth/email-otp/send-verification-otp",
      body: { email: "demo@kavtsya.test", type: "sign-in" },
    },
    {
      url: "/api/auth/sign-in/email-otp",
      body: { email: "demo@kavtsya.test", otp: "a-dev-code" },
    },
  ]);
});

test("refuses an API that is not on localhost", async () => {
  for (const url of [
    "https://api.kavtsya.example",
    "http://localhost.example.com",
    "http://localhost:3000@example.com",
    "http://192.168.0.10:3000",
  ])
    await assert.rejects(
      signIn("demo@kavtsya.test", options(url)),
      /only a localhost API/,
      url,
    );
});

test("does not follow a redirect with the request", async (t) => {
  const elsewhere = await fakeApi(t, (request, response) => response.end());
  const api = await fakeApi(t, (request, response) =>
    response.writeHead(307, { location: elsewhere.url }).end(),
  );
  await assert.rejects(signIn("demo@kavtsya.test", options(api.url)));
  assert.deepEqual(elsewhere.seen, []);
});

test("reports what the API refused", async (t) => {
  const api = await fakeApi(t, (request, response) =>
    response.writeHead(429).end('{"message":"Too many requests"}'),
  );
  await assert.rejects(
    signIn("demo@kavtsya.test", options(api.url)),
    /429: .*Too many requests/,
  );
});
