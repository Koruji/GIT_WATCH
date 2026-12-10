-- =============================================================================
-- GitWatch — espaces collaboratifs : invitations par e-mail et gestion des membres
-- Un admin (owner / admin) invite une adresse e-mail. La personne qui possède ce compte
-- (e-mail confirmé) accepte dans l'application et devient `member` : lecture seule.
-- Aucun e-mail n'est envoyé.
-- Idempotente : peut être rejouée sans erreur.
-- =============================================================================

-- ---------- Invitations ------------------------------------------------------
create table if not exists public.tenant_invitations (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  email      text not null check (email = lower(trim(email)) and position('@' in email) > 1),
  invited_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);

create index if not exists tenant_invitations_email_idx on public.tenant_invitations (email);

alter table public.tenant_invitations enable row level security;

drop policy if exists "invitations : lecture par les admins" on public.tenant_invitations;
create policy "invitations : lecture par les admins" on public.tenant_invitations
  for select to authenticated using (public.is_tenant_admin(tenant_id));

drop policy if exists "invitations : création par les admins" on public.tenant_invitations;
create policy "invitations : création par les admins" on public.tenant_invitations
  for insert to authenticated with check (public.is_tenant_admin(tenant_id));

drop policy if exists "invitations : annulation par les admins" on public.tenant_invitations;
create policy "invitations : annulation par les admins" on public.tenant_invitations
  for delete to authenticated using (public.is_tenant_admin(tenant_id));

revoke all on public.tenant_invitations from anon, authenticated;
grant all on public.tenant_invitations to service_role;
grant select, delete on public.tenant_invitations to authenticated;
grant insert (tenant_id, email) on public.tenant_invitations to authenticated;

-- ---------- Côté invité ------------------------------------------------------
-- L'invité n'est pas encore membre : la RLS lui cache tout, d'où des fonctions
-- `security definer` limitées aux invitations adressées à SON e-mail confirmé.
create or replace function public.my_invitations()
returns table (id uuid, tenant_id uuid, tenant_name text, invited_by_name text)
language sql stable security definer set search_path = public, pg_temp
as $$
  select i.id, i.tenant_id, t.name, p.display_name
    from public.tenant_invitations i
    join auth.users u    on u.id = auth.uid()
                        and lower(u.email) = i.email
                        and u.email_confirmed_at is not null
    join public.tenants t on t.id = i.tenant_id
    left join public.profiles p on p.id = i.invited_by
   order by i.created_at;
$$;

create or replace function public.accept_invitation(p_invitation_id uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_tenant uuid;
begin
  delete from public.tenant_invitations i
   using auth.users u
   where i.id = p_invitation_id
     and u.id = auth.uid()
     and lower(u.email) = i.email
     and u.email_confirmed_at is not null
  returning i.tenant_id into v_tenant;

  if v_tenant is null then
    raise exception 'Invitation introuvable.' using errcode = 'P0002';
  end if;

  insert into public.tenant_members (tenant_id, user_id, role)
  values (v_tenant, auth.uid(), 'member')
  on conflict (tenant_id, user_id) do nothing; -- déjà membre : son rôle ne change pas

  return v_tenant;
end;
$$;

create or replace function public.decline_invitation(p_invitation_id uuid)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  delete from public.tenant_invitations i
   using auth.users u
   where i.id = p_invitation_id
     and u.id = auth.uid()
     and lower(u.email) = i.email
     and u.email_confirmed_at is not null;
$$;

-- ---------- Membres d'un espace ----------------------------------------------
-- Les profils et les e-mails des autres ne sont pas lisibles directement.
create or replace function public.list_workspace_members(p_tenant_id uuid)
returns table (user_id uuid, display_name text, email text, role public.member_role)
language sql stable security definer set search_path = public, pg_temp
as $$
  select m.user_id, p.display_name, u.email::text, m.role
    from public.tenant_members m
    join auth.users u      on u.id = m.user_id
    join public.profiles p on p.id = m.user_id
   where m.tenant_id = p_tenant_id
     and public.is_tenant_member(p_tenant_id)
   order by m.role, p.display_name;
$$;

-- Retire un membre. Le propriétaire ne peut pas être retiré, ni soi-même.
create or replace function public.remove_workspace_member(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not public.is_tenant_admin(p_tenant_id) then
    raise exception 'Action réservée aux administrateurs.' using errcode = '42501';
  end if;

  delete from public.tenant_members
   where tenant_id = p_tenant_id
     and user_id = p_user_id
     and user_id <> auth.uid()
     and role <> 'owner';

  if not found then
    raise exception 'Ce membre ne peut pas être retiré.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.my_invitations()                    from public, anon;
revoke all on function public.accept_invitation(uuid)             from public, anon;
revoke all on function public.decline_invitation(uuid)            from public, anon;
revoke all on function public.list_workspace_members(uuid)        from public, anon;
revoke all on function public.remove_workspace_member(uuid, uuid) from public, anon;
grant execute on function public.my_invitations()                    to authenticated;
grant execute on function public.accept_invitation(uuid)             to authenticated;
grant execute on function public.decline_invitation(uuid)            to authenticated;
grant execute on function public.list_workspace_members(uuid)        to authenticated;
grant execute on function public.remove_workspace_member(uuid, uuid) to authenticated;
