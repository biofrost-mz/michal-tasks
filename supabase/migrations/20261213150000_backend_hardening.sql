-- Atomické DB rate limiting RPC
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_user_id uuid,
  p_function_name text,
  p_max_per_hour integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window timestamptz := date_trunc('hour', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_count integer;
BEGIN
  IF p_user_id IS NULL OR p_function_name IS NULL OR p_max_per_hour IS NULL OR p_max_per_hour <= 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.ai_rate_limits (user_id, function_name, window_start, request_count)
  VALUES (p_user_id, p_function_name, v_window, 1)
  ON CONFLICT (user_id, function_name, window_start) DO UPDATE
    SET request_count = public.ai_rate_limits.request_count + 1,
        updated_at = now()
    WHERE public.ai_rate_limits.request_count < p_max_per_hour
  RETURNING request_count INTO v_count;

  RETURN v_count IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(uuid, text, integer) TO service_role;

-- Agregované počty úkolů pro admin přehled (nahrazuje N+1 dotazy)
CREATE OR REPLACE FUNCTION public.get_admin_task_counts()
RETURNS TABLE(user_id uuid, task_count bigint)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT created_by AS user_id, count(*)::bigint AS task_count
  FROM public.tasks
  WHERE created_by IS NOT NULL
  GROUP BY created_by;
$$;

REVOKE ALL ON FUNCTION public.get_admin_task_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_task_counts() TO service_role;

-- Výkonnostní indexy pro nejčastější dotazy (workspace board, připomínky, push, rate limit)
CREATE INDEX IF NOT EXISTS tasks_workspace_status_pos_idx
  ON public.tasks (workspace_id, status, position);

CREATE INDEX IF NOT EXISTS tasks_remind_at_pending_idx
  ON public.tasks (remind_at)
  WHERE remind_at IS NOT NULL AND status NOT IN ('done', 'deleted');

CREATE INDEX IF NOT EXISTS tasks_due_date_active_idx
  ON public.tasks (due_date, workspace_id)
  WHERE due_date IS NOT NULL AND status NOT IN ('done', 'deleted');

CREATE INDEX IF NOT EXISTS tasks_created_by_idx
  ON public.tasks (created_by)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS push_subscriptions_ws_user_idx
  ON public.push_subscriptions (workspace_id, user_id);

CREATE INDEX IF NOT EXISTS ai_rate_limits_window_start_idx
  ON public.ai_rate_limits (window_start);

-- Dokončení P1-5: bezpečné dohashování a odstranění plaintext sloupce token v workspace_invites
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'workspace_invites'
      AND column_name = 'token'
  ) THEN
    UPDATE public.workspace_invites
       SET token_hash = encode(extensions.digest(token, 'sha256'), 'hex')
     WHERE token_hash IS NULL
       AND token IS NOT NULL;

    ALTER TABLE public.workspace_invites DROP COLUMN token;
  END IF;
END $$;
