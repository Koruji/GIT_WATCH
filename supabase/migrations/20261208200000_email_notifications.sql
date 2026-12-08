-- Notifications e-mail d'analyse (envoi par N8N).
--
-- Principe : N8N n'a PAS accès à auth.users ni à user_settings. Après avoir écrit l'analyse, il appelle
--   select * from public.claim_event_notification('<event_id>');
-- La fonction (security definer) :
--   1. marque l'analyse comme notifiée (analyses.notified_at) de façon atomique : un seul appel « gagne »,
--      donc pas de doublon si N8N rejoue le workflow ;
--   2. renvoie une ligne par destinataire : membres du tenant dont l'e-mail est confirmé,
--      `email_notifications = true` et `notify_min_urgency <= urgence de l'analyse`.
-- Si l'envoi échoue, N8N appelle `release_event_notification(event_id)` pour pouvoir réessayer.
-- Exécutables uniquement par service_role et n8n_worker (jamais par anon / authenticated).

alter table public.analyses add column if not exists notified_at timestamptz;

create or replace function public.claim_event_notification(p_event_id uuid)
returns table (
  email           text,
  display_name    text,
  repo_full_name  text,
  event_type      public.event_type,
  ref             text,
  title           text,
  url             text,
  author_login    text,
  category        public.event_category,
  urgency         public.urgency_level,
  labels          text[],
  summary         text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tenant_id uuid;
begin
  update public.analyses a
     set notified_at = now()
   where a.event_id = p_event_id
     and a.notified_at is null
  returning a.tenant_id into v_tenant_id;

  if v_tenant_id is null then
    return; -- analyse absente ou déjà notifiée
  end if;

  return query
    select u.email::text,
           p.display_name,
           r.full_name,
           e.event_type,
           e.ref,
           e.title,
           e.url,
           e.author_login,
           a.category,
           a.urgency,
           a.labels,
           a.summary
      from public.analyses a
      join public.events e          on e.id = a.event_id
      join public.repositories r    on r.id = e.repository_id
      join public.tenant_members m  on m.tenant_id = a.tenant_id
      join auth.users u             on u.id = m.user_id
      join public.profiles p        on p.id = m.user_id
      left join public.user_settings s on s.user_id = m.user_id
     where a.event_id = p_event_id
       and u.email is not null
       and u.email_confirmed_at is not null
       and coalesce(s.email_notifications, true)
       and a.urgency >= coalesce(s.notify_min_urgency, 'high'::public.urgency_level);
end;
$$;

create or replace function public.release_event_notification(p_event_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.analyses set notified_at = null where event_id = p_event_id;
$$;

revoke all on function public.claim_event_notification(uuid)   from public, anon, authenticated;
revoke all on function public.release_event_notification(uuid) from public, anon, authenticated;
grant execute on function public.claim_event_notification(uuid)   to service_role;
grant execute on function public.release_event_notification(uuid) to service_role;

-- Le rôle n8n_worker est créé hors de ce dépôt : on ne l'utilise que s'il existe.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'n8n_worker') then
    grant execute on function public.claim_event_notification(uuid)   to n8n_worker;
    grant execute on function public.release_event_notification(uuid) to n8n_worker;
  end if;
end
$$;
