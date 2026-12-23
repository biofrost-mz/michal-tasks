-- Měsíční opakování z 29.–31.: den, ke kterému se má po kratším měsíci vrátit.
-- Aplikace funguje i bez sloupce, jen si původní den nepamatuje. Pravidla přístupu k tasks se nemění.
-- Návrat: alter table public.tasks drop column recurrence_day;

alter table public.tasks
  add column if not exists recurrence_day smallint
  check (recurrence_day is null or recurrence_day between 29 and 31);

comment on column public.tasks.recurrence_day is 'Původní den měsíčního opakování, když ho kratší měsíc zkrátil.';

notify pgrst, 'reload schema';
