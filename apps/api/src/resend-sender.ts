import type { SignInCodeSender } from "./auth";

export function createResendSender({
  apiKey,
  from,
  fetch,
}: {
  apiKey: string;
  from: string;
  fetch: typeof globalThis.fetch;
}): SignInCodeSender {
  return async ({ email, code }) => {
    const expiry = "Код діє 5 хвилин.";
    const ignore = "Якщо це не твій запит, просто проігноруй цей лист.";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "Kavtsya",
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: `Код для входу в Кавцю: ${code}`,
        text: `Твій восьмизначний код для входу: ${code}\n\n${expiry}\n${ignore}`,
        html: `<div lang="uk" style="font-family: sans-serif"><p>Твій восьмизначний код для входу: <strong>${code}</strong></p><p>${expiry}</p><p>${ignore}</p></div>`,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      throw new Error("Resend request failed (no HTTP status)");
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error(
        `Resend HTTP ${response.status}`,
        body.replaceAll(apiKey, "[redacted]").slice(0, 500),
      );
      throw new Error(`Resend request failed (HTTP ${response.status})`);
    }
  };
}
