-- P0 RLS: pozvánky, profily a úprava prostoru (18. 12. 2026).
--
-- 1. Oprava RPC pozvánek: pgcrypto je ve schématu `extensions`, ale funkce mají
--    search_path = public → `gen_random_bytes` / `digest` neexistují (42883) a
--    vytvoření ani přijetí pozvánky v produkci nefunguje (od 20260701120000).
--    Funkce voláme plně kvalifikovaně a search_path necháváme úzký.
-- 2. invites_select: pozvánky čte jen owner/admin daného prostoru (dřív každý člen).
-- 3. invites_delete: admin nesmí smazat pozvánku na owner/admin (sjednoceno s invites_update).
-- 4. user_profiles: odstraněno široké "Profiles readable" USING (true). Čtení zůstává
--    přes profiles_select_self_or_workspace_member (vlastní profil, společný prostor,
--    systémový správce). Edge funkce čtou profily přes service role — beze změny.
-- 5. workspaces: odstraněno starší "Update workspace" (owner i admin). Platí
--    workspaces_update (owner nebo systémový správce), shodně s canEditWorkspace v UI.
--
-- Rollback: supabase/rollbacks/20261218180000_harden_invites_profiles_rls.rollback.sql
-- Test: scripts/rls-live/check.mjs

BEGIN;

-- 1. RPC pozvánek ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_workspace_invite(p_workspace_id uuid, p_role text DEFAULT 'member'::text, p_ttl interval DEFAULT '7 days'::interval)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  raw_token text;
  uid uuid := auth.uid();
  creator_role text;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select role into creator_role
    from workspace_members
   where workspace_id = p_workspace_id
     and user_id = uid;

  -- Pozvánku smí vytvořit jen owner/admin daného workspace.
  if creator_role is null or creator_role not in ('owner', 'admin') then
    raise exception 'Insufficient permissions' using errcode = '42501';
  end if;

  if p_role not in ('viewer', 'member', 'admin') then
    raise exception 'Invalid role' using errcode = '22023';
  end if;

  -- Admin (ne owner) nesmí mintit admin pozvánku — jen owner může zvát adminy.
  if p_role = 'admin' and creator_role <> 'owner' then
    raise exception 'Only the workspace owner can invite admins' using errcode = '42501';
  end if;

  raw_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into workspace_invites (workspace_id, role, token_hash, invited_by, expires_at)
  values (
    p_workspace_id,
    p_role,
    encode(extensions.digest(raw_token, 'sha256'), 'hex'),
    uid,
    now() + p_ttl
  );

  return raw_token;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_workspace_invite(invite_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  inv workspace_invites%rowtype;
  uid uuid := auth.uid();
  token_h text := encode(extensions.digest(invite_token, 'sha256'), 'hex');
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select *
    into inv
    from workspace_invites
   where token_hash = token_h
     and accepted_at is null
     and revoked_at is null
     and expires_at > now()
   limit 1;

  if not found then
    raise exception 'Invite is invalid or expired' using errcode = '22023';
  end if;

  insert into workspace_members (workspace_id, user_id, role)
  values (inv.workspace_id, uid, inv.role)
  on conflict (workspace_id, user_id) do nothing;

  update workspace_invites
     set accepted_at = now()
   where id = inv.id;

  return inv.workspace_id;
end;
$function$;

REVOKE ALL ON FUNCTION public.create_workspace_invite(uuid, text, interval) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace_invite(uuid, text, interval) TO authenticated;
REVOKE ALL ON FUNCTION public.accept_workspace_invite(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_workspace_invite(text) TO authenticated;

-- 2. + 3. Pozvánky ---------------------------------------------------------
DROP POLICY IF EXISTS invites_select ON public.workspace_invites;
CREATE POLICY invites_select ON public.workspace_invites FOR SELECT TO authenticated
  USING (workspace_id = ANY (public.user_admin_workspace_ids()));

DROP POLICY IF EXISTS invites_delete ON public.workspace_invites;
CREATE POLICY invites_delete ON public.workspace_invites FOR DELETE TO authenticated
  USING (
    workspace_id = ANY (public.user_admin_workspace_ids())
    AND (
      workspace_id = ANY (public.user_owner_workspace_ids())
      OR role <> ALL (ARRAY['owner'::text, 'admin'::text])
    )
  );

-- 4. Profily ---------------------------------------------------------------
DROP POLICY IF EXISTS "Profiles readable" ON public.user_profiles;

-- 5. Úprava prostoru -------------------------------------------------------
DROP POLICY IF EXISTS "Update workspace" ON public.workspaces;

COMMIT;
