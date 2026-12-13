CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.user_api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Shortcuts / Webhook',
  token_hash text NOT NULL UNIQUE,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_api_tokens_user_workspace_idx
  ON public.user_api_tokens (user_id, workspace_id)
  WHERE revoked_at IS NULL;

ALTER TABLE public.user_api_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own api tokens" ON public.user_api_tokens;
CREATE POLICY "Users can view own api tokens"
  ON public.user_api_tokens
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own api tokens" ON public.user_api_tokens;
CREATE POLICY "Users can update own api tokens"
  ON public.user_api_tokens
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own api tokens" ON public.user_api_tokens;
CREATE POLICY "Users can delete own api tokens"
  ON public.user_api_tokens
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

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
