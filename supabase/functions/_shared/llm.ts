// LLM provider abstraction. Wired to Anthropic's Messages API (Claude).
// Model IDs are read from secrets (see below) so swapping to a different
// Claude model tier is a config change, not a code deploy.
//
// Callers still speak the common chat shape (role: system/user/assistant,
// content: string or text/image parts). This module converts that to
// Anthropic's format: the system prompt becomes a top-level `system` field,
// and image_url data URLs become base64 image blocks.

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';

// Model IDs, resolved from secrets with sensible defaults. Override without
// redeploying, e.g.:
//   supabase secrets set ANTHROPIC_PLAN_MODEL=claude-opus-5-5
// Defaults: Sonnet for plan generation and photo analysis (quality matters),
// Haiku for fast, cheap chat replies.
export const PLAN_MODEL = Deno.env.get('ANTHROPIC_PLAN_MODEL')?.trim() || 'claude-sonnet-5';
export const CHAT_MODEL =
  Deno.env.get('ANTHROPIC_CHAT_MODEL')?.trim() || 'claude-haiku-4-5-20251001';
export const FALLBACK_MODEL =
  Deno.env.get('ANTHROPIC_FALLBACK_MODEL')?.trim() || 'claude-haiku-4-5-20251001';
// Claude models accept image input natively.
export const VISION_MODEL = Deno.env.get('ANTHROPIC_VISION_MODEL')?.trim() || 'claude-sonnet-5';

/** A plain text segment of a message. */
export interface TextContentPart {
  type: 'text';
  text: string;
}

/** An image segment — a base64 data URL or a public https URL. */
export interface ImageContentPart {
  type: 'image_url';
  image_url: { url: string };
}

/**
 * Message content is either a plain string (the common text case) or an array
 * of text/image parts (vision requests).
 */
export type MessageContent = string | Array<TextContentPart | ImageContentPart>;

export interface MessagePart {
  role: 'system' | 'user' | 'assistant';
  content: MessageContent;
}

export interface CallOptions {
  model: string;
  maxTokens: number;
  messages: MessagePart[];
  temperature?: number;
  /** When true, asks for JSON-only output. Anthropic has no JSON-mode flag, so
   *  this appends an instruction to the system prompt; parseJsonFromLLM()
   *  still handles stray fences/prose. */
  jsonMode?: boolean;
  /** Models to try (in order) if `model` fails because it's unavailable
   *  (404 not_found) or rate limited (429). Lets an unavailable or over-limit
   *  primary model degrade to a working one instead of failing outright. */
  fallbackModels?: string[];
}

export interface LLMResponse {
  text: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

/** Anthropic Messages API response shape we care about. */
interface AnthropicResponse {
  content: Array<{ type: string; text?: string }>;
  usage: { input_tokens: number; output_tokens: number };
}

type AnthropicImageBlock =
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'image'; source: { type: 'url'; url: string } };
type AnthropicContentBlock = { type: 'text'; text: string } | AnthropicImageBlock;

/** Converts a data: URL or https URL into an Anthropic image block. */
function toImageBlock(url: string): AnthropicImageBlock {
  const m = url.match(/^data:([^;]+);base64,(.*)$/s);
  if (m) {
    return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
  }
  return { type: 'image', source: { type: 'url', url } };
}

function toAnthropicContent(content: MessageContent): string | AnthropicContentBlock[] {
  if (typeof content === 'string') return content;
  return content.map((part): AnthropicContentBlock => {
    if (part.type === 'text') return { type: 'text', text: part.text };
    return toImageBlock(part.image_url.url);
  });
}

export async function callLLM(opts: CallOptions): Promise<LLMResponse> {
  // Defensively sanitize the API key. HTTP headers are ByteStrings — they
  // can't contain newlines, carriage returns, smart quotes or anything
  // outside 0x20-0x7E.
  const rawKey = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
  const apiKey = rawKey.trim().replace(/[^\x20-\x7E]/g, '');

  if (!apiKey) {
    throw new Error(
      `ANTHROPIC_API_KEY not configured (raw length=${rawKey.length}, cleaned length=${apiKey.length})`,
    );
  }
  if (apiKey.length < 20) {
    throw new Error(
      `ANTHROPIC_API_KEY looks too short (cleaned length=${apiKey.length}). ` +
        `Set the full secret with: supabase secrets set ANTHROPIC_API_KEY=sk-ant-...`,
    );
  }
  if (!apiKey.startsWith('sk-ant-')) {
    throw new Error(
      `ANTHROPIC_API_KEY format unexpected (starts with "${apiKey.slice(0, 6)}"). ` +
        `Anthropic keys start with "sk-ant-". Did you paste the wrong key?`,
    );
  }

  // Anthropic takes the system prompt as a top-level field, not a message.
  const systemParts = opts.messages
    .filter((m) => m.role === 'system')
    .map((m) => (typeof m.content === 'string' ? m.content : ''));
  if (opts.jsonMode) {
    systemParts.push('Respond with a single valid JSON object and nothing else.');
  }
  const system = systemParts.filter(Boolean).join('\n\n');

  const messages = opts.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: toAnthropicContent(m.content),
    }));

  // Try the primary model, then any fallbacks — but only fall through when the
  // failure looks model-specific (not found) or rate limited. Other failures
  // (auth, server error) aren't model-specific, so we surface them immediately.
  const models = [opts.model, ...(opts.fallbackModels ?? [])].filter(Boolean);
  let lastError = '';

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    // No `temperature`: some current Claude models reject it as deprecated, so
    // we rely on the model default. `opts.temperature` is kept for call-site
    // compatibility but intentionally not sent.
    // Extended thinking is off: these are structured-output tasks, and on
    // some Claude models thinking can consume the whole max_tokens budget
    // before any text is produced.
    const body: Record<string, unknown> = {
      model,
      max_tokens: opts.maxTokens,
      messages,
      thinking: { type: 'disabled' },
    };
    if (system) body.system = system;

    const resp = await fetch(ANTHROPIC_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (resp.ok) {
      const data = (await resp.json()) as AnthropicResponse & { stop_reason?: string };
      const text = (data.content ?? [])
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('');
      if (!text) {
        const types = (data.content ?? []).map((b) => b.type).join(',') || 'none';
        throw new Error(
          `Anthropic returned no text (model ${model}, stop_reason=${data.stop_reason ?? '?'}, blocks=${types})`,
        );
      }
      return {
        text,
        usage: {
          input_tokens: data.usage?.input_tokens ?? 0,
          output_tokens: data.usage?.output_tokens ?? 0,
        },
      };
    }

    const text = await resp.text();
    lastError = `Anthropic API ${resp.status} (model ${model}): ${text}`;
    const modelUnavailable =
      resp.status === 404 || /not_found_error|model.*not found/i.test(text);
    const rateLimited = resp.status === 429 || /rate_limit_error/i.test(text);
    const hasNext = i < models.length - 1;
    if ((modelUnavailable || rateLimited) && hasNext) {
      console.warn(
        `[llm] model "${model}" unavailable/rate-limited, falling back to "${models[i + 1]}"`,
      );
      continue;
    }
    throw new Error(lastError);
  }

  throw new Error(lastError || 'callLLM: no model configured');
}

/**
 * Parse JSON out of an LLM response. Handles:
 *  - bare JSON object (the common case with jsonMode)
 *  - JSON wrapped in ```json ... ``` fences (fallback)
 *  - JSON embedded in surrounding prose
 *
 * Returns null on failure.
 */
export function parseJsonFromLLM(text: string): unknown | null {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {}
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
  if (fence) {
    try {
      return JSON.parse(fence[1]);
    } catch {}
  }
  const objMatch = trimmed.match(/\{[\s\S]+\}/);
  if (objMatch) {
    try {
      return JSON.parse(objMatch[0]);
    } catch {}
  }
  return null;
}
