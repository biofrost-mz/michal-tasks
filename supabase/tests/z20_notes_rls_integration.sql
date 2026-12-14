-- Izolovaný PostgreSQL integrační test pro migraci Z20 (20261214120000_z20_consolidate_notes_rls.sql).
-- Spouští se v CI nad čistou databází Postgres 16 bez zásahu do živé Supabase DB.

\set ON_ERROR_STOP on

-- 1. Minimální Supabase stub (`auth` schéma, role `anon`, `authenticated`, `service_role`)
CREATE SCHEMA IF NOT EXISTS auth;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, service_role;

-- 2. Schéma dotčených tabulek (minimální ekvivalent produkčních tabulek)
CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE public.workspace_members (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE public.projects (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
  title text NOT NULL,
  status text NOT NULL DEFAULT 'todo'
);

CREATE TABLE public.notes (
  id uuid PRIMARY KEY,
  workspace_id uuid,
  owner uuid,
  created_by uuid,
  title text NOT NULL DEFAULT '',
  content text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft'
);

CREATE TABLE public.tags (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
  name text NOT NULL
);

CREATE TABLE public.quick_todos (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
  text text NOT NULL
);

CREATE TABLE public.attachments (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id),
  name text NOT NULL
);

-- 3. Výchozí (pre-Z20) granty, helpery a 7 permisivních politik na public.notes
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notes, public.tasks, public.projects, public.tags, public.quick_todos, public.attachments TO authenticated;

CREATE OR REPLACE FUNCTION public.user_workspace_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid();
$$;
GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.user_editor_workspace_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'member');
$$;
GRANT EXECUTE ON FUNCTION public.user_editor_workspace_ids() TO anon, authenticated, service_role;

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_todos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

-- 4 kanonické + 3 starší politiky na notes (stav před Z20)
CREATE POLICY "notes_select" ON public.notes FOR SELECT USING (workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "notes_insert" ON public.notes FOR INSERT WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));
CREATE POLICY "notes_update" ON public.notes FOR UPDATE USING (workspace_id = ANY(public.user_editor_workspace_ids())) WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));
CREATE POLICY "notes_delete" ON public.notes FOR DELETE USING (workspace_id = ANY(public.user_editor_workspace_ids()));
CREATE POLICY "Manage notes" ON public.notes FOR ALL USING (workspace_id IS NULL OR workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "View notes" ON public.notes FOR SELECT USING (workspace_id IS NULL OR workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "owner" ON public.notes FOR ALL USING (owner = auth.uid()) WITH CHECK (owner = auth.uid());

-- Závislé tabulky používající stejné helpery
CREATE POLICY "tasks_select" ON public.tasks FOR SELECT USING (workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "tasks_insert" ON public.tasks FOR INSERT WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));
CREATE POLICY "tasks_update" ON public.tasks FOR UPDATE USING (workspace_id = ANY(public.user_editor_workspace_ids())) WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

CREATE POLICY "projects_select" ON public.projects FOR SELECT USING (workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "projects_insert" ON public.projects FOR INSERT WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

CREATE POLICY "tags_select" ON public.tags FOR SELECT USING (workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "tags_insert" ON public.tags FOR INSERT WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

CREATE POLICY "quick_todos_select" ON public.quick_todos FOR SELECT USING (workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "quick_todos_insert" ON public.quick_todos FOR INSERT WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

CREATE POLICY "attachments_select" ON public.attachments FOR SELECT USING (workspace_id = ANY(public.user_workspace_ids()));
CREATE POLICY "attachments_insert" ON public.attachments FOR INSERT WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

-- 4. Anonymizovaná testovací data
INSERT INTO public.workspaces (id, name) VALUES
  ('11111111-1111-1111-1111-111111111111', 'WS 1'),
  ('22222222-2222-2222-2222-222222222222', 'WS 2');

-- Uživatelé:
--   editor_u:   aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1 (member ve WS 1)
--   viewer_u:   aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2 (viewer ve WS 1)
--   former_u:   aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3 (bývalý člen WS 1)
--   stranger_u: aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4 (owner ve WS 2, cizí pro WS 1)
INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'member'),
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'viewer'),
  ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'owner');

INSERT INTO public.notes (id, workspace_id, owner, created_by, title, content) VALUES
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Poznámka editora', 'Text 1'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'Dřívější poznámka viewera', 'Text 2'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'Dřívější poznámka bývalého člena', 'Text 3'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb4', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'Poznámka WS 2', 'Text 4');

INSERT INTO public.tasks (id, workspace_id, title) VALUES ('cccccccc-cccc-cccc-cccc-ccccccccccc1', '11111111-1111-1111-1111-111111111111', 'Úkol WS 1');
INSERT INTO public.projects (id, workspace_id, name) VALUES ('dddddddd-dddd-dddd-dddd-ddddddddddd1', '11111111-1111-1111-1111-111111111111', 'Projekt WS 1');
INSERT INTO public.tags (id, workspace_id, name) VALUES ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', '11111111-1111-1111-1111-111111111111', 'Tag WS 1');
INSERT INTO public.quick_todos (id, workspace_id, text) VALUES ('ffffffff-ffff-ffff-ffff-fffffffffff1', '11111111-1111-1111-1111-111111111111', 'Položka WS 1');
INSERT INTO public.attachments (id, workspace_id, name) VALUES ('99999999-9999-9999-9999-999999999991', '11111111-1111-1111-1111-111111111111', 'soubor.txt');

-- 5. Aplikace skutečné migrační Z20
\i supabase/migrations/20261214120000_z20_consolidate_notes_rls.sql

-- 6. Ověření metadat po migraci (politiky, search_path, EXECUTE granty, zachování dat)
DO $$
DECLARE
  pol_count integer;
  note_count integer;
  fn_rec record;
BEGIN
  SELECT COUNT(*) INTO pol_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notes';
  IF pol_count <> 4 THEN
    RAISE EXCEPTION 'Expected 4 policies on public.notes, got %', pol_count;
  END IF;

  SELECT COUNT(*) INTO note_count FROM public.notes;
  IF note_count <> 4 THEN
    RAISE EXCEPTION 'Expected all 4 notes preserved, got %', note_count;
  END IF;

  FOR fn_rec IN
    SELECT proname, prosecdef, proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND proname IN ('user_workspace_ids', 'user_editor_workspace_ids')
  LOOP
    IF NOT fn_rec.prosecdef THEN
      RAISE EXCEPTION '% must be SECURITY DEFINER', fn_rec.proname;
    END IF;
    IF fn_rec.proconfig IS NULL OR NOT ('search_path=""' = ANY(fn_rec.proconfig)) THEN
      RAISE EXCEPTION '% must set search_path = '''', got %', fn_rec.proname, fn_rec.proconfig;
    END IF;
  END LOOP;

  IF has_function_privilege('anon', 'public.user_workspace_ids()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must NOT have EXECUTE on user_workspace_ids()';
  END IF;
  IF has_function_privilege('anon', 'public.user_editor_workspace_ids()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must NOT have EXECUTE on user_editor_workspace_ids()';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.user_workspace_ids()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must have EXECUTE on user_workspace_ids()';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.user_editor_workspace_ids()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must have EXECUTE on user_editor_workspace_ids()';
  END IF;
END $$;

-- 7. Regresní matice přístupů pro role: anon, cizí uživatel, bývalý člen, viewer, editor + pg_temp test + závislé tabulky

-- 7a. ANON: permission denied na tabulce i funkcích
DO $$
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM * FROM public.notes;
    RAISE EXCEPTION 'anon SELECT on notes should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.user_workspace_ids();
    RAISE EXCEPTION 'anon EXECUTE user_workspace_ids() should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.user_editor_workspace_ids();
    RAISE EXCEPTION 'anon EXECUTE user_editor_workspace_ids() should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
END $$;

-- 7b. CIZÍ UŽIVATEL (stranger_u, owner ve WS 2): nevidí WS 1, INSERT 42501, UPDATE/DELETE = 0 řádků
DO $$
DECLARE
  cnt integer;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', true);

  SELECT COUNT(*) INTO cnt FROM public.notes WHERE workspace_id = '11111111-1111-1111-1111-111111111111';
  IF cnt <> 0 THEN RAISE EXCEPTION 'stranger saw % notes in WS 1', cnt; END IF;

  BEGIN
    INSERT INTO public.notes (id, workspace_id, owner, title)
    VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb9', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'Hack');
    RAISE EXCEPTION 'stranger INSERT into WS 1 should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.notes SET title = 'X' WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 0 THEN RAISE EXCEPTION 'stranger UPDATE affected % rows', cnt; END IF;

  DELETE FROM public.notes WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 0 THEN RAISE EXCEPTION 'stranger DELETE affected % rows', cnt; END IF;

  RESET ROLE;
END $$;

-- 7c. BÝVALÝ ČLEN (former_u): ani svou dřívější poznámku nevidí, nezmění ani nesmaže
DO $$
DECLARE
  cnt integer;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', true);

  SELECT COUNT(*) INTO cnt FROM public.notes;
  IF cnt <> 0 THEN RAISE EXCEPTION 'former member saw % notes', cnt; END IF;

  BEGIN
    INSERT INTO public.notes (id, workspace_id, owner, title)
    VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb8', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'Hack');
    RAISE EXCEPTION 'former member INSERT should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.notes SET title = 'X' WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 0 THEN RAISE EXCEPTION 'former member UPDATE affected % rows', cnt; END IF;

  DELETE FROM public.notes WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 0 THEN RAISE EXCEPTION 'former member DELETE affected % rows', cnt; END IF;

  RESET ROLE;
END $$;

-- 7d. VIEWER (viewer_u): čte WS 1 (3 poznámky), nevidí WS 2, nesmí INSERT/UPDATE/DELETE ani vlastní dřívější poznámku + pg_temp test
DO $$
DECLARE
  cnt integer;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', true);

  -- pg_temp shadowing pokus nesmí přepsat public.workspace_members
  CREATE TEMP TABLE workspace_members (workspace_id uuid, user_id uuid, role text);
  INSERT INTO pg_temp.workspace_members VALUES ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'owner');

  SELECT COUNT(*) INTO cnt FROM public.notes;
  IF cnt <> 3 THEN RAISE EXCEPTION 'viewer expected 3 notes in WS 1 (and not WS 2 via pg_temp), got %', cnt; END IF;

  BEGIN
    INSERT INTO public.notes (id, workspace_id, owner, title)
    VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb7', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'Viewer write');
    RAISE EXCEPTION 'viewer INSERT should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.notes SET title = 'Changed by viewer' WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 0 THEN RAISE EXCEPTION 'viewer UPDATE on own previous note affected % rows', cnt; END IF;

  DELETE FROM public.notes WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 0 THEN RAISE EXCEPTION 'viewer DELETE on own previous note affected % rows', cnt; END IF;

  -- Závislé tabulky pro viewera: SELECT funguje, INSERT blokován
  SELECT COUNT(*) INTO cnt FROM public.tasks;
  IF cnt <> 1 THEN RAISE EXCEPTION 'viewer SELECT on tasks expected 1, got %', cnt; END IF;
  BEGIN
    INSERT INTO public.tasks (id, workspace_id, title) VALUES ('cccccccc-cccc-cccc-cccc-ccccccccccc9', '11111111-1111-1111-1111-111111111111', 'Viewer task');
    RAISE EXCEPTION 'viewer INSERT on tasks should fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  DROP TABLE pg_temp.workspace_members;
  RESET ROLE;
END $$;

-- 7e. EDITOR (editor_u): plný CRUD v WS 1, blokace přesunu do WS 2 + funkčnost všech závislých tabulek
DO $$
DECLARE
  cnt integer;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', true);

  SELECT COUNT(*) INTO cnt FROM public.notes;
  IF cnt <> 3 THEN RAISE EXCEPTION 'editor expected 3 notes, got %', cnt; END IF;

  INSERT INTO public.notes (id, workspace_id, owner, title)
  VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb5', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Nová editora');

  UPDATE public.notes SET title = 'Upravená editora' WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb5';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 1 THEN RAISE EXCEPTION 'editor UPDATE affected % rows', cnt; END IF;

  BEGIN
    UPDATE public.notes SET workspace_id = '22222222-2222-2222-2222-222222222222' WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb5';
    RAISE EXCEPTION 'editor cross-workspace move should fail WITH CHECK';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  DELETE FROM public.notes WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb5';
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt <> 1 THEN RAISE EXCEPTION 'editor DELETE affected % rows', cnt; END IF;

  -- Ověření závislých tabulek s upravenými helpery (tasks, projects, tags, quick_todos, attachments)
  INSERT INTO public.tasks (id, workspace_id, title) VALUES ('cccccccc-cccc-cccc-cccc-ccccccccccc2', '11111111-1111-1111-1111-111111111111', 'Nový úkol');
  UPDATE public.tasks SET title = 'Upravený úkol' WHERE id = 'cccccccc-cccc-cccc-cccc-ccccccccccc2';
  INSERT INTO public.projects (id, workspace_id, name) VALUES ('dddddddd-dddd-dddd-dddd-ddddddddddd2', '11111111-1111-1111-1111-111111111111', 'Nový projekt');
  INSERT INTO public.tags (id, workspace_id, name) VALUES ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee2', '11111111-1111-1111-1111-111111111111', 'Nový tag');
  INSERT INTO public.quick_todos (id, workspace_id, text) VALUES ('ffffffff-ffff-ffff-ffff-fffffffffff2', '11111111-1111-1111-1111-111111111111', 'Nová položka');
  INSERT INTO public.attachments (id, workspace_id, name) VALUES ('99999999-9999-9999-9999-999999999992', '11111111-1111-1111-1111-111111111111', 'nova.txt');

  RESET ROLE;
END $$;

\echo 'Z20 ISOLATED POSTGRES RLS INTEGRATION TESTS: ALL PASSED'
