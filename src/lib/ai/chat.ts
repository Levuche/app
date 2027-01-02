// Talking to one AI with tools, whichever company's: the two ways the AIs
// take a conversation (OpenAI's chat completions, which Cloudflare's own
// models take too, and Anthropic's messages) behind one small interface, so
// run.ts never knows which AI it has.
import { PROVIDERS, type ProviderId, type Used } from './providers.ts';

/** The Worker's AI binding, as far as it's used here. */
export interface AiBinding {
  run(
    model: string,
    input: Record<string, unknown>,
    options?: Record<string, unknown>
  ): Promise<unknown>;
}

export interface ChatTool {
  name: string;
  description: string;
  /** JSON Schema of an object. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** What it sent, or null when that wasn't readable JSON. */
  input: Record<string, unknown> | null;
}

export interface Turn {
  /** What it said, apart from its tool calls. */
  text: string;
  calls: ToolCall[];
  used: Used;
  /** It ran out of room, so its last words or call may be cut off. */
  cut: boolean;
}

export interface Chat {
  /** Asks the AI for its next turn. */
  next(): Promise<Turn>;
  /** Gives it what its tool calls answered, in the same order. */
  answer(results: { call: ToolCall; text: string; failed: boolean }[]): void;
  /** Tells it something more, once it stopped calling tools. */
  tell(words: string): void;
}

/** Why an AI couldn't answer (ai_providers.resting_for). */
export type Trouble = 'credit' | 'busy' | 'gone' | 'refused' | 'error';

export class AiTrouble extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble, message: string) {
    super(message);
    this.name = 'AiTrouble';
    this.trouble = trouble;
  }
}

/** The most one turn may write. A page's sections come a few at a time. */
export const MAX_TURN_TOKENS = 6000;
/** How long one turn may take. */
export const TURN_MS = 60_000;

/**
 * What kind of trouble an error from the binding is. Cloudflare's own codes
 * (AI Gateway's Troubleshooting page): 2052 and 2021 no credit, 2049 credit
 * not usable, 2018 and 3040 too many at once, 5007 and 5028 no such model.
 */
export function troubleOf(error: unknown): Trouble {
  if (error instanceof AiTrouble) return error.trouble;
  const words = error instanceof Error ? error.message : String(error);
  const status = (error as { status?: unknown; statusCode?: unknown }) ?? {};
  const code = Number(status.status ?? status.statusCode) || 0;
  if (
    code === 402 ||
    /\b(2052|2021|2049|2044)\b|insufficient|unified billing (is )?not|payment/i.test(
      words
    )
  )
    return 'credit';
  if (
    code === 429 ||
    /\b(2018|3040|3036|7005)\b|rate limit|capacity|too many|temporarily/i.test(
      words
    )
  )
    return 'busy';
  if (
    code === 410 ||
    /\b(5007|5028|6002)\b|no such model|deprecat|retired|not found/i.test(words)
  )
    return 'gone';
  return 'error';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown) =>
  typeof value === 'number' && value > 0 ? Math.floor(value) : 0;

function asInput(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (typeof value !== 'string') return null;
  if (!value.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** One call to the binding, given up on after TURN_MS. */
async function ask(
  ai: AiBinding,
  id: ProviderId,
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { model, needsCredit } = PROVIDERS[id];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      // Cloudflare's own AI is asked straight, which uses the free amount
      // each day first. The others go through AI Gateway, told to keep no
      // copy of what was said and to answer afresh.
      needsCredit
        ? ai.run(model, input, {
            gateway: { id: 'default', collectLog: false, skipCache: true },
          })
        : ai.run(model, input),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new AiTrouble('busy', 'No answer in time')),
          TURN_MS
        );
      }),
    ]);
    if (!isRecord(answer)) throw new AiTrouble('error', 'No answer');
    return answer;
  } finally {
    clearTimeout(timer);
  }
}

/** Starts a conversation: what the AI is told, then what the person asked. */
export function startChat(
  ai: AiBinding,
  id: ProviderId,
  { system, user, tools }: { system: string; user: string; tools: ChatTool[] }
): Chat {
  return PROVIDERS[id].speaks === 'messages'
    ? messagesChat(ai, id, system, user, tools)
    : completionsChat(ai, id, system, user, tools);
}

function completionsChat(
  ai: AiBinding,
  id: ProviderId,
  system: string,
  user: string,
  tools: ChatTool[]
): Chat {
  const messages: Record<string, unknown>[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  const sent = tools.map((tool) => ({ type: 'function', function: tool }));
  return {
    async next() {
      const answer = await ask(ai, id, {
        messages,
        tools: sent,
        // Thinking is paid for like writing and gains little here.
        ...(id === 'cloudflare'
          ? {
              max_tokens: MAX_TURN_TOKENS,
              chat_template_kwargs: { enable_thinking: false },
            }
          : {
              max_completion_tokens: MAX_TURN_TOKENS,
              reasoning_effort: 'low',
            }),
      });
      const choice = Array.isArray(answer.choices) ? answer.choices[0] : null;
      const message = isRecord(choice) ? choice.message : null;
      if (!isRecord(choice) || !isRecord(message))
        throw new AiTrouble('error', 'No choice in the answer');
      if (typeof message.refusal === 'string' && message.refusal)
        throw new AiTrouble('refused', 'The AI declined');
      const made = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      const calls = made.flatMap((call, at): ToolCall[] => {
        const fn = isRecord(call) ? call.function : null;
        if (!isRecord(call) || !isRecord(fn) || typeof fn.name !== 'string')
          return [];
        return [
          {
            id: typeof call.id === 'string' ? call.id : `call-${at}`,
            name: fn.name,
            input: asInput(fn.arguments),
          },
        ];
      });
      const text = typeof message.content === 'string' ? message.content : '';
      messages.push({
        role: 'assistant',
        content: text,
        ...(calls.length
          ? {
              tool_calls: calls.map((call) => ({
                id: call.id,
                type: 'function',
                // Sent back as JSON whatever came: an AI refuses a
                // conversation that holds a broken call.
                function: {
                  name: call.name,
                  arguments: JSON.stringify(call.input ?? {}),
                },
              })),
            }
          : {}),
      });
      const usage = isRecord(answer.usage) ? answer.usage : {};
      const details = isRecord(usage.prompt_tokens_details)
        ? usage.prompt_tokens_details
        : {};
      const cached = count(details.cached_tokens);
      const kept = count(details.cache_creation_tokens);
      return {
        text,
        calls,
        used: {
          in: Math.max(0, count(usage.prompt_tokens) - cached - kept),
          cached,
          kept,
          out: count(usage.completion_tokens),
        },
        cut: choice.finish_reason === 'length',
      };
    },
    answer(results) {
      for (const { call, text } of results)
        messages.push({ role: 'tool', tool_call_id: call.id, content: text });
    },
    tell(words) {
      messages.push({ role: 'user', content: words });
    },
  };
}

function messagesChat(
  ai: AiBinding,
  id: ProviderId,
  system: string,
  user: string,
  tools: ChatTool[]
): Chat {
  type Block = Record<string, unknown>;
  const messages: { role: 'user' | 'assistant'; content: Block[] }[] = [
    { role: 'user', content: [{ type: 'text', text: user }] },
  ];
  const sent = tools.map(({ name, description, parameters }) => ({
    name,
    description,
    input_schema: parameters,
  }));
  /** The last words said are kept, so the next call reads them for a tenth. */
  const withKept = () =>
    messages.map((message, at) =>
      at === messages.length - 1
        ? {
            ...message,
            content: message.content.map((block, i) =>
              i === message.content.length - 1
                ? { ...block, cache_control: { type: 'ephemeral' } }
                : block
            ),
          }
        : message
    );
  return {
    async next() {
      const answer = await ask(ai, id, {
        max_tokens: MAX_TURN_TOKENS,
        system,
        messages: withKept(),
        tools: sent,
        output_config: { effort: 'low' },
      });
      if (!Array.isArray(answer.content))
        throw new AiTrouble('error', 'No content in the answer');
      if (answer.stop_reason === 'refusal')
        throw new AiTrouble('refused', 'The AI declined');
      const content = answer.content.filter(isRecord);
      // Sent back as it came, its thinking included, as the API asks. An
      // answer with nothing in it isn't: the API refuses an empty one.
      if (content.length) messages.push({ role: 'assistant', content });
      const usage = isRecord(answer.usage) ? answer.usage : {};
      return {
        text: content
          .filter((block) => block.type === 'text')
          .map((block) => String(block.text ?? ''))
          .join('\n')
          .trim(),
        calls: content.flatMap((block): ToolCall[] =>
          block.type === 'tool_use' && typeof block.name === 'string'
            ? [
                {
                  id: String(block.id ?? ''),
                  name: block.name,
                  input: asInput(block.input),
                },
              ]
            : []
        ),
        used: {
          in: count(usage.input_tokens),
          cached: count(usage.cache_read_input_tokens),
          kept: count(usage.cache_creation_input_tokens),
          out: count(usage.output_tokens),
        },
        cut: answer.stop_reason === 'max_tokens',
      };
    },
    answer(results) {
      messages.push({
        role: 'user',
        content: results.map(({ call, text, failed }) => ({
          type: 'tool_result',
          tool_use_id: call.id,
          content: text,
          ...(failed ? { is_error: true } : {}),
        })),
      });
    },
    tell(words) {
      messages.push({ role: 'user', content: [{ type: 'text', text: words }] });
    },
  };
}
