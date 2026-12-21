-- Inkrementální migrace: volitelný vlastní piktogram pro každý projekt.
-- Stávající RLS na public.projects zůstává beze změny.
-- Bezpečný návrat (rollback):
--   ALTER TABLE public.projects DROP COLUMN IF EXISTS icon;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS icon text DEFAULT NULL;

COMMENT ON COLUMN public.projects.icon IS
  'Volitelný klíč piktogramu z PROJECT_ICON_OPTIONS (např. rocket, briefcase, globe).';
