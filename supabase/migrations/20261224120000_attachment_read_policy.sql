-- Přílohy: členové prostoru smí otevřít jeho soubory. Bez práva čtení nešel vytvořit odkaz
-- na soubor a mazání nechávalo soubor v úložišti. Nahrávání a mazání se nemění.
-- Návrat: drop policy "Read workspace files" on storage.objects;

-- Kdo soubor nahrál (první složka cesty), musí být členem stejného prostoru jako příloha,
-- takže záznam s cizí cestou soubor nezpřístupní. Vnořené tabulky hlídají vlastní pravidla.
create policy "Read workspace files" on storage.objects for select to authenticated
  using (
    bucket_id = 'attachments'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.attachments a
        join public.workspace_members m on m.workspace_id = a.workspace_id
        where a.storage_path = objects.name
          and m.user_id::text = (storage.foldername(objects.name))[1]
      )
    )
  );

create index if not exists attachments_storage_path_idx on public.attachments(storage_path);
