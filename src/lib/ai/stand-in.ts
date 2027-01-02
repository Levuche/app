// A made-up AI for the tests (AI_STANDIN=1) and for working on the editor's
// box without Cloudflare. It answers as each company's AI does, and does what
// a few words in the request ask of it, so a test says what should happen:
//
// - "haiku down", "luna down", "every ai down": that AI has no credit
// - "be slow": each answer takes a second and a half; "take your time": five
// - "do nothing": answers without a change
// - "only say so": says it made a change, and made none
// - "leave out the number": adds a Message button nobody can use yet
// - "stop partway": changes one thing, then fails
// - anything else: adds a Text section with what was asked, changes the look
import type { AiBinding } from './chat.ts';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const noCredit = () =>
  Object.assign(
    new Error('2052: Insufficient unified billing balance for this request.'),
    { status: 402 }
  );

type Said = { role?: string; content?: unknown; tool_calls?: unknown };

const wordsIn = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .map((one) => String((one as Said & { text?: string }).text ?? ''))
          .join(' ')
      : '';

export function standInAi(): AiBinding {
  return {
    async run(model, input) {
      const messages = (input.messages ?? []) as Said[];
      const asked = wordsIn(
        messages.find((one) => one.role === 'user')?.content
      );
      const turn = messages.filter((one) => one.role === 'assistant').length;
      const has = (words: string) => asked.toLowerCase().includes(words);
      if (has('be slow')) await wait(1500);
      if (has('take your time')) await wait(5000);
      if (
        has('every ai down') ||
        (model.startsWith('anthropic/') && has('haiku down')) ||
        (model.startsWith('openai/') && has('luna down'))
      )
        throw noCredit();
      if (turn === 1 && has('stop partway')) throw new Error('3040: Capacity');

      const calls =
        turn === 0 && !has('do nothing') && !has('only say so')
          ? [
              {
                name: 'add_section',
                input: has('leave out the number')
                  ? {
                      type: 'message-card',
                      settings: { channel: 'sms', name: 'Text me' },
                    }
                  : {
                      type: 'text-block',
                      settings: { text: asked.slice(0, 200) },
                    },
              },
              ...(has('stop partway')
                ? []
                : [{ name: 'set_design', input: { look: 'soft' } }]),
            ]
          : [];
      const text = calls.length
        ? ''
        : has('do nothing')
          ? 'I didn’t change anything. What would you like?'
          : has('only say so')
            ? 'I’ve updated your menu.'
            : 'I added what you asked for. Look it over.';
      return model.startsWith('anthropic/')
        ? {
            content: [
              ...(text ? [{ type: 'text', text }] : []),
              ...calls.map((call, at) => ({
                type: 'tool_use',
                id: `t${turn}-${at}`,
                ...call,
              })),
            ],
            stop_reason: calls.length ? 'tool_use' : 'end_turn',
            usage: {
              input_tokens: 200,
              cache_read_input_tokens: 1000,
              cache_creation_input_tokens: 300,
              output_tokens: 100,
            },
          }
        : {
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: text || null,
                  tool_calls: calls.map((call, at) => ({
                    id: `c${turn}-${at}`,
                    type: 'function',
                    function: {
                      name: call.name,
                      arguments: JSON.stringify(call.input),
                    },
                  })),
                },
                finish_reason: calls.length ? 'tool_calls' : 'stop',
              },
            ],
            usage: { prompt_tokens: 1500, completion_tokens: 100 },
          };
    },
  };
}
