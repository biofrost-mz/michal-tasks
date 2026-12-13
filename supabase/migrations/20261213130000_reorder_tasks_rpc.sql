-- Atomické hromadné přeřazení pozic úkolů (nahrazuje N paralelních UPDATE při drag-and-drop).
-- SECURITY INVOKER respektuje všechny stávající RLS politiky na public.tasks.

CREATE OR REPLACE FUNCTION public.reorder_tasks(items jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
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

REVOKE ALL ON FUNCTION public.reorder_tasks(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reorder_tasks(jsonb) TO authenticated;
