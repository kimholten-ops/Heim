-- =====================================================================
-- 0027 – varsler som kommer selv om appen er lukket
--   * hver telefon velger selv hva den vil ha
--   * faste avtaler får ett varsel per gang, ikke ett for hele serien
--   * nøklene ligger i Supabase Vault og kan bare leses av tjeneren
-- Selve tidsplanen settes i supabase/tidsplan.sql, for den trenger appens adresse.
-- =====================================================================

alter table public.push_subscriptions
  add column if not exists avtaler boolean not null default true,
  add column if not exists dagen   boolean not null default true;
create index if not exists push_subscriptions_bruker_idx on public.push_subscriptions (auth_user_id);

alter table public.notifications add column if not exists forekomst timestamptz;
drop index if exists public.notifications_dedup_idx;
create unique index notifications_dedup_idx on public.notifications (member_id, type, ref_id, forekomst);

-- Henter en hemmelighet fra Vault. Med p_lag lages den hvis den mangler.
create or replace function public.heim_hemmelighet(p_navn text, p_lag boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = p_navn;
  if v is null and p_lag then
    perform pg_advisory_xact_lock(hashtext(p_navn));
    select decrypted_secret into v from vault.decrypted_secrets where name = p_navn;
    if v is null then
      v := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      perform vault.create_secret(v, p_navn);
    end if;
  end if;
  return v;
end; $$;

-- Det tjeneren trenger for å sende varsler.
create or replace function public.varselnokler()
returns table (utloser text, offentlig text, privat text) language sql security definer set search_path = '' as $$
  select public.heim_hemmelighet('heim_utloser', true), public.heim_hemmelighet('heim_vapid_offentlig'), public.heim_hemmelighet('heim_vapid_privat');
$$;

-- Lagrer nøkkelparet første gang. Finnes det et fra før, beholdes det, ellers slutter alle telefoner å få varsler.
create or replace function public.lagre_varselnokler(p_offentlig text, p_privat text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('heim_vapid'));
  if public.heim_hemmelighet('heim_vapid_privat') is null then
    perform vault.create_secret(p_offentlig, 'heim_vapid_offentlig');
    perform vault.create_secret(p_privat, 'heim_vapid_privat');
  end if;
end; $$;

-- Kalles av tidsplanen hvert femte minutt. Rydder bort varsler eldre enn 30 dager, og vekker appen når noen har slått på varsler.
create or replace function public.send_varsler(p_adresse text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where created_at < now() - interval '30 days';
  if not exists (select 1 from public.push_subscriptions) then return; end if;
  perform net.http_post(
    url := p_adresse || '/api/varsler/send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || public.heim_hemmelighet('heim_utloser', true)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end; $$;

revoke all on function public.heim_hemmelighet(text, boolean), public.varselnokler(), public.lagre_varselnokler(text, text), public.send_varsler(text) from public, anon, authenticated;
grant execute on function public.varselnokler(), public.lagre_varselnokler(text, text) to service_role;
revoke all on function public.heim_hemmelighet(text, boolean), public.send_varsler(text) from service_role;
