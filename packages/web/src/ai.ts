import { type AiDraft, pickText, readAiDraft } from "@gamedev-org-kit/core";
import type { Org, Process } from "@gamedev-org-kit/schema";
import type { Lang } from "./i18n";

/**
 * The AI helper for plan drafts. It calls the Claude API straight from the browser with the
 * user's own API key: there is no server, and the key stays in this browser's storage.
 */

export const AI_MODEL = "claude-sonnet-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
const KEY_STORAGE = "gamedev-org-kit:anthropic-key";

export function loadApiKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

export function saveApiKey(key: string): void {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    // Storage can be off (private mode); the key then lasts only for this page.
  }
}

export class AiError extends Error {
  constructor(
    readonly kind: "auth" | "rate" | "network" | "no-answer" | "other",
    message: string,
  ) {
    super(message);
  }
}

const TOOL_NAME = "fill_plan_draft";

function tool(orgs: Org[], processes: Process[]) {
  return {
    name: TOOL_NAME,
    description:
      "Fills the plan draft form of a game-development planning tool from the user's description. " +
      "Call it exactly once. Pick the team size, the org chart template and process model that fit best " +
      "(only ids from the enums), months until launch, months of live operation after launch, and the " +
      "start month. Fill salary and budget only when the description states money; otherwise use null. " +
      "In note, say in one or two short sentences, in the user's language, what you chose and why.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "size",
        "org",
        "process",
        "devMonths",
        "liveMonths",
        "start",
        "salary",
        "budget",
        "note",
      ],
      properties: {
        size: {
          type: "string",
          enum: ["solo", "tiny", "indie", "mid", "large"],
          description: "solo: 1 person. tiny: 2-4. indie: 5-10. mid: dozens. large: 100 or more.",
        },
        org: { type: "string", enum: orgs.map((o) => o.id), description: "Org chart id." },
        process: {
          type: "string",
          enum: processes.map((p) => p.id),
          description: "Process model id.",
        },
        devMonths: { type: "integer", description: "Months from start until launch (1-120)." },
        liveMonths: {
          type: "integer",
          description: "Months of live operation after launch to plan for; 0 if not mentioned.",
        },
        start: {
          type: "string",
          description: "First month as YYYY-MM. Next month unless the description says otherwise.",
        },
        salary: {
          type: ["integer", "null"],
          description: "Average monthly cost per person in KRW, only if stated.",
        },
        budget: {
          type: ["integer", "null"],
          description: "Money available at the start in KRW, only if stated.",
        },
        note: {
          type: "string",
          description: "One or two short sentences: what was chosen and why.",
        },
      },
    },
  };
}

function catalog(orgs: Org[], processes: Process[], lang: Lang): string {
  const orgLines = orgs.map(
    (o) =>
      `- ${o.id}: ${pickText(o.name, lang)}${o.scale ? ` (scale ${o.scale})` : ""}${
        o.genre ? `, genre ${pickText(o.genre, lang)}` : ""
      }`,
  );
  const processLines = processes.map(
    (p) =>
      `- ${p.id}: ${pickText(p.name, lang)} (${p.style}${p.concurrent ? ", concurrent" : ""}): ${pickText(p.summary, lang)}`,
  );
  return `Org charts:\n${orgLines.join("\n")}\n\nProcess models:\n${processLines.join("\n")}`;
}

/** Asks the model to fill the draft answers from a one-line description. */
export async function draftWithAi({
  key,
  description,
  orgs,
  processes,
  lang,
  today,
  fetcher = fetch,
}: {
  key: string;
  description: string;
  orgs: Org[];
  processes: Process[];
  lang: Lang;
  today: string;
  fetcher?: typeof fetch;
}): Promise<AiDraft> {
  let response: Response;
  try {
    response = await fetcher(API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": API_VERSION,
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: AI_MODEL,
        max_tokens: 2048,
        system:
          "You help a game developer start a project plan in an org-chart and process tool. " +
          `Today is ${today}. Choose only from these options.\n\n${catalog(orgs, processes, lang)}\n\n` +
          `Use the ${TOOL_NAME} tool to fill the form. Reply in ${lang === "ko" ? "Korean" : "English"}.`,
        tools: [tool(orgs, processes)],
        messages: [
          {
            role: "user",
            content: `${description}\n\nFill the plan draft with the ${TOOL_NAME} tool.`,
          },
        ],
      }),
    });
  } catch (e) {
    throw new AiError("network", e instanceof Error ? e.message : String(e));
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const kind =
      response.status === 401 || response.status === 403
        ? "auth"
        : response.status === 429 || response.status === 529
          ? "rate"
          : "other";
    throw new AiError(kind, `${response.status} ${text.slice(0, 300)}`);
  }
  const body = (await response.json()) as {
    content?: { type: string; name?: string; input?: unknown }[];
  };
  const call = body.content?.find((block) => block.type === "tool_use" && block.name === TOOL_NAME);
  if (!call) throw new AiError("no-answer", "The model did not fill the form.");
  return readAiDraft(call.input, {
    orgIds: orgs.map((o) => o.id),
    processIds: processes.map((p) => p.id),
  });
}
