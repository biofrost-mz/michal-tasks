-- Oddělené příznaky doručení pro e-mailovou a Web Push připomínku,
-- aby task-reminders mazáním remind_at nevyřadil push-notify.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS remind_email_sent_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS remind_push_sent_at timestamptz DEFAULT NULL;

CREATE INDEX IF NOT EXISTS tasks_remind_email_pending_idx
  ON public.tasks (remind_at)
  WHERE remind_at IS NOT NULL AND remind_email_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS tasks_remind_push_pending_idx
  ON public.tasks (remind_at)
  WHERE remind_at IS NOT NULL AND remind_push_sent_at IS NULL;

-- Kdykoli uživatel změní termín připomínky remind_at, automaticky vynulujeme příznaky doručení.
CREATE OR REPLACE FUNCTION public.reset_task_reminder_delivery_flags()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.remind_at IS DISTINCT FROM OLD.remind_at THEN
    NEW.remind_email_sent_at := NULL;
    NEW.remind_push_sent_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_reset_reminder_flags ON public.tasks;
CREATE TRIGGER trg_tasks_reset_reminder_flags
  BEFORE UPDATE OF remind_at ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.reset_task_reminder_delivery_flags();
