-- Pevné search_path u pomocných funkcí, stejně jako u ostatních. Chování se nemění.
-- Návrat: alter function … reset search_path;
alter function public.current_user_is_system_admin() set search_path = public, pg_temp;
alter function public.is_system_admin(uuid) set search_path = public, pg_temp;
alter function public.user_admin_workspace_ids() set search_path = public, pg_temp;
alter function public.user_owner_workspace_ids() set search_path = public, pg_temp;
