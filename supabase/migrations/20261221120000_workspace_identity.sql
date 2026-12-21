-- Inkrementální migrace: synchronizace vizuální identity pracovního prostoru
-- (symbol, barva, vlastní HEX, vzor, popis) napříč zařízeními.
-- Stávající RLS na public.workspaces zůstává beze změny (zapisuje jen owner).
-- Bezpečný návrat (rollback):
--   ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_identity_valid;
--   ALTER TABLE public.workspaces DROP COLUMN IF EXISTS identity;

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS identity jsonb DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'workspaces_identity_valid'
      AND conrelid = 'public.workspaces'::regclass
  ) THEN
    ALTER TABLE public.workspaces
      ADD CONSTRAINT workspaces_identity_valid CHECK (
        identity IS NULL
        OR (
          jsonb_typeof(identity) = 'object'
          AND octet_length(identity::text) <= 512
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.workspaces.identity IS
  'Volitelná sdílená identita prostoru: { theme: 0..5, mark: 0..17, pattern: 0..2, hex: "#RRGGBB"|"", description: string }';
