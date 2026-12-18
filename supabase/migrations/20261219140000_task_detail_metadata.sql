-- Additive detail metadata. Existing waiting_for text remains the compatibility
-- summary for older clients, notifications and AI. No change to workspace RLS.
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS estimate_minutes integer,
  ADD COLUMN IF NOT EXISTS waiting_context jsonb;

ALTER TABLE public.tasks
  ADD CONSTRAINT tasks_estimate_minutes_positive
    CHECK (estimate_minutes IS NULL OR estimate_minutes > 0),
  ADD CONSTRAINT tasks_waiting_context_shape
    CHECK (waiting_context IS NULL OR (
      jsonb_typeof(waiting_context) = 'object'
      AND waiting_context ?& ARRAY['people', 'reason', 'summary']
      AND jsonb_typeof(waiting_context->'people') = 'array'
      AND jsonb_typeof(waiting_context->'reason') = 'string'
      AND jsonb_typeof(waiting_context->'summary') = 'string'
    ));
