-- Základ databáze Zentera: struktura, funkce a pravidla přístupu bez dat (stav 23. 12. 2026).
-- Obsahuje všechny migrace do 20261221130000 včetně. Novější ze složky supabase/migrations se spouštějí po něm.
-- Slouží k obnově do prázdného projektu a k testům (npm run test:databaze). V produkci ho NESPOUŠTĚJ.
-- Postup obnovy: docs/OBNOVA-DATABAZE.md

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: accept_workspace_invite(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.accept_workspace_invite(invite_token text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: can_claim_new_workspace(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_claim_new_workspace(p_workspace_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT EXISTS (
           SELECT 1 FROM public.workspaces AS w
           WHERE w.id = p_workspace_id AND w.created_by = auth.uid()
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.workspace_members AS m
           WHERE m.workspace_id = p_workspace_id
         );
$$;


--
-- Name: can_write(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_write(ws_id uuid, uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
  select workspace_role(ws_id, uid) in ('owner','admin','member');
$$;


--
-- Name: check_ai_rate_limit(uuid, text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_ai_rate_limit(p_user_id uuid, p_function_name text, p_limit integer, p_window_seconds integer) RETURNS TABLE(allowed boolean, remaining integer, reset_at timestamp with time zone, current_count integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;
  if p_function_name is null or length(trim(p_function_name)) = 0 then
    raise exception 'p_function_name is required';
  end if;
  if p_limit < 1 then
    raise exception 'p_limit must be positive';
  end if;
  if p_window_seconds < 1 then
    raise exception 'p_window_seconds must be positive';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.ai_rate_limits (user_id, function_name, window_start, request_count)
  values (p_user_id, p_function_name, v_window_start, 1)
  on conflict (user_id, function_name, window_start)
  do update set
    request_count = public.ai_rate_limits.request_count + 1,
    updated_at = now()
  returning request_count into v_count;

  return query select
    v_count <= p_limit as allowed,
    greatest(p_limit - v_count, 0) as remaining,
    v_window_start + make_interval(secs => p_window_seconds) as reset_at,
    v_count as current_count;
end;
$$;


--
-- Name: check_and_increment_rate_limit(uuid, text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_and_increment_rate_limit(p_user_id uuid, p_function_name text, p_max_per_hour integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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


--
-- Name: cleanup_stale_backend_records(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cleanup_stale_backend_records() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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


--
-- Name: create_inbox_webhook_token(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_inbox_webhook_token(p_workspace_id uuid, p_name text DEFAULT 'Shortcuts / Webhook'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'extensions'
    AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_role text;
  v_name text;
  v_token text;
  v_hash text;
  v_id uuid;
  v_created_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT role
    INTO v_role
    FROM public.workspace_members
   WHERE workspace_id = p_workspace_id
     AND user_id = v_user_id
   LIMIT 1;

  IF v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'member') THEN
    RAISE EXCEPTION 'Insufficient workspace permissions' USING ERRCODE = '42501';
  END IF;

  v_name := COALESCE(NULLIF(BTRIM(LEFT(p_name, 80)), ''), 'Shortcuts / Webhook');
  v_token := 'znt_' || encode(gen_random_bytes(24), 'hex');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.user_api_tokens (user_id, workspace_id, name, token_hash)
  VALUES (v_user_id, p_workspace_id, v_name, v_hash)
  RETURNING id, created_at INTO v_id, v_created_at;

  RETURN jsonb_build_object(
    'id', v_id,
    'token', v_token,
    'name', v_name,
    'workspace_id', p_workspace_id,
    'created_at', v_created_at
  );
END;
$$;


--
-- Name: create_workspace_invite(uuid, text, interval); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_workspace_invite(p_workspace_id uuid, p_role text DEFAULT 'member'::text, p_ttl interval DEFAULT '7 days'::interval) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: current_user_is_system_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_user_is_system_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    AS $$
  SELECT public.is_system_admin(auth.uid());
$$;


--
-- Name: get_admin_task_counts(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_admin_task_counts() RETURNS TABLE(user_id uuid, task_count bigint)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT created_by AS user_id, count(*)::bigint AS task_count
  FROM public.tasks
  WHERE created_by IS NOT NULL
  GROUP BY created_by;
$$;


--
-- Name: guard_project_trash_transition(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_project_trash_transition() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF NEW.status = 'deleted'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND NOT (
       COALESCE(OLD.workspace_id = ANY(public.user_admin_workspace_ids()), false)
       AND COALESCE(NEW.workspace_id = ANY(public.user_admin_workspace_ids()), false)
     ) THEN
    RAISE EXCEPTION 'Only a workspace owner or administrator may delete a project'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: is_system_admin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_system_admin(check_user_id uuid DEFAULT auth.uid()) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.app_admins
    WHERE user_id = check_user_id
  );
$$;


--
-- Name: is_workspace_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_workspace_member(ws_id uuid, uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
  select exists (select 1 from workspace_members where workspace_id = ws_id and user_id = uid);
$$;


--
-- Name: reorder_tasks(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reorder_tasks(items jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF items IS NULL OR jsonb_typeof(items) <> 'array' THEN
    RETURN;
  END IF;

  UPDATE public.tasks AS t
  SET position = (elem->>'position')::bigint
  FROM jsonb_array_elements(items) AS elem
  WHERE t.id = (elem->>'id')::uuid
    AND elem ? 'id'
    AND elem ? 'position';
END;
$$;


--
-- Name: reset_task_reminder_delivery_flags(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reset_task_reminder_delivery_flags() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.remind_at IS DISTINCT FROM OLD.remind_at THEN
    NEW.remind_email_sent_at := NULL;
    NEW.remind_push_sent_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'auth'
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


--
-- Name: tag_studio_change(uuid, text, uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tag_studio_change(p_workspace_id uuid, p_action text, p_tag_id uuid, p_target_id uuid DEFAULT NULL::uuid, p_snapshot jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
DECLARE
  source public.tags%ROWTYPE;
  linked uuid[];
  affected integer;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(p_workspace_id = ANY(public.user_editor_workspace_ids()), false) THEN
    RAISE EXCEPTION 'Workspace access denied' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'restore' THEN
    IF p_snapshot IS NULL OR p_snapshot->>'id' IS DISTINCT FROM p_tag_id::text
      OR p_snapshot->>'workspaceId' IS DISTINCT FROM p_workspace_id::text
      OR length(trim(p_snapshot->>'name')) NOT BETWEEN 1 AND 160
      OR NOT COALESCE(p_snapshot->>'color' ~ '^#[0-9A-Fa-f]{6}$', false)
      OR jsonb_typeof(p_snapshot->'taskIds') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'Invalid tag snapshot'; END IF;
    SELECT COALESCE(array_agg(DISTINCT value::uuid), ARRAY[]::uuid[]) INTO linked
      FROM jsonb_array_elements_text(p_snapshot->'taskIds');
    IF EXISTS (SELECT 1 FROM unnest(linked) x LEFT JOIN public.tasks t ON t.id=x AND t.workspace_id=p_workspace_id WHERE t.id IS NULL)
    THEN RAISE EXCEPTION 'A linked task is no longer available'; END IF;
    IF EXISTS (SELECT 1 FROM public.tags WHERE workspace_id=p_workspace_id AND lower(trim(name))=lower(trim(p_snapshot->>'name')))
    THEN RAISE EXCEPTION 'Tag name already exists'; END IF;
    INSERT INTO public.tags (id,workspace_id,owner,created_by,name,color)
      VALUES (p_tag_id,p_workspace_id,auth.uid(),auth.uid(),trim(p_snapshot->>'name'),p_snapshot->>'color');
    INSERT INTO public.task_tags (task_id,tag_id,owner)
      SELECT x,p_tag_id,auth.uid() FROM unnest(linked) x;
    RETURN jsonb_build_object('id',p_tag_id,'taskIds',linked,'name',p_snapshot->>'name','color',p_snapshot->>'color','workspaceId',p_workspace_id);
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('delete','merge') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  -- Acquire locks in deterministic order. FK checks for new task_tags inserts
  -- must wait until the transaction has finished.
  PERFORM id FROM public.tags WHERE workspace_id=p_workspace_id
    AND id IN (p_tag_id,p_target_id) ORDER BY id FOR UPDATE;
  SELECT * INTO STRICT source FROM public.tags WHERE id=p_tag_id AND workspace_id=p_workspace_id;
  SELECT COALESCE(array_agg(tt.task_id), ARRAY[]::uuid[]) INTO linked
    FROM public.task_tags tt JOIN public.tasks t ON t.id=tt.task_id
    WHERE tt.tag_id=p_tag_id AND t.workspace_id=p_workspace_id;
  IF p_action='merge' THEN
    IF p_target_id IS NULL OR p_target_id=p_tag_id OR NOT EXISTS (
      SELECT 1 FROM public.tags WHERE id=p_target_id AND workspace_id=p_workspace_id
    ) THEN RAISE EXCEPTION 'Invalid merge destination'; END IF;
    INSERT INTO public.task_tags (task_id,tag_id,owner)
      SELECT x,p_target_id,auth.uid() FROM unnest(linked) x ON CONFLICT (task_id,tag_id) DO NOTHING;
  END IF;
  DELETE FROM public.tags WHERE id=p_tag_id AND workspace_id=p_workspace_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected<>1 THEN RAISE EXCEPTION 'Tag was not removed'; END IF;
  RETURN jsonb_build_object('id',source.id,'name',source.name,'color',source.color,
    'workspaceId',p_workspace_id,'taskIds',linked,'targetId',p_target_id);
END;
$_$;


--
-- Name: user_admin_workspace_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_admin_workspace_ids() RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid() AND role IN ('owner', 'admin');
$$;


--
-- Name: user_editor_workspace_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_editor_workspace_ids() RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT COALESCE(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[])
  FROM public.workspace_members AS wm
  WHERE wm.user_id = auth.uid()
    AND wm.role IN ('owner', 'admin', 'member');
$$;


--
-- Name: user_owner_workspace_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_owner_workspace_ids() RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid() AND role = 'owner';
$$;


--
-- Name: user_workspace_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.user_workspace_ids() RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT COALESCE(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[])
  FROM public.workspace_members AS wm
  WHERE wm.user_id = auth.uid();
$$;


--
-- Name: workspace_role(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.workspace_role(ws_id uuid, uid uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $$
  select role from workspace_members where workspace_id = ws_id and user_id = uid limit 1;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ai_rate_limits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_rate_limits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    function_name text NOT NULL,
    window_start timestamp with time zone NOT NULL,
    request_count integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_admins (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_error_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_error_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    severity text DEFAULT 'error'::text NOT NULL,
    type text,
    message text NOT NULL,
    filename text,
    lineno integer,
    colno integer,
    stack text,
    url text,
    user_agent text,
    app_version text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT app_error_logs_severity_check CHECK ((severity = ANY (ARRAY['debug'::text, 'info'::text, 'warning'::text, 'error'::text, 'fatal'::text])))
);


--
-- Name: attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid NOT NULL,
    task_id uuid,
    project_id uuid,
    note_id uuid,
    name text NOT NULL,
    size bigint,
    mime_type text,
    storage_path text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    workspace_id uuid
);


--
-- Name: notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notes (
    id uuid NOT NULL,
    owner uuid,
    title text DEFAULT ''::text,
    content text DEFAULT ''::text,
    primary_project_id uuid,
    primary_task_id uuid,
    pinned boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    workspace_id uuid,
    created_by uuid,
    icon text,
    status text DEFAULT 'draft'::text,
    archived boolean DEFAULT false NOT NULL,
    tags text[],
    extra_project_ids uuid[],
    extra_task_ids uuid[]
);


--
-- Name: notification_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_preferences (
    user_id uuid NOT NULL,
    email_task_reminders boolean DEFAULT true NOT NULL,
    email_daily_digest boolean DEFAULT true NOT NULL,
    push_task_reminders boolean DEFAULT true NOT NULL,
    push_daily_digest boolean DEFAULT true NOT NULL,
    digest_hour smallint DEFAULT 8 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_preferences_digest_hour_check CHECK (((digest_hour >= 0) AND (digest_hour <= 23)))
);


--
-- Name: personal_work_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personal_work_plans (
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    revision uuid DEFAULT gen_random_uuid() NOT NULL,
    plan jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT personal_work_plans_plan_check CHECK ((jsonb_typeof(plan) = 'object'::text))
);


--
-- Name: project_chats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.project_chats (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    project_id uuid NOT NULL,
    owner uuid NOT NULL,
    role text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    thread_id uuid,
    chat_context jsonb,
    CONSTRAINT project_chats_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text])))
);


--
-- Name: projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid,
    created_by uuid,
    "position" bigint,
    icon text
);


--
-- Name: COLUMN projects.icon; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.projects.icon IS 'Volitelný klíč piktogramu z PROJECT_ICON_OPTIONS (např. rocket, briefcase, globe).';


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: quick_todos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quick_todos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    owner uuid NOT NULL,
    text text DEFAULT ''::text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    priority text,
    due_date date,
    tags text[],
    description text
);


--
-- Name: tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid NOT NULL,
    name text NOT NULL,
    color text DEFAULT '#6366f1'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid,
    created_by uuid
);


--
-- Name: task_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_tags (
    task_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    owner uuid NOT NULL
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid NOT NULL,
    project_id uuid,
    title text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text,
    status text DEFAULT 'todo'::text NOT NULL,
    priority text,
    due_date date,
    "position" bigint DEFAULT (EXTRACT(epoch FROM now()))::bigint NOT NULL,
    starred boolean DEFAULT false NOT NULL,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    phases jsonb DEFAULT '[]'::jsonb NOT NULL,
    recurrence text,
    workspace_id uuid,
    created_by uuid,
    assignee_user_id uuid,
    remind_at timestamp with time zone,
    subtasks jsonb DEFAULT '[]'::jsonb NOT NULL,
    remind_email_sent_at timestamp with time zone,
    remind_push_sent_at timestamp with time zone,
    waiting_for text,
    collaborators text[] DEFAULT '{}'::text[] NOT NULL,
    estimate_minutes integer,
    waiting_context jsonb,
    CONSTRAINT tasks_estimate_minutes_positive CHECK (((estimate_minutes IS NULL) OR (estimate_minutes > 0))),
    CONSTRAINT tasks_waiting_context_shape CHECK (((waiting_context IS NULL) OR ((jsonb_typeof(waiting_context) = 'object'::text) AND (waiting_context ?& ARRAY['people'::text, 'reason'::text, 'summary'::text]) AND (jsonb_typeof((waiting_context -> 'people'::text)) = 'array'::text) AND (jsonb_typeof((waiting_context -> 'reason'::text)) = 'string'::text) AND (jsonb_typeof((waiting_context -> 'summary'::text)) = 'string'::text))))
);


--
-- Name: user_api_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_api_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    name text DEFAULT 'Shortcuts / Webhook'::text NOT NULL,
    token_hash text NOT NULL,
    last_used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    revoked_at timestamp with time zone
);


--
-- Name: user_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_profiles (
    id uuid NOT NULL,
    display_name text,
    email text,
    updated_at timestamp with time zone DEFAULT now(),
    last_seen_at timestamp with time zone,
    onboarded_at timestamp with time zone
);


--
-- Name: workspace_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    email text,
    role text NOT NULL,
    invited_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval),
    accepted_at timestamp with time zone,
    revoked_at timestamp with time zone,
    token_hash text,
    CONSTRAINT workspace_invites_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text, 'viewer'::text])))
);


--
-- Name: workspace_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_members (
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    joined_at timestamp with time zone DEFAULT now(),
    CONSTRAINT workspace_members_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'member'::text, 'viewer'::text])))
);


--
-- Name: workspaces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspaces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    created_by uuid,
    identity jsonb,
    CONSTRAINT workspaces_identity_valid CHECK (((identity IS NULL) OR ((jsonb_typeof(identity) = 'object'::text) AND (octet_length((identity)::text) <= 512))))
);


--
-- Name: COLUMN workspaces.identity; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.workspaces.identity IS 'Volitelná sdílená identita prostoru: { theme: 0..5, mark: 0..17, pattern: 0..2, hex: "#RRGGBB"|"", description: string }';


--
-- Name: ai_rate_limits ai_rate_limits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_rate_limits
    ADD CONSTRAINT ai_rate_limits_pkey PRIMARY KEY (id);


--
-- Name: ai_rate_limits ai_rate_limits_user_id_function_name_window_start_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_rate_limits
    ADD CONSTRAINT ai_rate_limits_user_id_function_name_window_start_key UNIQUE (user_id, function_name, window_start);


--
-- Name: app_admins app_admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_admins
    ADD CONSTRAINT app_admins_pkey PRIMARY KEY (user_id);


--
-- Name: app_error_logs app_error_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_error_logs
    ADD CONSTRAINT app_error_logs_pkey PRIMARY KEY (id);


--
-- Name: attachments attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);


--
-- Name: notes notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_pkey PRIMARY KEY (id);


--
-- Name: notification_preferences notification_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (user_id);


--
-- Name: personal_work_plans personal_work_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_work_plans
    ADD CONSTRAINT personal_work_plans_pkey PRIMARY KEY (workspace_id, user_id);


--
-- Name: project_chats project_chats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_chats
    ADD CONSTRAINT project_chats_pkey PRIMARY KEY (id);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_user_id_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_endpoint_key UNIQUE (user_id, endpoint);


--
-- Name: quick_todos quick_todos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_todos
    ADD CONSTRAINT quick_todos_pkey PRIMARY KEY (id);


--
-- Name: tags tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);


--
-- Name: task_tags task_tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_tags
    ADD CONSTRAINT task_tags_pkey PRIMARY KEY (task_id, tag_id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: user_api_tokens user_api_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_api_tokens
    ADD CONSTRAINT user_api_tokens_pkey PRIMARY KEY (id);


--
-- Name: user_api_tokens user_api_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_api_tokens
    ADD CONSTRAINT user_api_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: user_profiles user_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_pkey PRIMARY KEY (id);


--
-- Name: workspace_invites workspace_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invites
    ADD CONSTRAINT workspace_invites_pkey PRIMARY KEY (id);


--
-- Name: workspace_members workspace_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_members
    ADD CONSTRAINT workspace_members_pkey PRIMARY KEY (workspace_id, user_id);


--
-- Name: workspaces workspaces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (id);


--
-- Name: ai_rate_limits_user_function_window_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_rate_limits_user_function_window_idx ON public.ai_rate_limits USING btree (user_id, function_name, window_start DESC);


--
-- Name: ai_rate_limits_window_start_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_rate_limits_window_start_idx ON public.ai_rate_limits USING btree (window_start);


--
-- Name: idx_app_error_logs_severity_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_app_error_logs_severity_created_at ON public.app_error_logs USING btree (severity, created_at DESC);


--
-- Name: idx_app_error_logs_type_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_app_error_logs_type_created_at ON public.app_error_logs USING btree (type, created_at DESC);


--
-- Name: idx_app_error_logs_user_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_app_error_logs_user_created_at ON public.app_error_logs USING btree (user_id, created_at DESC);


--
-- Name: idx_attachments_note_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attachments_note_id ON public.attachments USING btree (note_id);


--
-- Name: idx_attachments_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attachments_owner ON public.attachments USING btree (owner);


--
-- Name: idx_attachments_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attachments_project_id ON public.attachments USING btree (project_id);


--
-- Name: idx_attachments_task_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attachments_task_id ON public.attachments USING btree (task_id);


--
-- Name: idx_attachments_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_attachments_workspace_id ON public.attachments USING btree (workspace_id);


--
-- Name: idx_notes_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_owner ON public.notes USING btree (owner);


--
-- Name: idx_notes_primary_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_primary_project_id ON public.notes USING btree (primary_project_id);


--
-- Name: idx_notes_primary_task_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_primary_task_id ON public.notes USING btree (primary_task_id);


--
-- Name: idx_notes_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notes_workspace_id ON public.notes USING btree (workspace_id);


--
-- Name: idx_project_chats_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_chats_owner ON public.project_chats USING btree (owner);


--
-- Name: idx_project_chats_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_chats_project_id ON public.project_chats USING btree (project_id);


--
-- Name: idx_project_chats_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_project_chats_workspace_id ON public.project_chats USING btree (workspace_id);


--
-- Name: idx_projects_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_projects_owner ON public.projects USING btree (owner);


--
-- Name: idx_projects_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_projects_workspace_id ON public.projects USING btree (workspace_id);


--
-- Name: idx_quick_todos_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quick_todos_owner ON public.quick_todos USING btree (owner);


--
-- Name: idx_quick_todos_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quick_todos_workspace_id ON public.quick_todos USING btree (workspace_id);


--
-- Name: idx_tags_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tags_owner ON public.tags USING btree (owner);


--
-- Name: idx_tags_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tags_workspace_id ON public.tags USING btree (workspace_id);


--
-- Name: idx_task_tags_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_tags_owner ON public.task_tags USING btree (owner);


--
-- Name: idx_task_tags_tag_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_tags_tag_id ON public.task_tags USING btree (tag_id);


--
-- Name: idx_tasks_assignee_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_assignee_user_id ON public.tasks USING btree (assignee_user_id);


--
-- Name: idx_tasks_due_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_due_date ON public.tasks USING btree (due_date);


--
-- Name: idx_tasks_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_owner ON public.tasks USING btree (owner);


--
-- Name: idx_tasks_owner_status_due_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_owner_status_due_date ON public.tasks USING btree (owner, status, due_date);


--
-- Name: idx_tasks_project_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_project_id ON public.tasks USING btree (project_id);


--
-- Name: idx_tasks_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_status ON public.tasks USING btree (status);


--
-- Name: idx_tasks_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_workspace_id ON public.tasks USING btree (workspace_id);


--
-- Name: idx_workspace_invites_invited_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_workspace_invites_invited_by ON public.workspace_invites USING btree (invited_by);


--
-- Name: idx_workspace_invites_workspace_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_workspace_invites_workspace_id ON public.workspace_invites USING btree (workspace_id);


--
-- Name: personal_work_plans_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX personal_work_plans_user_idx ON public.personal_work_plans USING btree (user_id);


--
-- Name: project_chats_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_chats_project_idx ON public.project_chats USING btree (project_id, created_at);


--
-- Name: project_chats_scope_time_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX project_chats_scope_time_idx ON public.project_chats USING btree (workspace_id, project_id, created_at DESC, role, id DESC);


--
-- Name: push_subscriptions_ws_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_subscriptions_ws_user_idx ON public.push_subscriptions USING btree (workspace_id, user_id);


--
-- Name: tasks_created_by_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_created_by_idx ON public.tasks USING btree (created_by) WHERE (created_by IS NOT NULL);


--
-- Name: tasks_due_date_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_due_date_active_idx ON public.tasks USING btree (due_date, workspace_id) WHERE ((due_date IS NOT NULL) AND (status <> ALL (ARRAY['done'::text, 'deleted'::text])));


--
-- Name: tasks_remind_at_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_remind_at_pending_idx ON public.tasks USING btree (remind_at) WHERE ((remind_at IS NOT NULL) AND (status <> ALL (ARRAY['done'::text, 'deleted'::text])));


--
-- Name: tasks_remind_email_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_remind_email_pending_idx ON public.tasks USING btree (remind_at) WHERE ((remind_at IS NOT NULL) AND (remind_email_sent_at IS NULL));


--
-- Name: tasks_remind_push_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_remind_push_pending_idx ON public.tasks USING btree (remind_at) WHERE ((remind_at IS NOT NULL) AND (remind_push_sent_at IS NULL));


--
-- Name: tasks_workspace_status_pos_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_workspace_status_pos_idx ON public.tasks USING btree (workspace_id, status, "position");


--
-- Name: user_api_tokens_user_workspace_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_api_tokens_user_workspace_idx ON public.user_api_tokens USING btree (user_id, workspace_id) WHERE (revoked_at IS NULL);


--
-- Name: workspace_invites_token_hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workspace_invites_token_hash_idx ON public.workspace_invites USING btree (token_hash);


--
-- Name: projects guard_project_trash_transition; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER guard_project_trash_transition BEFORE UPDATE OF status ON public.projects FOR EACH ROW EXECUTE FUNCTION public.guard_project_trash_transition();


--
-- Name: projects trg_projects_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_projects_updated BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: tasks trg_tasks_reset_reminder_flags; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tasks_reset_reminder_flags BEFORE UPDATE OF remind_at ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.reset_task_reminder_delivery_flags();


--
-- Name: tasks trg_tasks_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tasks_updated BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: app_admins app_admins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_admins
    ADD CONSTRAINT app_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: app_error_logs app_error_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_error_logs
    ADD CONSTRAINT app_error_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: attachments attachments_note_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_note_id_fkey FOREIGN KEY (note_id) REFERENCES public.notes(id) ON DELETE CASCADE;


--
-- Name: attachments attachments_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: attachments attachments_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: attachments attachments_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: attachments attachments_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: notes notes_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id);


--
-- Name: notes notes_primary_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_primary_project_id_fkey FOREIGN KEY (primary_project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: notes notes_primary_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_primary_task_id_fkey FOREIGN KEY (primary_task_id) REFERENCES public.tasks(id) ON DELETE SET NULL;


--
-- Name: notes notes_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: notification_preferences notification_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: personal_work_plans personal_work_plans_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_work_plans
    ADD CONSTRAINT personal_work_plans_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: personal_work_plans personal_work_plans_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_work_plans
    ADD CONSTRAINT personal_work_plans_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: project_chats project_chats_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_chats
    ADD CONSTRAINT project_chats_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id);


--
-- Name: project_chats project_chats_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_chats
    ADD CONSTRAINT project_chats_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;


--
-- Name: project_chats project_chats_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.project_chats
    ADD CONSTRAINT project_chats_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: projects projects_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: projects projects_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: push_subscriptions push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);


--
-- Name: quick_todos quick_todos_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_todos
    ADD CONSTRAINT quick_todos_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id);


--
-- Name: quick_todos quick_todos_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quick_todos
    ADD CONSTRAINT quick_todos_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: tags tags_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: tags tags_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: task_tags task_tags_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_tags
    ADD CONSTRAINT task_tags_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: task_tags task_tags_tag_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_tags
    ADD CONSTRAINT task_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES public.tags(id) ON DELETE CASCADE;


--
-- Name: task_tags task_tags_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_tags
    ADD CONSTRAINT task_tags_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_assignee_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_assignee_user_id_fkey FOREIGN KEY (assignee_user_id) REFERENCES auth.users(id);


--
-- Name: tasks tasks_owner_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;


--
-- Name: tasks tasks_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: user_api_tokens user_api_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_api_tokens
    ADD CONSTRAINT user_api_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: user_api_tokens user_api_tokens_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_api_tokens
    ADD CONSTRAINT user_api_tokens_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: user_profiles user_profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_profiles
    ADD CONSTRAINT user_profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: workspace_invites workspace_invites_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invites
    ADD CONSTRAINT workspace_invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id);


--
-- Name: workspace_invites workspace_invites_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invites
    ADD CONSTRAINT workspace_invites_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: workspace_members workspace_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_members
    ADD CONSTRAINT workspace_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: workspace_members workspace_members_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_members
    ADD CONSTRAINT workspace_members_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: workspaces workspaces_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: workspaces Create workspace; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Create workspace" ON public.workspaces FOR INSERT WITH CHECK ((auth.uid() = created_by));


--
-- Name: tasks Delete tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Delete tasks" ON public.tasks FOR DELETE USING (public.can_write(workspace_id, auth.uid()));


--
-- Name: attachments Manage attachments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Manage attachments" ON public.attachments USING (public.can_write(workspace_id, auth.uid())) WITH CHECK (public.can_write(workspace_id, auth.uid()));


--
-- Name: tags Manage tags; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Manage tags" ON public.tags USING (public.can_write(workspace_id, auth.uid())) WITH CHECK (public.can_write(workspace_id, auth.uid()));


--
-- Name: user_profiles Own profile writable; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Own profile writable" ON public.user_profiles USING ((auth.uid() = id)) WITH CHECK ((auth.uid() = id));


--
-- Name: projects Update projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Update projects" ON public.projects FOR UPDATE USING (public.can_write(workspace_id, auth.uid()));


--
-- Name: tasks Update tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Update tasks" ON public.tasks FOR UPDATE USING (public.can_write(workspace_id, auth.uid()));


--
-- Name: user_api_tokens Users can delete own api tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own api tokens" ON public.user_api_tokens FOR DELETE TO authenticated USING ((user_id = auth.uid()));


--
-- Name: user_api_tokens Users can update own api tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own api tokens" ON public.user_api_tokens FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: user_api_tokens Users can view own api tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own api tokens" ON public.user_api_tokens FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: attachments View attachments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "View attachments" ON public.attachments FOR SELECT USING (public.is_workspace_member(workspace_id, auth.uid()));


--
-- Name: workspace_members View members; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "View members" ON public.workspace_members FOR SELECT USING (public.is_workspace_member(workspace_id, auth.uid()));


--
-- Name: projects View projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "View projects" ON public.projects FOR SELECT USING (public.is_workspace_member(workspace_id, auth.uid()));


--
-- Name: tags View tags; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "View tags" ON public.tags FOR SELECT USING (public.is_workspace_member(workspace_id, auth.uid()));


--
-- Name: tasks View tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "View tasks" ON public.tasks FOR SELECT USING (public.is_workspace_member(workspace_id, auth.uid()));


--
-- Name: workspaces View workspace; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "View workspace" ON public.workspaces FOR SELECT USING (public.is_workspace_member(id, auth.uid()));


--
-- Name: projects Write projects; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Write projects" ON public.projects FOR INSERT WITH CHECK (public.can_write(workspace_id, auth.uid()));


--
-- Name: tasks Write tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Write tasks" ON public.tasks FOR INSERT WITH CHECK (public.can_write(workspace_id, auth.uid()));


--
-- Name: ai_rate_limits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;

--
-- Name: app_admins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

--
-- Name: app_admins app_admins_select_self_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_admins_select_self_admin ON public.app_admins FOR SELECT USING (((user_id = auth.uid()) OR public.is_system_admin()));


--
-- Name: app_error_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: app_error_logs app_error_logs_delete_self_or_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_error_logs_delete_self_or_admin ON public.app_error_logs FOR DELETE TO authenticated USING (((user_id = auth.uid()) OR public.is_system_admin()));


--
-- Name: app_error_logs app_error_logs_insert_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_error_logs_insert_self ON public.app_error_logs FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));


--
-- Name: app_error_logs app_error_logs_select_self_or_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY app_error_logs_select_self_or_admin ON public.app_error_logs FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.is_system_admin()));


--
-- Name: attachments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

--
-- Name: attachments attachments_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY attachments_delete ON public.attachments FOR DELETE USING ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: attachments attachments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY attachments_insert ON public.attachments FOR INSERT WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: attachments attachments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY attachments_select ON public.attachments FOR SELECT USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: workspace_invites invites_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invites_delete ON public.workspace_invites FOR DELETE TO authenticated USING (((workspace_id = ANY (public.user_admin_workspace_ids())) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text])))));


--
-- Name: workspace_invites invites_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invites_insert ON public.workspace_invites FOR INSERT WITH CHECK (((workspace_id = ANY (public.user_admin_workspace_ids())) AND (role <> 'owner'::text) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text])))));


--
-- Name: workspace_invites invites_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invites_select ON public.workspace_invites FOR SELECT TO authenticated USING ((workspace_id = ANY (public.user_admin_workspace_ids())));


--
-- Name: workspace_invites invites_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invites_update ON public.workspace_invites FOR UPDATE TO authenticated USING (((workspace_id = ANY (public.user_admin_workspace_ids())) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text]))))) WITH CHECK (((workspace_id = ANY (public.user_admin_workspace_ids())) AND (role <> 'owner'::text) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text])))));


--
-- Name: workspace_members members_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_delete ON public.workspace_members FOR DELETE USING ((((user_id = auth.uid()) AND (role <> 'owner'::text)) OR ((workspace_id = ANY (public.user_admin_workspace_ids())) AND (role <> 'owner'::text) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text]))))));


--
-- Name: workspace_members members_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_insert ON public.workspace_members FOR INSERT TO authenticated WITH CHECK (((workspace_id = ANY (public.user_admin_workspace_ids())) AND (role <> 'owner'::text) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text])))));


--
-- Name: workspace_members members_insert_new_workspace; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_insert_new_workspace ON public.workspace_members FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND (role = 'owner'::text) AND public.can_claim_new_workspace(workspace_id)));


--
-- Name: workspace_members members_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_select ON public.workspace_members FOR SELECT USING (((workspace_id = ANY (public.user_workspace_ids())) OR public.is_system_admin()));


--
-- Name: workspace_members members_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_update ON public.workspace_members FOR UPDATE USING (((workspace_id = ANY (public.user_admin_workspace_ids())) AND (role <> 'owner'::text) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text]))))) WITH CHECK (((workspace_id = ANY (public.user_admin_workspace_ids())) AND (role <> 'owner'::text) AND ((workspace_id = ANY (public.user_owner_workspace_ids())) OR (role <> ALL (ARRAY['owner'::text, 'admin'::text])))));


--
-- Name: notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

--
-- Name: notes notes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notes_delete ON public.notes FOR DELETE TO authenticated USING ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: notes notes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notes_insert ON public.notes FOR INSERT TO authenticated WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: notes notes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notes_select ON public.notes FOR SELECT TO authenticated USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: notes notes_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notes_update ON public.notes FOR UPDATE TO authenticated USING ((workspace_id = ANY (public.user_editor_workspace_ids()))) WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: notification_preferences notif_prefs_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notif_prefs_select_own ON public.notification_preferences FOR SELECT USING ((user_id = auth.uid()));


--
-- Name: notification_preferences notif_prefs_upsert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notif_prefs_upsert_own ON public.notification_preferences USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: notification_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: personal_work_plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.personal_work_plans ENABLE ROW LEVEL SECURITY;

--
-- Name: personal_work_plans plan_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_insert ON public.personal_work_plans FOR INSERT TO authenticated WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_id = ANY (public.user_editor_workspace_ids()))));


--
-- Name: personal_work_plans plan_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_read ON public.personal_work_plans FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_id = ANY (public.user_workspace_ids()))));


--
-- Name: personal_work_plans plan_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_update ON public.personal_work_plans FOR UPDATE TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_id = ANY (public.user_editor_workspace_ids())))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_id = ANY (public.user_editor_workspace_ids()))));


--
-- Name: user_profiles profiles_insert_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_insert_self ON public.user_profiles FOR INSERT WITH CHECK ((id = auth.uid()));


--
-- Name: user_profiles profiles_select_self_or_workspace_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_select_self_or_workspace_member ON public.user_profiles FOR SELECT USING (((id = auth.uid()) OR public.is_system_admin() OR (EXISTS ( SELECT 1
   FROM (public.workspace_members viewer
     JOIN public.workspace_members subject ON ((subject.workspace_id = viewer.workspace_id)))
  WHERE ((viewer.user_id = auth.uid()) AND (subject.user_id = user_profiles.id))))));


--
-- Name: user_profiles profiles_update_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_update_self ON public.user_profiles FOR UPDATE USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));


--
-- Name: project_chats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.project_chats ENABLE ROW LEVEL SECURITY;

--
-- Name: project_chats project_chats_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_chats_delete ON public.project_chats FOR DELETE USING ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: project_chats project_chats_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_chats_insert ON public.project_chats FOR INSERT WITH CHECK (((owner = auth.uid()) AND (workspace_id = ANY (public.user_editor_workspace_ids()))));


--
-- Name: project_chats project_chats_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY project_chats_select ON public.project_chats FOR SELECT USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: projects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

--
-- Name: projects projects_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY projects_delete ON public.projects FOR DELETE USING ((workspace_id = ANY (public.user_admin_workspace_ids())));


--
-- Name: projects projects_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY projects_insert ON public.projects FOR INSERT WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: projects projects_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY projects_select ON public.projects FOR SELECT USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: projects projects_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY projects_update ON public.projects FOR UPDATE USING ((workspace_id = ANY (public.user_editor_workspace_ids()))) WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subscriptions push_subscriptions_delete_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY push_subscriptions_delete_self ON public.push_subscriptions FOR DELETE USING ((user_id = auth.uid()));


--
-- Name: push_subscriptions push_subscriptions_insert_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY push_subscriptions_insert_self ON public.push_subscriptions FOR INSERT WITH CHECK (((user_id = auth.uid()) AND (workspace_id = ANY (public.user_workspace_ids()))));


--
-- Name: push_subscriptions push_subscriptions_select_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY push_subscriptions_select_self ON public.push_subscriptions FOR SELECT USING ((user_id = auth.uid()));


--
-- Name: push_subscriptions push_subscriptions_update_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY push_subscriptions_update_self ON public.push_subscriptions FOR UPDATE USING ((user_id = auth.uid())) WITH CHECK (((user_id = auth.uid()) AND (workspace_id = ANY (public.user_workspace_ids()))));


--
-- Name: quick_todos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.quick_todos ENABLE ROW LEVEL SECURITY;

--
-- Name: quick_todos quick_todos_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_todos_delete ON public.quick_todos FOR DELETE USING ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: quick_todos quick_todos_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_todos_insert ON public.quick_todos FOR INSERT WITH CHECK (((owner = auth.uid()) AND (workspace_id = ANY (public.user_editor_workspace_ids()))));


--
-- Name: quick_todos quick_todos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_todos_select ON public.quick_todos FOR SELECT USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: quick_todos quick_todos_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY quick_todos_update ON public.quick_todos FOR UPDATE USING ((workspace_id = ANY (public.user_editor_workspace_ids()))) WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

--
-- Name: tags tags_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_delete ON public.tags FOR DELETE USING ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: tags tags_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_insert ON public.tags FOR INSERT WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: tags tags_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_select ON public.tags FOR SELECT USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: tags tags_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_update ON public.tags FOR UPDATE USING ((workspace_id = ANY (public.user_editor_workspace_ids()))) WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: task_tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: task_tags task_tags_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_tags_delete ON public.task_tags FOR DELETE USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_tags.task_id) AND (t.workspace_id = ANY (public.user_editor_workspace_ids()))))));


--
-- Name: task_tags task_tags_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_tags_insert ON public.task_tags FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_tags.task_id) AND (t.workspace_id = ANY (public.user_editor_workspace_ids()))))));


--
-- Name: task_tags task_tags_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY task_tags_select ON public.task_tags FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_tags.task_id) AND (t.workspace_id = ANY (public.user_workspace_ids()))))));


--
-- Name: tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: tasks tasks_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_delete ON public.tasks FOR DELETE USING ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: tasks tasks_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_insert ON public.tasks FOR INSERT WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: tasks tasks_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_select ON public.tasks FOR SELECT USING ((workspace_id = ANY (public.user_workspace_ids())));


--
-- Name: tasks tasks_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tasks_update ON public.tasks FOR UPDATE USING ((workspace_id = ANY (public.user_editor_workspace_ids()))) WITH CHECK ((workspace_id = ANY (public.user_editor_workspace_ids())));


--
-- Name: user_api_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_api_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: user_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_invites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;

--
-- Name: workspaces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

--
-- Name: workspaces workspaces_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY workspaces_select ON public.workspaces FOR SELECT USING ((id = ANY (public.user_workspace_ids())));


--
-- Name: workspaces workspaces_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY workspaces_update ON public.workspaces FOR UPDATE TO authenticated USING (((id = ANY (public.user_owner_workspace_ids())) OR public.is_system_admin())) WITH CHECK (((id = ANY (public.user_owner_workspace_ids())) OR public.is_system_admin()));


--
-- Name: FUNCTION accept_workspace_invite(invite_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.accept_workspace_invite(invite_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.accept_workspace_invite(invite_token text) TO authenticated;
GRANT ALL ON FUNCTION public.accept_workspace_invite(invite_token text) TO service_role;


--
-- Name: FUNCTION can_claim_new_workspace(p_workspace_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_claim_new_workspace(p_workspace_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_claim_new_workspace(p_workspace_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_claim_new_workspace(p_workspace_id uuid) TO service_role;


--
-- Name: FUNCTION can_write(ws_id uuid, uid uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_write(ws_id uuid, uid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_write(ws_id uuid, uid uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_write(ws_id uuid, uid uuid) TO service_role;


--
-- Name: FUNCTION check_ai_rate_limit(p_user_id uuid, p_function_name text, p_limit integer, p_window_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_ai_rate_limit(p_user_id uuid, p_function_name text, p_limit integer, p_window_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_ai_rate_limit(p_user_id uuid, p_function_name text, p_limit integer, p_window_seconds integer) TO service_role;


--
-- Name: FUNCTION check_and_increment_rate_limit(p_user_id uuid, p_function_name text, p_max_per_hour integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(p_user_id uuid, p_function_name text, p_max_per_hour integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_and_increment_rate_limit(p_user_id uuid, p_function_name text, p_max_per_hour integer) TO service_role;


--
-- Name: FUNCTION cleanup_stale_backend_records(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.cleanup_stale_backend_records() FROM PUBLIC;
GRANT ALL ON FUNCTION public.cleanup_stale_backend_records() TO service_role;


--
-- Name: FUNCTION create_inbox_webhook_token(p_workspace_id uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_inbox_webhook_token(p_workspace_id uuid, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_inbox_webhook_token(p_workspace_id uuid, p_name text) TO authenticated;
GRANT ALL ON FUNCTION public.create_inbox_webhook_token(p_workspace_id uuid, p_name text) TO service_role;


--
-- Name: FUNCTION create_workspace_invite(p_workspace_id uuid, p_role text, p_ttl interval); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_workspace_invite(p_workspace_id uuid, p_role text, p_ttl interval) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_workspace_invite(p_workspace_id uuid, p_role text, p_ttl interval) TO authenticated;
GRANT ALL ON FUNCTION public.create_workspace_invite(p_workspace_id uuid, p_role text, p_ttl interval) TO service_role;


--
-- Name: FUNCTION current_user_is_system_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.current_user_is_system_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.current_user_is_system_admin() TO authenticated;
GRANT ALL ON FUNCTION public.current_user_is_system_admin() TO service_role;


--
-- Name: FUNCTION get_admin_task_counts(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_admin_task_counts() FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_admin_task_counts() TO service_role;


--
-- Name: FUNCTION guard_project_trash_transition(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.guard_project_trash_transition() TO anon;
GRANT ALL ON FUNCTION public.guard_project_trash_transition() TO authenticated;
GRANT ALL ON FUNCTION public.guard_project_trash_transition() TO service_role;


--
-- Name: FUNCTION is_system_admin(check_user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_system_admin(check_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_system_admin(check_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_system_admin(check_user_id uuid) TO service_role;


--
-- Name: FUNCTION is_workspace_member(ws_id uuid, uid uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_workspace_member(ws_id uuid, uid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_workspace_member(ws_id uuid, uid uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_workspace_member(ws_id uuid, uid uuid) TO service_role;


--
-- Name: FUNCTION reorder_tasks(items jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reorder_tasks(items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reorder_tasks(items jsonb) TO anon;
GRANT ALL ON FUNCTION public.reorder_tasks(items jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.reorder_tasks(items jsonb) TO service_role;


--
-- Name: FUNCTION reset_task_reminder_delivery_flags(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.reset_task_reminder_delivery_flags() TO anon;
GRANT ALL ON FUNCTION public.reset_task_reminder_delivery_flags() TO authenticated;
GRANT ALL ON FUNCTION public.reset_task_reminder_delivery_flags() TO service_role;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_updated_at() TO anon;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: FUNCTION tag_studio_change(p_workspace_id uuid, p_action text, p_tag_id uuid, p_target_id uuid, p_snapshot jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tag_studio_change(p_workspace_id uuid, p_action text, p_tag_id uuid, p_target_id uuid, p_snapshot jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tag_studio_change(p_workspace_id uuid, p_action text, p_tag_id uuid, p_target_id uuid, p_snapshot jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.tag_studio_change(p_workspace_id uuid, p_action text, p_tag_id uuid, p_target_id uuid, p_snapshot jsonb) TO service_role;


--
-- Name: FUNCTION user_admin_workspace_ids(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_admin_workspace_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_admin_workspace_ids() TO authenticated;
GRANT ALL ON FUNCTION public.user_admin_workspace_ids() TO service_role;


--
-- Name: FUNCTION user_editor_workspace_ids(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_editor_workspace_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_editor_workspace_ids() TO authenticated;
GRANT ALL ON FUNCTION public.user_editor_workspace_ids() TO service_role;


--
-- Name: FUNCTION user_owner_workspace_ids(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_owner_workspace_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_owner_workspace_ids() TO authenticated;
GRANT ALL ON FUNCTION public.user_owner_workspace_ids() TO service_role;


--
-- Name: FUNCTION user_workspace_ids(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.user_workspace_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_workspace_ids() TO authenticated;
GRANT ALL ON FUNCTION public.user_workspace_ids() TO service_role;


--
-- Name: FUNCTION workspace_role(ws_id uuid, uid uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.workspace_role(ws_id uuid, uid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.workspace_role(ws_id uuid, uid uuid) TO authenticated;
GRANT ALL ON FUNCTION public.workspace_role(ws_id uuid, uid uuid) TO service_role;


--
-- Name: TABLE ai_rate_limits; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_rate_limits TO service_role;


--
-- Name: TABLE app_admins; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.app_admins TO authenticated;
GRANT ALL ON TABLE public.app_admins TO service_role;


--
-- Name: TABLE app_error_logs; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN ON TABLE public.app_error_logs TO authenticated;
GRANT ALL ON TABLE public.app_error_logs TO service_role;


--
-- Name: TABLE attachments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.attachments TO authenticated;
GRANT ALL ON TABLE public.attachments TO service_role;


--
-- Name: TABLE notes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.notes TO authenticated;
GRANT ALL ON TABLE public.notes TO service_role;


--
-- Name: TABLE notification_preferences; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notification_preferences TO anon;
GRANT ALL ON TABLE public.notification_preferences TO authenticated;
GRANT ALL ON TABLE public.notification_preferences TO service_role;


--
-- Name: TABLE personal_work_plans; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.personal_work_plans TO service_role;
GRANT SELECT,INSERT ON TABLE public.personal_work_plans TO authenticated;


--
-- Name: COLUMN personal_work_plans.revision; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(revision) ON TABLE public.personal_work_plans TO authenticated;


--
-- Name: COLUMN personal_work_plans.plan; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(plan) ON TABLE public.personal_work_plans TO authenticated;


--
-- Name: TABLE project_chats; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.project_chats TO authenticated;
GRANT ALL ON TABLE public.project_chats TO service_role;


--
-- Name: TABLE projects; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.projects TO authenticated;
GRANT ALL ON TABLE public.projects TO service_role;


--
-- Name: TABLE push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;


--
-- Name: TABLE quick_todos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.quick_todos TO authenticated;
GRANT ALL ON TABLE public.quick_todos TO service_role;


--
-- Name: TABLE tags; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.tags TO authenticated;
GRANT ALL ON TABLE public.tags TO service_role;


--
-- Name: TABLE task_tags; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.task_tags TO authenticated;
GRANT ALL ON TABLE public.task_tags TO service_role;


--
-- Name: TABLE tasks; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.tasks TO authenticated;
GRANT ALL ON TABLE public.tasks TO service_role;


--
-- Name: TABLE user_api_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_api_tokens TO anon;
GRANT ALL ON TABLE public.user_api_tokens TO authenticated;
GRANT ALL ON TABLE public.user_api_tokens TO service_role;


--
-- Name: TABLE user_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.user_profiles TO authenticated;
GRANT ALL ON TABLE public.user_profiles TO service_role;


--
-- Name: TABLE workspace_invites; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.workspace_invites TO authenticated;
GRANT ALL ON TABLE public.workspace_invites TO service_role;


--
-- Name: TABLE workspace_members; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.workspace_members TO authenticated;
GRANT ALL ON TABLE public.workspace_members TO service_role;


--
-- Name: TABLE workspaces; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.workspaces TO authenticated;
GRANT ALL ON TABLE public.workspaces TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Přílohy: soukromé úložiště a pravidla (mimo schéma public)
--

INSERT INTO storage.buckets (id, name, public, file_size_limit) VALUES ('attachments', 'attachments', false, 10485760) ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Delete own files" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'attachments'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));

CREATE POLICY "Upload own files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'attachments'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));

--
-- Živé změny úkolů mezi zařízeními
--

ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
