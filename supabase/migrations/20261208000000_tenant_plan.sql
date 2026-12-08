-- Plan d'abonnement par tenant (Free / Pro / Team).
-- La Gateway lit cette colonne pour appliquer les limites (ex. nombre de dépôts) ;
-- elle remplace la variable d'environnement globale TENANT_PLAN.
-- Aucun droit d'écriture pour `authenticated` : un utilisateur ne doit pas pouvoir changer son plan.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'plan_id' and typnamespace = 'public'::regnamespace) then
    create type public.plan_id as enum ('free', 'pro', 'team');
  end if;
end
$$;

alter table public.tenants
  add column if not exists plan public.plan_id not null default 'free';

-- Le front lit déjà `tenants` (colonnes explicites ou table entière selon les droits Supabase) ;
-- on rend explicite la lecture de `plan`, et on garantit l'absence d'écriture.
grant select (plan) on public.tenants to authenticated;
revoke insert (plan), update (plan) on public.tenants from authenticated;
