import { z } from "zod";
import type { AIProvider } from "./provider";

/**
 * Anthropic Claude implementation of `AIProvider` (ADR 0007): a raw call to
 * the Messages API — deliberately no SDK, so we own the prompt, the error
 * handling, and the response parsing. `fetchImpl` is injected the way `clock`
 * is elsewhere: tests pin the wire contract without touching the network.
 */

const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";

export interface ClaudeProviderOptions {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}

/**
 * Ворожка's voice: the prompt pins the tone (warm, folk, no clichés) in
 * Ukrainian because the output must be Ukrainian, and carries few-shot
 * examples — the first smoke run (2026-07-09) showed the tone landing but the grammar slipping
 * («швидче», «береги язик»), so the examples anchor clean modern Ukrainian.
 */
const EXAMPLE_FORTUNES = [
  "На дні горнятка — маленька радість, яку ти мало не проґавиш.",
  "Тепла звістка знайде тебе ще до вечора.",
  "Гуща лягла тонкою стежкою — дорога твоя довга, але попутна.",
  "Хтось згадує тебе за кавою просто зараз.",
];

function fortunePrompt(count: number): string {
  return [
    `Згенеруй ${count} коротких кавових ворожінь українською мовою.`,
    "Це передбачення на день, у дусі ворожіння на кавовій гущі: теплі,",
    "трохи загадкові, з народним характером, без банальностей і без емодзі.",
    "Кожне — одне речення, до 120 символів.",
    "Пиши бездоганною сучасною українською: без русизмів, кальок і",
    "вигаданих слів; перевір кожне дієслово.",
    `Ось приклади тону й мови (не повторюй їх дослівно): ${JSON.stringify(EXAMPLE_FORTUNES)}.`,
  ].join(" ");
}

/**
 * Structured outputs make the API emit JSON that follows this schema, so the
 * reply parses even when a fortune would carry a raw line break. The schema
 * can't express length limits, so only the prompt asks for 120 characters.
 */
const FORTUNES_FORMAT = {
  type: "json_schema",
  schema: {
    type: "object",
    properties: {
      fortunes: { type: "array", items: { type: "string" }, minItems: 1 },
    },
    required: ["fortunes"],
    additionalProperties: false,
  },
} as const;

export function createClaudeProvider({
  apiKey,
  model,
  fetchImpl = fetch,
}: ClaudeProviderOptions): AIProvider {
  return {
    async generateFortunes(count: number): Promise<string[]> {
      const res = await fetchImpl(ANTHROPIC_MESSAGES_URL, {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          messages: [{ role: "user", content: fortunePrompt(count) }],
          output_config: { format: FORTUNES_FORMAT },
        }),
      });
      if (!res.ok) {
        // The API's own reason tells a bad request (such as a mistyped
        // AI_MODEL) apart from an outage.
        const failure = z
          .object({
            error: z.object({ type: z.string(), message: z.string() }),
          })
          .safeParse(await res.json().catch(() => null));
        const reason = failure.success
          ? ` ${failure.data.error.type}: ${failure.data.error.message}`
          : "";
        throw new Error(`Claude Messages API responded ${res.status}${reason}`);
      }
      const reply: unknown = await res.json();
      // Models with adaptive thinking (e.g. Sonnet 5) lead with a `thinking`
      // block — the fortunes are in the first `text` block, wherever it sits.
      const { stop_reason, content } = z
        .object({
          stop_reason: z.string(),
          content: z.array(
            z.object({ type: z.string(), text: z.string().optional() }),
          ),
        })
        .parse(reply);
      // The schema is guaranteed only on a natural finish: a refusal,
      // max_tokens or context-window stop may leave the text cut off.
      if (stop_reason !== "end_turn") {
        throw new Error(`Claude reply ended with stop_reason ${stop_reason}`);
      }
      const text = content.find(
        (block) => block.type === "text" && block.text !== undefined,
      )?.text;
      if (text === undefined) {
        throw new Error("Claude reply carried no text block");
      }
      // A fortune shows as one line, and a stray line break must not cost the
      // whole day's batch, so whitespace runs collapse to one space.
      const fortune = z
        .string()
        .transform((s) => s.replace(/\s+/g, " ").trim())
        .pipe(z.string().min(1));
      return z
        .object({ fortunes: z.array(fortune).min(1) })
        .parse(JSON.parse(text)).fortunes;
    },
  };
}
