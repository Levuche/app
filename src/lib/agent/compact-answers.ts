import type { McpToolDefinition } from '@buildbase/sdk/mcp';

/**
 * The same tool with its answer's text on one line. An answer goes out
 * twice, as data and as text for agents that read only text, and the SDK
 * indents the text: spaces were up to half of a long answer, and an agent
 * pays for each (#1498). A plain word, a request to confirm and an answer
 * already in its wire form go out as they are.
 */
export function compactAnswers<T extends McpToolDefinition<never, never>>(
  tool: T
): T {
  return {
    ...tool,
    async execute(input: never, ctx: never) {
      const answer: unknown = await tool.execute(input, ctx);
      if (typeof answer !== 'object' || answer === null) return answer;
      if (Array.isArray(answer) || 'resultType' in answer) return answer;
      if ('content' in answer && Array.isArray(answer.content)) return answer;
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(answer) }],
        structuredContent: answer as Record<string, unknown>,
      };
    },
  };
}
