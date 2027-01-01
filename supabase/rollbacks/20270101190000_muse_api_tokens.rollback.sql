-- Rollback for 20270101190000_muse_api_tokens.sql
-- Safe rollback: removes multi-workspace API tokens (token_type = 'api') before restoring NOT NULL on workspace_id.
-- WARNING: Review if any production 'api' tokens exist before running.

DROP FUNCTION IF EXISTS public.revoke_user_api_token(uuid);
DROP FUNCTION IF EXISTS public.create_api_token(text, uuid[], text[], timestamptz);

DROP TABLE IF EXISTS public.api_idempotency_keys;
DROP TABLE IF EXISTS public.user_api_token_workspaces;

DELETE FROM public.user_api_tokens WHERE token_type = 'api';

DROP INDEX IF EXISTS public.user_api_tokens_user_type_active_idx;

ALTER TABLE public.user_api_tokens
  DROP CONSTRAINT IF EXISTS user_api_tokens_scopes_check,
  DROP CONSTRAINT IF EXISTS user_api_tokens_webhook_workspace_check,
  DROP CONSTRAINT IF EXISTS user_api_tokens_type_check;

ALTER TABLE public.user_api_tokens
  DROP COLUMN IF EXISTS expires_at,
  DROP COLUMN IF EXISTS scopes,
  DROP COLUMN IF EXISTS token_type;

ALTER TABLE public.user_api_tokens
  ALTER COLUMN workspace_id SET NOT NULL;

-- Restore original create_inbox_webhook_token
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

REVOKE ALL ON FUNCTION public.create_inbox_webhook_token(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_inbox_webhook_token(uuid, text) TO authenticated;
