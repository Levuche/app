// How every tool on /mcp describes itself (docs/AGENTS.md, "Words in a
// tool's description"). People read the first part, in the list of tools
// their AI app shows when it asks to connect or to run one, and on
// levuche.com/agents/tools. It says what the tool is for, whether Levuche
// asks the creator first, and when visitors see the change, in everyday
// words. The AI app reads the rest too: what to send, what comes back and
// which tool does the job next to this one.

/** What comes before "Details:" when a tool doesn't wait for the creator. */
export const WITHOUT_ASKING = {
  reads: 'It only looks and changes nothing, so Levuche doesn’t ask first.',
  draft:
    'Levuche doesn’t ask first, because visitors see no change until the site is published.',
} as const;

/** What starts the part written for the AI app. */
export const DETAILS = '\n\nDetails: ';

/**
 * A tool's description: what it is for, whether Levuche asks first and what
 * happens then (one of WITHOUT_ASKING, or its own words where neither is
 * true of it), and the details for the AI app.
 */
export function describeTool(
  what: string,
  asking: keyof typeof WITHOUT_ASKING | (string & {}),
  details: string
): string {
  const usual: Record<string, string> = WITHOUT_ASKING;
  const says = usual[asking] ?? asking;
  return `${what} ${says}${DETAILS}${details}`;
}
