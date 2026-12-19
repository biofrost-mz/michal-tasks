-- Legacy messages remain in the shared conversation (NULL thread_id).
-- No changes to grants, RLS or existing content.
ALTER TABLE public.project_chats
  ADD COLUMN IF NOT EXISTS thread_id uuid,
  ADD COLUMN IF NOT EXISTS chat_context jsonb;

CREATE INDEX IF NOT EXISTS project_chats_scope_time_idx
  ON public.project_chats (workspace_id, project_id, created_at DESC, role ASC, id DESC);
