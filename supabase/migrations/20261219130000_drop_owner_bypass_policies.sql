-- P0 RLS: obsah prostoru musí vždy hlídat členství (18. 12. 2026).
--
-- Starší permisivní pravidla *_own (owner = auth.uid()) na tasks, projects, tags
-- a task_tags obcházela členství v prostoru:
--   * kdokoli přihlášený mohl VLOŽIT úkol/projekt/štítek do libovolného
--     workspace_id (stačilo owner = já) – zápis do cizího prostoru,
--   * viewer mohl upravovat a vkládat vlastní obsah,
--   * odebraný člen dál viděl, upravoval a mazal obsah, který v prostoru založil,
--   * vazby task_tags šlo vkládat k cizím úkolům.
-- Platná pravidla podle workspace_id (tasks_select/insert/update/delete,
-- projects_*, tags_*, task_tags_* a starší can_write/is_workspace_member) zůstávají,
-- takže owner/admin/member v aplikaci nic neztratí. Řádky bez workspace_id:
-- tasks 0, projects 2, tags 10 (aplikace je nenačítá – filtruje podle prostoru).
--
-- attachments: z "Manage attachments" / "View attachments" se odstraňuje větev
-- workspace_id IS NULL (přístup kohokoli k přílohám bez prostoru; v DB 0 řádků).
--
-- Rollback: supabase/rollbacks/20261219130000_drop_owner_bypass_policies.rollback.sql
-- Test: scripts/rls-live/check-team.mjs (sekce „Vlastní obsah autora“)

BEGIN;

DROP POLICY IF EXISTS "Manage attachments" ON public.attachments;
DROP POLICY IF EXISTS "View attachments" ON public.attachments;
DROP POLICY IF EXISTS projects_delete_own ON public.projects;
DROP POLICY IF EXISTS projects_insert_own ON public.projects;
DROP POLICY IF EXISTS projects_select_own ON public.projects;
DROP POLICY IF EXISTS projects_update_own ON public.projects;
DROP POLICY IF EXISTS projects_write_own ON public.projects;
DROP POLICY IF EXISTS tags_delete_own ON public.tags;
DROP POLICY IF EXISTS tags_insert_own ON public.tags;
DROP POLICY IF EXISTS tags_select_own ON public.tags;
DROP POLICY IF EXISTS tags_update_own ON public.tags;
DROP POLICY IF EXISTS tags_write_own ON public.tags;
DROP POLICY IF EXISTS task_tags_delete_own ON public.task_tags;
DROP POLICY IF EXISTS task_tags_insert_own ON public.task_tags;
DROP POLICY IF EXISTS task_tags_select_own ON public.task_tags;
DROP POLICY IF EXISTS task_tags_write_own ON public.task_tags;
DROP POLICY IF EXISTS tasks_delete_own ON public.tasks;
DROP POLICY IF EXISTS tasks_insert_own ON public.tasks;
DROP POLICY IF EXISTS tasks_select_own ON public.tasks;
DROP POLICY IF EXISTS tasks_update_own ON public.tasks;
DROP POLICY IF EXISTS tasks_write_own ON public.tasks;

CREATE POLICY "Manage attachments" ON public.attachments FOR ALL
  USING (can_write(workspace_id, auth.uid()))
  WITH CHECK (can_write(workspace_id, auth.uid()));
CREATE POLICY "View attachments" ON public.attachments FOR SELECT
  USING (is_workspace_member(workspace_id, auth.uid()));

COMMIT;
