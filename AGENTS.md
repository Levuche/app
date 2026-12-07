# Notes for AI coding agents

Any AI agent working in this repo (Claude Code, Codex, Cursor, Copilot or
another) follows `CLAUDE.md`: read it first. The two rules that matter
most:

1. **Roles first.** Before writing code for any feature, screen, server
   function, API route, agent tool or notice, plan its roles and
   permissions: which roles may do each new action or see each new kind
   of data, which permission checks it, and what everyone else sees. Use
   `docs/ROLES.md` and `.claude/skills/app-roles/SKILL.md`. Add the rows
   to the issue and to `docs/ROLES.md` in the same pull request, check
   them on the server, and fill "Roles and permissions" in the pull
   request. CI refuses a pull request without it. If a row isn't clear,
   ask the owner before building.
2. **Public repo.** Never commit secrets, tokens, client or account ids,
   emails or anyone's personal data.

(`docs/AGENTS.md` is a different thing: the MCP server that creators'
AI agents connect to.)
