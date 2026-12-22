import { expect, test, vi } from "vitest";
import { createResendSender } from "../src/resend-sender";

const apiKey = "resend-test-key";
const from = "Кавця <login@example.com>";
const message = { email: "customer@example.com", code: "01234567" };

test("sends one email containing the code in both formats", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json({ id: "email-id" }));

  await createResendSender({ apiKey, from, fetch })(message);

  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, request] = fetch.mock.calls[0]!;
  expect(url).toBe("https://api.resend.com/emails");
  expect(request?.method).toBe("POST");
  const headers = new Headers(request?.headers);
  expect(headers.get("Authorization")).toBe(`Bearer ${apiKey}`);
  expect(headers.get("Content-Type")).toBe("application/json");
  expect(headers.get("User-Agent")).toBe("Kavtsya");
  expect(JSON.parse(String(request?.body))).toMatchObject({
    from,
    to: [message.email],
    subject: expect.stringContaining(message.code),
    text: expect.stringContaining(
      `восьмизначний код для входу: ${message.code}`,
    ),
    html: expect.stringContaining(
      `восьмизначний код для входу: <strong>${message.code}</strong>`,
    ),
  });
});

test("throws on a non-2xx response and redacts the key in diagnostics", async () => {
  const raw = `Rejected ${apiKey} ${"x".repeat(600)}`;
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(new Response(raw, { status: 403 }));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(
      createResendSender({ apiKey, from, fetch })(message),
    ).rejects.toThrow(/^Resend request failed \(HTTP 403\)$/);
    expect(log).toHaveBeenCalledWith(
      "Resend HTTP 403",
      raw.replace(apiKey, "[redacted]").slice(0, 500),
    );
  } finally {
    log.mockRestore();
  }
});

test("throws a sanitized error when there is no HTTP response", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValue(new Error(`Unexpected network failure with ${apiKey}`));

  await expect(
    createResendSender({ apiKey, from, fetch })(message),
  ).rejects.toThrow(/^Resend request failed \(no HTTP status\)$/);
});
