-- Multi-workspace API tokens with scopes and optional expiry for Muse / external assistants.
-- Backward-compatible: existing inbox_webhook tokens keep working with scope ['inbox:write']
-- and cannot read data or access muse-api.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Extend public.user_api_tokens
ALTER TABLE public.user_api_tokens
  ALTER COLUMN workspace_id DROP NOT NULL;

ALTER TABLE public.user_api_tokens
  ADD COLUMN IF NOT EXISTS token_type text NOT NULL DEFAULT 'inbox_webhook',
  ADD COLUMN IF NOT EXISTS scopes text[] NOT NULL DEFAULT ARRAY['inbox:write']::text[],
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

ALTER TABLE public.user_api_tokens
  DROP CONSTRAINT IF EXISTS user_api_tokens_type_check;
ALTER TABLE public.user_api_tokens
  ADD CONSTRAINT user_api_tokens_type_check
  CHECK (token_type IN ('inbox_webhook', 'api'));

ALTER TABLE public.user_api_tokens
  DROP CONSTRAINT IF EXISTS user_api_tokens_webhook_workspace_check;
ALTER TABLE public.user_api_tokens
  ADD CONSTRAINT user_api_tokens_webhook_workspace_check
  CHECK (token_type <> 'inbox_webhook' OR workspace_id IS NOT NULL);

ALTER TABLE public.user_api_tokens
  DROP CONSTRAINT IF EXISTS user_api_tokens_scopes_check;
ALTER TABLE public.user_api_tokens
  ADD CONSTRAINT user_api_tokens_scopes_check
  CHECK (
    cardinality(scopes) > 0
    AND scopes <@ ARRAY['inbox:write', 'workspace:read', 'workspace:write', 'notes:read']::text[]
  );

CREATE INDEX IF NOT EXISTS user_api_tokens_user_type_active_idx
  ON public.user_api_tokens (user_id, token_type)
  WHERE revoked_at IS NULL;

-- 2. Join table for multi-workspace API tokens
CREATE TABLE IF NOT EXISTS public.user_api_token_workspaces (
  token_id uuid NOT NULL REFERENCES public.user_api_tokens(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (token_id, workspace_id)
);

CREATE INDEX IF NOT EXISTS user_api_token_workspaces_workspace_idx
  ON public.user_api_token_workspaces (workspace_id);

ALTER TABLE public.user_api_token_workspaces ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_api_token_workspaces FROM PUBLIC;
REVOKE ALL ON TABLE public.user_api_token_workspaces FROM anon;
REVOKE ALL ON TABLE public.user_api_token_workspaces FROM authenticated;
GRANT SELECT ON TABLE public.user_api_token_workspaces TO authenticated;

DROP POLICY IF EXISTS "Users can view own api token workspaces" ON public.user_api_token_workspaces;
CREATE POLICY "Users can view own api token workspaces"
  ON public.user_api_token_workspaces
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_api_tokens t
      WHERE t.id = user_api_token_workspaces.token_id
        AND t.user_id = auth.uid()
    )
  );

-- 3. Idempotency store for API mutations (service role only)
CREATE TABLE IF NOT EXISTS public.api_idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id uuid NOT NULL REFERENCES public.user_api_tokens(id) ON DELETE CASCADE,
  action text NOT NULL,
  idempotency_key text NOT NULL,
  status_code integer NOT NULL,
  response_body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (token_id, action, idempotency_key)
);

CREATE INDEX IF NOT EXISTS api_idempotency_keys_created_at_idx
  ON public.api_idempotency_keys (created_at);

ALTER TABLE public.api_idempotency_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.api_idempotency_keys FROM PUBLIC;
REVOKE ALL ON TABLE public.api_idempotency_keys FROM anon;
REVOKE ALL ON TABLE public.api_idempotency_keys FROM authenticated;

-- 4. Keep create_inbox_webhook_token explicit about type and scope
CREATE OR REPLACE FUNCTION public.create_inbox_webhook_token(
  p_workspace_id uuid,
  p_name text DEFAULT 'Shortcuts / Webhook'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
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

  INSERT INTO public.user_api_tokens (
    user_id,
    workspace_id,
    name,
    token_hash,
    token_type,
    scopes
  )
  VALUES (
    v_user_id,
    p_workspace_id,
    v_name,
    v_hash,
    'inbox_webhook',
    ARRAY['inbox:write']::text[]
  )
  RETURNING id, created_at INTO v_id, v_created_at;

  RETURN jsonb_build_object(
    'id', v_id,
    'token', v_token,
    'name', v_name,
    'workspace_id', p_workspace_id,
    'token_type', 'inbox_webhook',
    'scopes', ARRAY['inbox:write']::text[],
    'created_at', v_created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_inbox_webhook_token(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_inbox_webhook_token(uuid, text) TO authenticated;

-- 5. RPC to create multi-workspace scoped API token
CREATE OR REPLACE FUNCTION public.create_api_token(
  p_name text,
  p_workspace_ids uuid[],
  p_scopes text[],
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text;
  v_ws_ids uuid[];
  v_scopes text[];
  v_allowed_scopes text[] := ARRAY['workspace:read', 'workspace:write', 'notes:read']::text[];
  v_member_count integer;
  v_writer_count integer;
  v_token text;
  v_hash text;
  v_id uuid;
  v_created_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT w), ARRAY[]::uuid[])
    INTO v_ws_ids
    FROM unnest(COALESCE(p_workspace_ids, ARRAY[]::uuid[])) AS w
   WHERE w IS NOT NULL;

  IF cardinality(v_ws_ids) = 0 THEN
    RAISE EXCEPTION 'At least one workspace is required' USING ERRCODE = '22023';
  END IF;

  IF cardinality(v_ws_ids) > 50 THEN
    RAISE EXCEPTION 'Too many workspaces selected' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT s), ARRAY[]::text[])
    INTO v_scopes
    FROM unnest(COALESCE(p_scopes, ARRAY[]::text[])) AS s
   WHERE s IS NOT NULL AND BTRIM(s) <> '';

  IF cardinality(v_scopes) = 0 THEN
    RAISE EXCEPTION 'At least one scope is required' USING ERRCODE = '22023';
  END IF;

  IF NOT (v_scopes <@ v_allowed_scopes) THEN
    RAISE EXCEPTION 'Invalid token scope' USING ERRCODE = '22023';
  END IF;

  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN
    RAISE EXCEPTION 'Expiration must be in the future' USING ERRCODE = '22023';
  END IF;

  SELECT count(DISTINCT workspace_id)
    INTO v_member_count
    FROM public.workspace_members
   WHERE user_id = v_user_id
     AND workspace_id = ANY(v_ws_ids);

  IF v_member_count <> cardinality(v_ws_ids) THEN
    RAISE EXCEPTION 'Insufficient workspace permissions' USING ERRCODE = '42501';
  END IF;

  IF 'workspace:write' = ANY(v_scopes) THEN
    SELECT count(DISTINCT workspace_id)
      INTO v_writer_count
      FROM public.workspace_members
     WHERE user_id = v_user_id
       AND workspace_id = ANY(v_ws_ids)
       AND role IN ('owner', 'admin', 'member');

    IF v_writer_count = 0 THEN
      RAISE EXCEPTION 'Write scope requires editor role in at least one workspace' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_name := COALESCE(NULLIF(BTRIM(LEFT(p_name, 80)), ''), 'Muse API');
  v_token := 'znt_' || encode(gen_random_bytes(24), 'hex');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.user_api_tokens (
    user_id,
    workspace_id,
    name,
    token_hash,
    token_type,
    scopes,
    expires_at
  )
  VALUES (
    v_user_id,
    NULL,
    v_name,
    v_hash,
    'api',
    v_scopes,
    p_expires_at
  )
  RETURNING id, created_at INTO v_id, v_created_at;

  INSERT INTO public.user_api_token_workspaces (token_id, workspace_id)
  SELECT v_id, w
    FROM unnest(v_ws_ids) AS w;

  RETURN jsonb_build_object(
    'id', v_id,
    'token', v_token,
    'name', v_name,
    'token_type', 'api',
    'scopes', v_scopes,
    'workspace_ids', v_ws_ids,
    'expires_at', p_expires_at,
    'created_at', v_created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_api_token(text, uuid[], text[], timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_api_token(text, uuid[], text[], timestamptz) TO authenticated;

-- 6. RPC to revoke own API token
CREATE OR REPLACE FUNCTION public.revoke_user_api_token(p_token_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_updated integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  UPDATE public.user_api_tokens
     SET revoked_at = now()
   WHERE id = p_token_id
     AND user_id = v_user_id
     AND revoked_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_user_api_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_user_api_token(uuid) TO authenticated;
