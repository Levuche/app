-- Discard by an AI agent (app#1083): discard_draft_changes puts parts of
-- the draft, or all of it, back to the live version for the creator. The
-- copy kept for "Put the changes back" notes the agent's client id, so the
-- Publish screen says an agent discarded, not the person. NULL for a
-- discard pressed in Levuche.
ALTER TABLE discarded_drafts ADD COLUMN agent_client TEXT;
