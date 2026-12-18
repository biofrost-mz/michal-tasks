-- Návrat do stavu před 20261219160000 (EXECUTE pro anon a authenticated).
GRANT EXECUTE ON FUNCTION public.get_admin_task_counts() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(uuid, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_ai_rate_limit(uuid, text, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_backend_records() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_write(uuid, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.workspace_role(uuid, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.is_system_admin(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.current_user_is_system_admin() TO anon;
GRANT EXECUTE ON FUNCTION public.user_admin_workspace_ids() TO anon;
GRANT EXECUTE ON FUNCTION public.user_owner_workspace_ids() TO anon;
GRANT EXECUTE ON FUNCTION public.create_inbox_webhook_token(uuid, text) TO anon;
