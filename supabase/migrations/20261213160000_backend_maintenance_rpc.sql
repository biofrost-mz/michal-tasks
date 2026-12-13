CREATE OR REPLACE FUNCTION public.cleanup_stale_backend_records()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate_limits integer := 0;
  v_error_logs integer := 0;
  v_invites integer := 0;
BEGIN
  DELETE FROM public.ai_rate_limits
   WHERE window_start < now() - interval '7 days';
  GET DIAGNOSTICS v_rate_limits = ROW_COUNT;

  DELETE FROM public.app_error_logs
   WHERE created_at < now() - interval '30 days';
  GET DIAGNOSTICS v_error_logs = ROW_COUNT;

  DELETE FROM public.workspace_invites
   WHERE (revoked_at IS NOT NULL OR (accepted_at IS NULL AND expires_at < now()))
     AND COALESCE(revoked_at, expires_at) < now() - interval '30 days';
  GET DIAGNOSTICS v_invites = ROW_COUNT;

  RETURN jsonb_build_object(
    'rate_limits_deleted', v_rate_limits,
    'error_logs_deleted', v_error_logs,
    'invites_deleted', v_invites
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_stale_backend_records() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_backend_records() TO service_role;
