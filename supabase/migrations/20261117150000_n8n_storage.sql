-- =============================================================================
-- GitWatch — migration 2 : N8N dans Supabase
--
--  1. Schéma `n8n`  : stockage INTERNE de N8N (workflows, identifiants, exécutions),
--                     isolé des tables de l'application et non exposé par l'API Supabase.
--  2. Rôle n8n_user : propriétaire de ce schéma, AUCUN accès aux tables de l'application.
--  3. Rôle n8n_worker : accès minimal aux données de l'application (lire les événements,
--                     écrire les analyses). N8N n'a donc JAMAIS la clé service_role.
--  4. Suivi des tentatives d'analyse sur `events` (reprise des événements `pending`).
--  5. Mise à jour du trigger d'inscription (nom de l'espace saisi) — idempotent.
--
-- Sans danger à rejouer. Les MOTS DE PASSE des rôles ne sont PAS dans ce fichier :
-- voir la section « Mots de passe » du brief (à exécuter à part, jamais dans Git).
-- =============================================================================

-- ---------- 5. Trigger d'inscription : nom de l'espace saisi -------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_name      text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1));
  v_workspace text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'workspace_name'), ''), 'Espace de ' || v_name);
  v_tenant    uuid;
begin
  insert into public.profiles (id, display_name) values (new.id, v_name);
  insert into public.tenants (name) values (v_workspace) returning id into v_tenant;
  insert into public.tenant_members (tenant_id, user_id, role) values (v_tenant, new.id, 'owner');
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

-- ---------- 4. Suivi des analyses (reprise après mise en veille de N8N) --------
alter table public.events
  add column if not exists analysis_attempts integer not null default 0,
  add column if not exists analysis_error    text;

create index if not exists events_pending_idx
  on public.events (received_at) where status = 'pending';

-- ---------- 2 et 3. Rôles (sans mot de passe : voir le brief) -------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'n8n_user') then
    create role n8n_user login;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'n8n_worker') then
    create role n8n_worker login;
  end if;
end
$$;

-- ---------- 1. Schéma n8n -------------------------------------------------------
create schema if not exists n8n;
revoke all on schema n8n from public, anon, authenticated;
grant usage, create on schema n8n to n8n_user;
-- N'AJOUTEZ PAS « n8n » dans Settings > API > Exposed schemas.

-- n8n_user ne doit rien pouvoir lire dans l'application.
revoke all on all tables in schema public from n8n_user, n8n_worker;

-- ---------- 3. Droits minimaux de n8n_worker -----------------------------------
grant usage on schema public to n8n_worker;

grant select on public.repositories to n8n_worker;
grant select, update (status, analysis_attempts, analysis_error) on public.events to n8n_worker;
grant select, insert, update on public.analyses to n8n_worker;  -- update : ré-analyse (upsert)

-- La RLS reste active : n8n_worker n'est pas service_role, il lui faut des policies.
drop policy if exists "n8n : lecture des dépôts" on public.repositories;
create policy "n8n : lecture des dépôts" on public.repositories
  for select to n8n_worker using (true);

drop policy if exists "n8n : lecture des événements" on public.events;
create policy "n8n : lecture des événements" on public.events
  for select to n8n_worker using (true);

drop policy if exists "n8n : mise à jour du suivi d'analyse" on public.events;
create policy "n8n : mise à jour du suivi d'analyse" on public.events
  for update to n8n_worker using (true) with check (true);

drop policy if exists "n8n : lecture des analyses" on public.analyses;
create policy "n8n : lecture des analyses" on public.analyses
  for select to n8n_worker using (true);

drop policy if exists "n8n : écriture des analyses" on public.analyses;
create policy "n8n : écriture des analyses" on public.analyses
  for insert to n8n_worker with check (true);

drop policy if exists "n8n : mise à jour des analyses" on public.analyses;
create policy "n8n : mise à jour des analyses" on public.analyses
  for update to n8n_worker using (true) with check (true);
