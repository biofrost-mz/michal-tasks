-- Odebrání veřejného spouštění SECURITY DEFINER funkcí (etapa 8, Claude, 18. 12. 2026).
-- Supabase uděluje EXECUTE přímo rolím anon a authenticated, takže dřívější
-- REVOKE ... FROM PUBLIC (20261213150000, 20261213160000) přístup neodebral.
-- Ověřeno živě: anonymní volání get_admin_task_counts vrátilo ID všech uživatelů
-- s počty úkolů; anon mohl vyčerpat AI limit libovolného uživatele a spustit úklid.

-- 1) Jen backend (service_role): administrace, AI limity, noční úklid.
REVOKE EXECUTE ON FUNCTION public.get_admin_task_counts() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_and_increment_rate_limit(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_ai_rate_limit(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_stale_backend_records() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_task_counts() TO service_role;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_ai_rate_limit(uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_backend_records() TO service_role;

-- 2) Jen přihlášení: pomocné funkce RLS a akce účtu. Nepřihlášený je nepotřebuje
--    (nečte žádná data) a nemá jimi zjišťovat členství ani role cizích účtů.
REVOKE EXECUTE ON FUNCTION public.can_write(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_workspace_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.workspace_role(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_system_admin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_user_is_system_admin() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_admin_workspace_ids() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_owner_workspace_ids() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_inbox_webhook_token(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_write(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_workspace_member(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.workspace_role(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_system_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_is_system_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_admin_workspace_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_owner_workspace_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_inbox_webhook_token(uuid, text) TO authenticated, service_role;
