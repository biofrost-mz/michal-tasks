-- Izolovaný PostgreSQL test migrace 20261218160000_harden_workspace_membership_policies.sql.
-- Napodobuje stav živé databáze k 18. 12. 2026 (tabulky, pomocné funkce, stará i nová pravidla),
-- nejdřív ověří, že starý stav je zneužitelný, potom aplikuje migraci a ověří opravu
-- i běžné toky aplikace. Nespouští se proti živé Supabase.

\set ON_ERROR_STOP on

-- 1. Minimální Supabase stub
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

-- 2. Tabulky (sloupce podle živého schématu)
CREATE TABLE public.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid
);
CREATE TABLE public.workspace_members (
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE public.workspace_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email text,
  role text NOT NULL CHECK (role IN ('admin', 'member', 'viewer')),
  invited_by uuid,
  revoked_at timestamptz,
  token_hash text
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces, public.workspace_members, public.workspace_invites TO authenticated;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;

-- 3. Pomocné funkce (definice z živé databáze)
CREATE FUNCTION public.workspace_role(ws_id uuid, uid uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  select role from workspace_members where workspace_id = ws_id and user_id = uid limit 1; $$;
CREATE FUNCTION public.is_workspace_member(ws_id uuid, uid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  select exists (select 1 from workspace_members where workspace_id = ws_id and user_id = uid); $$;
CREATE FUNCTION public.user_admin_workspace_ids() RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}') FROM workspace_members
  WHERE user_id = auth.uid() AND role IN ('owner', 'admin'); $$;
CREATE FUNCTION public.user_owner_workspace_ids() RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}') FROM workspace_members
  WHERE user_id = auth.uid() AND role = 'owner'; $$;
CREATE FUNCTION public.user_workspace_ids() RETURNS uuid[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[])
  FROM public.workspace_members AS wm WHERE wm.user_id = auth.uid(); $$;

-- 4. Pravidla v podobě z živé databáze
CREATE POLICY "Create workspace" ON public.workspaces FOR INSERT WITH CHECK (auth.uid() = created_by);
CREATE POLICY workspaces_select ON public.workspaces FOR SELECT USING (id = ANY (public.user_workspace_ids()));

CREATE POLICY "Join workspace" ON public.workspace_members FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage members" ON public.workspace_members
  USING (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']))
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']));
CREATE POLICY members_select ON public.workspace_members FOR SELECT USING (workspace_id = ANY (public.user_workspace_ids()));
CREATE POLICY members_insert ON public.workspace_members FOR INSERT WITH CHECK (workspace_id = ANY (public.user_admin_workspace_ids()));
CREATE POLICY members_update ON public.workspace_members FOR UPDATE
  USING (workspace_id = ANY (public.user_admin_workspace_ids()) AND role <> 'owner'
         AND (workspace_id = ANY (public.user_owner_workspace_ids()) OR role <> ALL (ARRAY['owner','admin'])))
  WITH CHECK (workspace_id = ANY (public.user_admin_workspace_ids()) AND role <> 'owner'
         AND (workspace_id = ANY (public.user_owner_workspace_ids()) OR role <> ALL (ARRAY['owner','admin'])));
CREATE POLICY members_delete ON public.workspace_members FOR DELETE
  USING ((user_id = auth.uid() AND role <> 'owner')
         OR (workspace_id = ANY (public.user_admin_workspace_ids()) AND role <> 'owner'
             AND (workspace_id = ANY (public.user_owner_workspace_ids()) OR role <> ALL (ARRAY['owner','admin']))));

CREATE POLICY "View invites" ON public.workspace_invites FOR SELECT
  USING (public.is_workspace_member(workspace_id, auth.uid()) OR true);
CREATE POLICY "Manage invites" ON public.workspace_invites
  USING (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']))
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']));
CREATE POLICY invites_select ON public.workspace_invites FOR SELECT USING (workspace_id = ANY (public.user_workspace_ids()));
CREATE POLICY invites_insert ON public.workspace_invites FOR INSERT
  WITH CHECK (workspace_id = ANY (public.user_admin_workspace_ids()) AND role <> 'owner'
              AND (workspace_id = ANY (public.user_owner_workspace_ids()) OR role <> ALL (ARRAY['owner','admin'])));
CREATE POLICY invites_delete ON public.workspace_invites FOR DELETE USING (workspace_id = ANY (public.user_admin_workspace_ids()));

-- 5. Data: prostor WS1 s vlastníkem O, správcem A a členem M; S je cizí uživatel.
INSERT INTO public.workspaces (id, name, created_by) VALUES
  ('11111111-1111-1111-1111-111111111111', 'WS1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');
INSERT INTO public.workspace_members VALUES
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'owner'),
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'admin'),
  ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'member');
INSERT INTO public.workspace_invites (id, workspace_id, email, role) VALUES
  ('22222222-2222-2222-2222-222222222221', '11111111-1111-1111-1111-111111111111', 'invitee@example.test', 'member');

-- 6. Starý stav je zneužitelný (kontrola, že test opravdu napodobuje problém)
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', false);
DO $$
DECLARE cnt int;
BEGIN
  SELECT count(*) INTO cnt FROM public.workspace_invites;
  IF cnt <> 1 THEN RAISE EXCEPTION 'precondition: stranger should see leaked invite, got %', cnt; END IF;
  INSERT INTO public.workspace_members VALUES
    ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'owner');
END $$;
RESET ROLE;
DELETE FROM public.workspace_members WHERE user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4';

-- 7. Migrace
\i supabase/migrations/20261218160000_harden_workspace_membership_policies.sql

-- 8. Cizí uživatel S
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', false);
DO $$
DECLARE cnt int; r text;
BEGIN
  SELECT count(*) INTO cnt FROM public.workspace_invites;
  IF cnt <> 0 THEN RAISE EXCEPTION 'stranger still sees % invites', cnt; END IF;
  FOREACH r IN ARRAY ARRAY['owner', 'admin', 'member', 'viewer'] LOOP
    BEGIN
      INSERT INTO public.workspace_members VALUES
        ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', r);
      RAISE EXCEPTION 'stranger joined WS1 as %', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
END $$;

-- 9. Založení nového prostoru (workspaceService.createWorkspace) stále funguje
DO $$
BEGIN
  INSERT INTO public.workspaces (id, name, created_by) VALUES
    ('33333333-3333-3333-3333-333333333333', 'S space', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4');
  INSERT INTO public.workspace_members VALUES
    ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'owner');
END $$;
RESET ROLE;

-- 10. Jiný uživatel nesmí prostor S převzít, ani když ho sám nezaložil a nemá členy
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', false);
DO $$
BEGIN
  BEGIN
    INSERT INTO public.workspace_members VALUES
      ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'owner');
    RAISE EXCEPTION 'member claimed foreign new workspace';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- Člen M nesmí měnit pozvánky
  UPDATE public.workspace_invites SET revoked_at = now() WHERE id = '22222222-2222-2222-2222-222222222221';
  IF FOUND THEN RAISE EXCEPTION 'member revoked an invite'; END IF;
END $$;
RESET ROLE;

-- 11. Správce A
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', false);
DO $$
BEGIN
  UPDATE public.workspace_members SET role = 'owner'
   WHERE workspace_id = '11111111-1111-1111-1111-111111111111' AND user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2';
  IF FOUND THEN RAISE EXCEPTION 'admin promoted self to owner'; END IF;
  UPDATE public.workspace_members SET role = 'member'
   WHERE workspace_id = '11111111-1111-1111-1111-111111111111' AND user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
  IF FOUND THEN RAISE EXCEPTION 'admin demoted owner'; END IF;
  DELETE FROM public.workspace_members
   WHERE workspace_id = '11111111-1111-1111-1111-111111111111' AND user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
  IF FOUND THEN RAISE EXCEPTION 'admin removed owner'; END IF;
  BEGIN
    INSERT INTO public.workspace_invites (workspace_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin');
    RAISE EXCEPTION 'admin created admin invite';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.workspace_members VALUES
      ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', 'admin');
    RAISE EXCEPTION 'admin inserted another admin';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- Povolené: změna role člena, zrušení pozvánky na člena
  UPDATE public.workspace_members SET role = 'viewer'
   WHERE workspace_id = '11111111-1111-1111-1111-111111111111' AND user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3';
  IF NOT FOUND THEN RAISE EXCEPTION 'admin could not change member role'; END IF;
  UPDATE public.workspace_invites SET revoked_at = now() WHERE id = '22222222-2222-2222-2222-222222222221';
  IF NOT FOUND THEN RAISE EXCEPTION 'admin could not revoke member invite'; END IF;
  BEGIN
    UPDATE public.workspace_invites SET role = 'admin' WHERE id = '22222222-2222-2222-2222-222222222221';
    RAISE EXCEPTION 'admin upgraded invite to admin';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- 12. Vlastník O
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', false);
DO $$
DECLARE cnt int;
BEGIN
  INSERT INTO public.workspace_invites (workspace_id, role) VALUES ('11111111-1111-1111-1111-111111111111', 'admin');
  UPDATE public.workspace_members SET role = 'member'
   WHERE workspace_id = '11111111-1111-1111-1111-111111111111' AND user_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2';
  IF NOT FOUND THEN RAISE EXCEPTION 'owner could not change admin role'; END IF;
  SELECT count(*) INTO cnt FROM public.workspace_invites;
  IF cnt <> 2 THEN RAISE EXCEPTION 'owner should see 2 invites, got %', cnt; END IF;
END $$;
RESET ROLE;

-- 13. Kontrola stavu pravidel a funkce
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
             AND policyname IN ('Join workspace', 'Manage members', 'View invites', 'Manage invites')) THEN
    RAISE EXCEPTION 'legacy policy still present';
  END IF;
  IF has_function_privilege('anon', 'public.can_claim_new_workspace(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute can_claim_new_workspace';
  END IF;
END $$;

\echo 'membership_rls_integration: OK'
