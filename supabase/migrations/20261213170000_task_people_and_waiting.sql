ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS waiting_for text,
  ADD COLUMN IF NOT EXISTS collaborators text[] NOT NULL DEFAULT '{}';
