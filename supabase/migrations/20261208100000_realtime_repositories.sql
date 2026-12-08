-- Realtime : ajoute `repositories` à la publication `supabase_realtime`.
-- Le front écoute les UPDATE de `repositories` pour afficher en direct le passage du webhook
-- de `pending` à `ok` (ping GitHub). Sans cette ligne, aucun changement n'est diffusé.
-- La RLS s'applique aux messages Realtime : chaque utilisateur ne reçoit que les dépôts de ses tenants.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'repositories'
  ) then
    alter publication supabase_realtime add table public.repositories;
  end if;
end
$$;
