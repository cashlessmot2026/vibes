-- =====================================================================
--  San Andrés Vibes · Alquiler de buggies / mulas
--  Ejecuta DESPUÉS de schema.sql: Supabase → SQL Editor → New query → Run
--  Es idempotente: se puede volver a ejecutar sin perder datos.
--
--  Perfiles (todos con usuario/clave propios, sin Supabase Auth):
--    · admin     → todo (vehículos, documentos, operarios, rutas, lugares, encuesta)
--    · operator  → crea alquileres, termina alquileres, crea vehículos, ve el mapa
--    · cliente   → entra con documento + PIN que le da el operario (mientras dure el alquiler)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Roles de personal (admin / operario)
-- ---------------------------------------------------------------------
alter table public.admin_users add column if not exists role text not null default 'admin';
alter table public.admin_users add column if not exists full_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'admin_users_role_check') then
    alter table public.admin_users add constraint admin_users_role_check check (role in ('admin', 'operator'));
  end if;
end $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_sessions s
    join public.admin_users u on u.id = s.user_id
    where s.token = public.request_admin_token() and s.expires_at > now() and u.role = 'admin'
  );
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_sessions s
    where s.token = public.request_admin_token() and s.expires_at > now()
  );
$$;

create or replace function public.staff_user_id()
returns uuid language sql stable security definer set search_path = public as $$
  select s.user_id from public.admin_sessions s
  where s.token = public.request_admin_token() and s.expires_at > now();
$$;

create or replace function public.staff_role()
returns text language sql stable security definer set search_path = public as $$
  select u.role from public.admin_sessions s join public.admin_users u on u.id = s.user_id
  where s.token = public.request_admin_token() and s.expires_at > now();
$$;

-- admin_login ahora devuelve también el rol
drop function if exists public.admin_login(text, text);
create or replace function public.admin_login(p_username text, p_password text)
returns table (token text, expires_at timestamptz, username text, role text, full_name text)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_user public.admin_users%rowtype;
begin
  select * into v_user from public.admin_users u where u.username = lower(trim(p_username));
  if not found then perform pg_sleep(0.5); raise exception 'invalid_credentials'; end if;
  if v_user.locked_until is not null and v_user.locked_until > now() then raise exception 'locked'; end if;
  if v_user.password_hash <> crypt(p_password, v_user.password_hash) then
    update public.admin_users set
      failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
      locked_until    = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
    where id = v_user.id;
    perform pg_sleep(0.5);
    raise exception 'invalid_credentials';
  end if;
  update public.admin_users set failed_attempts = 0, locked_until = null where id = v_user.id;
  delete from public.admin_sessions s where s.expires_at < now();
  return query
    insert into public.admin_sessions (user_id) values (v_user.id)
    returning admin_sessions.token, admin_sessions.expires_at, v_user.username, v_user.role, v_user.full_name;
end;
$$;
grant execute on function public.admin_login(text, text) to anon, authenticated;
grant execute on function public.is_staff(), public.staff_role() to anon, authenticated;

-- Gestión de personal (solo admin)
create or replace function public.admin_list_staff()
returns table (id uuid, username text, full_name text, role text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query select u.id, u.username, u.full_name, u.role, u.created_at from public.admin_users u order by u.role, u.username;
end; $$;

create or replace function public.admin_create_staff(p_username text, p_password text, p_full_name text, p_role text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_u text := lower(trim(p_username));
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if v_u !~ '^[a-z0-9._-]{3,32}$' then raise exception 'invalid_username'; end if;
  if char_length(coalesce(p_password, '')) < 4 then raise exception 'password_too_short'; end if;
  if p_role not in ('admin', 'operator') then raise exception 'invalid_role'; end if;
  if exists (select 1 from public.admin_users where username = v_u) then raise exception 'username_taken'; end if;
  insert into public.admin_users (username, password_hash, full_name, role)
  values (v_u, crypt(p_password, gen_salt('bf')), nullif(trim(p_full_name), ''), p_role)
  returning id into v_id;
  return v_id;
end; $$;

create or replace function public.admin_set_staff_password(p_id uuid, p_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if char_length(coalesce(p_password, '')) < 4 then raise exception 'password_too_short'; end if;
  update public.admin_users set password_hash = crypt(p_password, gen_salt('bf')), failed_attempts = 0, locked_until = null where id = p_id;
  delete from public.admin_sessions where user_id = p_id;
end; $$;

create or replace function public.admin_delete_staff(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_id = public.staff_user_id() then raise exception 'cannot_delete_self'; end if;
  delete from public.admin_users where id = p_id;
end; $$;

grant execute on function public.admin_list_staff(), public.admin_create_staff(text, text, text, text),
  public.admin_set_staff_password(uuid, text), public.admin_delete_staff(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Vehículos y documentos
-- ---------------------------------------------------------------------
create table if not exists public.vehicles (
  id               uuid primary key default gen_random_uuid(),
  plate            text not null unique check (plate ~ '^[A-Z0-9-]{3,10}$'),
  name             text not null check (char_length(name) between 1 and 80),
  kind             text not null default 'buggy' check (kind in ('buggy', 'mula', 'ponton', 'otro')),
  status           text not null default 'available' check (status in ('available', 'rented', 'maintenance')),
  active           boolean not null default true,
  notes            text,
  drive_folder_url text,
  created_at       timestamptz not null default now()
);

-- Documentos (SOAT, tecnomecánica, matrícula…): un archivo subido o un enlace (p. ej. Drive)
create table if not exists public.vehicle_docs (
  id         uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  url        text not null,
  path       text,
  created_at timestamptz not null default now()
);
create index if not exists vehicle_docs_vehicle_idx on public.vehicle_docs (vehicle_id);

-- ---------------------------------------------------------------------
-- 3. Alquileres, PIN del cliente, sesiones del cliente y puntos GPS
-- ---------------------------------------------------------------------
create table if not exists public.rentals (
  id              uuid primary key default gen_random_uuid(),
  vehicle_id      uuid not null references public.vehicles (id) on delete restrict,
  operator_id     uuid references public.admin_users (id) on delete set null,
  operator_name   text,
  client_name     text not null check (char_length(client_name) between 1 and 120),
  client_document text not null,
  document_norm   text not null,
  client_phone    text,
  status          text not null default 'active' check (status in ('active', 'ended')),
  started_at      timestamptz not null default now(),
  due_at          timestamptz,
  ended_at        timestamptz,
  duration_seconds int,
  ended_by_name   text,
  gps_consent     boolean not null default false,
  fuel_photo_url  text,
  fuel_notes      text,
  notes           text,
  survey_done     boolean not null default false,
  created_at      timestamptz not null default now()
);
create index if not exists rentals_status_idx on public.rentals (status, started_at desc);
create index if not exists rentals_doc_idx on public.rentals (document_norm);
create index if not exists rentals_vehicle_idx on public.rentals (vehicle_id);

create table if not exists public.rental_secrets (
  rental_id       uuid primary key references public.rentals (id) on delete cascade,
  pin_hash        text not null,
  failed_attempts int not null default 0,
  locked_until    timestamptz
);

create table if not exists public.client_sessions (
  token      text primary key default encode(extensions.gen_random_bytes(32), 'hex'),
  rental_id  uuid not null references public.rentals (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '3 days',
  created_at timestamptz not null default now()
);

create table if not exists public.gps_points (
  id          bigint generated always as identity primary key,
  rental_id   uuid not null references public.rentals (id) on delete cascade,
  lat         double precision not null,
  lng         double precision not null,
  accuracy    real,
  recorded_at timestamptz not null default now()
);
create index if not exists gps_points_rental_idx on public.gps_points (rental_id, recorded_at);

alter table public.responses add column if not exists rental_id uuid references public.rentals (id) on delete set null;

-- ---------------------------------------------------------------------
-- 4. Lugares, rutas y ajustes (los edita el admin)
-- ---------------------------------------------------------------------
create table if not exists public.places (
  id         uuid primary key default gen_random_uuid(),
  category   text not null check (category in ('restaurant', 'food', 'beach', 'bar', 'gas', 'parking', 'other')),
  name       text not null,
  name_en    text,
  url        text,
  phone      text,
  lat        double precision,
  lng        double precision,
  notes      text,
  notes_en   text,
  position   int not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.routes (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  name_en        text,
  description    text,
  description_en text,
  maps_url       text,
  points         jsonb not null default '[]'::jsonb,   -- [{ "name": "...", "lat": 12.5, "lng": -81.7 }]
  position       int not null default 0,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists public.settings (
  key   text primary key,
  value jsonb not null default '{}'::jsonb
);

-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------
alter table public.vehicles        enable row level security;
alter table public.vehicle_docs    enable row level security;
alter table public.rentals         enable row level security;
alter table public.rental_secrets  enable row level security;  -- sin políticas: solo vía funciones
alter table public.client_sessions enable row level security;  -- sin políticas: solo vía funciones
alter table public.gps_points      enable row level security;
alter table public.places          enable row level security;
alter table public.routes          enable row level security;
alter table public.settings        enable row level security;

drop policy if exists "vehicles staff read"   on public.vehicles;
drop policy if exists "vehicles staff insert" on public.vehicles;
drop policy if exists "vehicles staff update" on public.vehicles;
drop policy if exists "vehicles admin delete" on public.vehicles;
create policy "vehicles staff read"   on public.vehicles for select to anon, authenticated using (public.is_staff());
create policy "vehicles staff insert" on public.vehicles for insert to anon, authenticated with check (public.is_staff());
create policy "vehicles staff update" on public.vehicles for update to anon, authenticated using (public.is_staff()) with check (public.is_staff());
create policy "vehicles admin delete" on public.vehicles for delete to anon, authenticated using (public.is_admin());

drop policy if exists "docs staff read"  on public.vehicle_docs;
drop policy if exists "docs admin write" on public.vehicle_docs;
create policy "docs staff read"  on public.vehicle_docs for select to anon, authenticated using (public.is_staff());
create policy "docs admin write" on public.vehicle_docs for all to anon, authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "rentals staff read"   on public.rentals;
drop policy if exists "rentals admin update" on public.rentals;
drop policy if exists "rentals admin delete" on public.rentals;
create policy "rentals staff read"   on public.rentals for select to anon, authenticated using (public.is_staff());
create policy "rentals admin update" on public.rentals for update to anon, authenticated using (public.is_admin()) with check (public.is_admin());
create policy "rentals admin delete" on public.rentals for delete to anon, authenticated using (public.is_admin());

drop policy if exists "gps staff read" on public.gps_points;
create policy "gps staff read" on public.gps_points for select to anon, authenticated using (public.is_staff());

drop policy if exists "places staff read"  on public.places;
drop policy if exists "places admin write" on public.places;
create policy "places staff read"  on public.places for select to anon, authenticated using (public.is_staff());
create policy "places admin write" on public.places for all to anon, authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "routes staff read"  on public.routes;
drop policy if exists "routes admin write" on public.routes;
create policy "routes staff read"  on public.routes for select to anon, authenticated using (public.is_staff());
create policy "routes admin write" on public.routes for all to anon, authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "settings staff read"  on public.settings;
drop policy if exists "settings admin write" on public.settings;
create policy "settings staff read"  on public.settings for select to anon, authenticated using (public.is_staff());
create policy "settings admin write" on public.settings for all to anon, authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.rental_secrets, public.client_sessions from anon, authenticated;
grant select, insert, update, delete on public.vehicles, public.vehicle_docs, public.places, public.routes, public.settings to anon, authenticated;
grant select, update, delete on public.rentals to anon, authenticated;
grant select on public.gps_points to anon, authenticated;
grant usage on sequence public.gps_points_id_seq to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Funciones del personal: crear / terminar alquiler
-- ---------------------------------------------------------------------
create or replace function public.staff_create_rental(
  p_vehicle uuid, p_name text, p_document text, p_phone text, p_due_at timestamptz, p_notes text
) returns table (rental_id uuid, pin text)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_staff uuid := public.staff_user_id();
  v_user  public.admin_users%rowtype;
  v_veh   public.vehicles%rowtype;
  v_doc   text := upper(regexp_replace(coalesce(p_document, ''), '\s', '', 'g'));
  v_pin   text;
  v_id    uuid;
begin
  if v_staff is null then raise exception 'not_authenticated'; end if;
  select * into v_user from public.admin_users where id = v_staff;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'name_required'; end if;
  if char_length(v_doc) < 4 then raise exception 'document_required'; end if;

  select * into v_veh from public.vehicles where id = p_vehicle for update;
  if not found or not v_veh.active then raise exception 'vehicle_not_found'; end if;
  if v_veh.status <> 'available' then raise exception 'vehicle_busy'; end if;
  if exists (select 1 from public.rentals r where r.document_norm = v_doc and r.status = 'active') then
    raise exception 'document_in_use';
  end if;

  v_pin := lpad((((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24))::int) % 10000)::text, 4, '0');

  insert into public.rentals (vehicle_id, operator_id, operator_name, client_name, client_document, document_norm, client_phone, due_at, notes)
  values (p_vehicle, v_staff, coalesce(v_user.full_name, v_user.username), btrim(p_name), btrim(p_document), v_doc,
          nullif(btrim(coalesce(p_phone, '')), ''), p_due_at, nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_id;
  insert into public.rental_secrets (rental_id, pin_hash) values (v_id, crypt(v_pin, gen_salt('bf')));
  update public.vehicles set status = 'rented' where id = p_vehicle;
  return query select v_id, v_pin;
end; $$;

-- Genera un PIN nuevo (si el cliente lo olvidó)
create or replace function public.staff_reset_pin(p_rental uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_pin text;
begin
  if not public.is_staff() then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.rentals where id = p_rental and status = 'active') then raise exception 'rental_not_active'; end if;
  v_pin := lpad((((('x' || encode(gen_random_bytes(3), 'hex'))::bit(24))::int) % 10000)::text, 4, '0');
  update public.rental_secrets set pin_hash = crypt(v_pin, gen_salt('bf')), failed_attempts = 0, locked_until = null where rental_id = p_rental;
  delete from public.client_sessions where rental_id = p_rental;
  return v_pin;
end; $$;

create or replace function public.staff_set_due(p_rental uuid, p_due_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'not_authenticated'; end if;
  update public.rentals set due_at = p_due_at where id = p_rental;
end; $$;

-- Termina el alquiler: guarda el tiempo de uso, el comprobante de combustible y libera el vehículo.
create or replace function public.staff_end_rental(p_rental uuid, p_fuel_url text, p_fuel_notes text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_staff uuid := public.staff_user_id();
  v_user  public.admin_users%rowtype;
  v_r     public.rentals%rowtype;
begin
  if v_staff is null then raise exception 'not_authenticated'; end if;
  select * into v_user from public.admin_users where id = v_staff;
  select * into v_r from public.rentals where id = p_rental for update;
  if not found then raise exception 'rental_not_found'; end if;
  if v_r.status <> 'active' then raise exception 'rental_not_active'; end if;
  update public.rentals set
    status = 'ended', ended_at = now(),
    duration_seconds = greatest(0, extract(epoch from (now() - started_at))::int),
    fuel_photo_url = nullif(btrim(coalesce(p_fuel_url, '')), ''),
    fuel_notes = nullif(btrim(coalesce(p_fuel_notes, '')), ''),
    ended_by_name = coalesce(v_user.full_name, v_user.username)
  where id = p_rental;
  update public.vehicles set status = 'available' where id = v_r.vehicle_id and status = 'rented';
end; $$;

grant execute on function public.staff_create_rental(uuid, text, text, text, timestamptz, text),
  public.staff_reset_pin(uuid), public.staff_set_due(uuid, timestamptz), public.staff_end_rental(uuid, text, text)
  to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. Cliente: login con documento + PIN (sin Supabase Auth)
-- ---------------------------------------------------------------------
create or replace function public.request_client_token()
returns text language sql stable as $$
  select nullif(current_setting('request.headers', true), '')::json ->> 'x-client-token';
$$;

create or replace function public.client_rental_id()
returns uuid language sql stable security definer set search_path = public as $$
  select s.rental_id from public.client_sessions s
  where s.token = public.request_client_token() and s.expires_at > now();
$$;

create or replace function public.client_login(p_document text, p_pin text)
returns table (token text, expires_at timestamptz, rental_id uuid)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_doc text := upper(regexp_replace(coalesce(p_document, ''), '\s', '', 'g'));
  v_r   public.rentals%rowtype;
  v_sec public.rental_secrets%rowtype;
begin
  select * into v_r from public.rentals r
  where r.document_norm = v_doc
    and (r.status = 'active' or (r.status = 'ended' and not r.survey_done and r.ended_at > now() - interval '3 days'))
  order by r.started_at desc limit 1;
  if not found then perform pg_sleep(0.5); raise exception 'invalid_credentials'; end if;

  select * into v_sec from public.rental_secrets where rental_id = v_r.id;
  if v_sec.locked_until is not null and v_sec.locked_until > now() then raise exception 'locked'; end if;
  if v_sec.pin_hash <> crypt(coalesce(p_pin, ''), v_sec.pin_hash) then
    update public.rental_secrets set
      failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
      locked_until    = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
    where rental_id = v_r.id;
    perform pg_sleep(0.5);
    raise exception 'invalid_credentials';
  end if;
  update public.rental_secrets set failed_attempts = 0, locked_until = null where rental_id = v_r.id;
  delete from public.client_sessions s where s.expires_at < now();
  return query
    insert into public.client_sessions (rental_id) values (v_r.id)
    returning client_sessions.token, client_sessions.expires_at, client_sessions.rental_id;
end; $$;

create or replace function public.client_logout()
returns void language sql security definer set search_path = public as $$
  delete from public.client_sessions where token = public.request_client_token();
$$;

-- Estado del alquiler del cliente (si ya terminó y respondió la encuesta, el acceso se cierra)
create or replace function public.client_me()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.client_rental_id(); v_r public.rentals%rowtype; v_v public.vehicles%rowtype;
begin
  if v_id is null then return null; end if;
  select * into v_r from public.rentals where id = v_id;
  if v_r.status = 'ended' and v_r.survey_done then return jsonb_build_object('closed', true); end if;
  select * into v_v from public.vehicles where id = v_r.vehicle_id;
  return jsonb_build_object(
    'closed', false,
    'status', v_r.status, 'client_name', v_r.client_name,
    'started_at', v_r.started_at, 'due_at', v_r.due_at, 'ended_at', v_r.ended_at,
    'gps_consent', v_r.gps_consent, 'survey_done', v_r.survey_done,
    'vehicle', jsonb_build_object('plate', v_v.plate, 'name', v_v.name, 'kind', v_v.kind)
  );
end; $$;

create or replace function public.client_set_gps(p_consent boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.rentals set gps_consent = coalesce(p_consent, false)
  where id = public.client_rental_id() and status = 'active';
end; $$;

-- Registra una posición GPS (solo con consentimiento y alquiler activo; máx. 1 cada 20 s)
create or replace function public.client_log_position(p_lat double precision, p_lng double precision, p_acc real)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.client_rental_id();
begin
  if v_id is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then return; end if;
  if not exists (select 1 from public.rentals where id = v_id and status = 'active' and gps_consent) then return; end if;
  if exists (select 1 from public.gps_points where rental_id = v_id and recorded_at > now() - interval '20 seconds') then return; end if;
  insert into public.gps_points (rental_id, lat, lng, accuracy) values (v_id, p_lat, p_lng, p_acc);
  -- Última ubicación conocida del vehículo (columnas de la sección 10)
  update public.vehicles v set last_lat = p_lat, last_lng = p_lng, last_gps_at = now(), last_gps_rental = v_id
  from public.rentals r where r.id = v_id and v.id = r.vehicle_id;
end; $$;

create or replace function public.client_docs()
returns table (id uuid, title text, url text)
language sql stable security definer set search_path = public as $$
  select d.id, d.title, d.url from public.vehicle_docs d
  join public.rentals r on r.vehicle_id = d.vehicle_id
  where r.id = public.client_rental_id() and r.status = 'active'
  order by d.created_at;
$$;

create or replace function public.client_vehicle_folder()
returns text language sql stable security definer set search_path = public as $$
  select v.drive_folder_url from public.vehicles v
  join public.rentals r on r.vehicle_id = v.id
  where r.id = public.client_rental_id() and r.status = 'active';
$$;

-- Lugares, rutas y ajustes que ve el cliente mientras su alquiler está activo
create or replace function public.client_content()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := public.client_rental_id();
begin
  if v_id is null or not exists (select 1 from public.rentals where id = v_id and status = 'active') then return null; end if;
  return jsonb_build_object(
    'places',   coalesce((select jsonb_agg(to_jsonb(p) - 'created_at' - 'active' order by p.position, p.name) from public.places p where p.active), '[]'::jsonb),
    'routes',   coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' - 'active' order by r.position, r.name) from public.routes r where r.active), '[]'::jsonb),
    'settings', coalesce((select jsonb_object_agg(s.key, s.value) from public.settings s), '{}'::jsonb)
  );
end; $$;

-- Encuesta del cliente al terminar el alquiler
create or replace function public.client_submit_survey(p_answers jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := public.client_rental_id(); v_resp uuid;
begin
  if v_id is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.rentals where id = v_id and status = 'ended' and not survey_done) then
    raise exception 'survey_not_available';
  end if;
  v_resp := public.submit_response(null, p_answers);
  update public.responses set rental_id = v_id where id = v_resp;
  update public.rentals set survey_done = true where id = v_id;
  return v_resp;
end; $$;

grant execute on function public.client_login(text, text), public.client_logout(), public.client_me(),
  public.client_set_gps(boolean), public.client_log_position(double precision, double precision, real),
  public.client_docs(), public.client_vehicle_folder(), public.client_content(), public.client_submit_survey(jsonb)
  to anon, authenticated;

-- Las preguntas activas también las lee el cliente con sesión (la encuesta ya las lee con anon)

-- ---------------------------------------------------------------------
-- 8. Archivos (documentos y comprobantes): bucket público, solo el personal sube
--    Si la subida falla por permisos, usa enlaces (Drive) en vez de archivos.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('sav-files', 'sav-files', true)
on conflict (id) do update set public = true;

drop policy if exists "sav-files staff insert" on storage.objects;
drop policy if exists "sav-files admin update" on storage.objects;
drop policy if exists "sav-files admin delete" on storage.objects;
create policy "sav-files staff insert" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'sav-files' and public.is_staff());
create policy "sav-files admin update" on storage.objects for update to anon, authenticated
  using (bucket_id = 'sav-files' and public.is_admin()) with check (bucket_id = 'sav-files' and public.is_admin());
create policy "sav-files admin delete" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'sav-files' and public.is_admin());

-- ---------------------------------------------------------------------
-- 9. Datos iniciales (solo si las tablas están vacías)
-- ---------------------------------------------------------------------
-- Vehículos: una carpeta de Drive por placa (ajusta nombre y tipo desde el panel)
insert into public.vehicles (plate, name, kind, drive_folder_url)
select plate, plate, 'buggy', 'https://drive.google.com/drive/folders/' || folder
from (values
  ('KZM608', '1zFzZVRxAm-yXBbycny9aVKQt511x92rR'), ('MYW528', '1rkTcsxNKT8CQVbKl6BGNaOGee46GT4pj'),
  ('YNZ26G', '1qpqBixWRYFRRZCEvC7auAe43Y6GVbQgI'), ('MYW630', '18WFT4N4O8SAal8xdeEEnSe4BCrJlrDJs'),
  ('MYW566', '1eqKKSKX8c5kaZ_BiU4SqoOkKoqItcT2f'), ('MYW516', '1RDa19ewfrekgu0DXT43X1DsUL_fVEZ2S'),
  ('MYW464', '1Lw3wzPC19md-JXgCIY2mZXdvkz1Q4GsB'), ('MYW459', '142av8uK1dAaqOnDEY6rQ5SBoiIOTxcW2'),
  ('MYW361', '1nDCBtVrSNcpR27fR0Xaq5M9TvjOM1CFL'), ('MYW309', '1TZrQZGXmQfzfZYjjAcRiEVBu0q45BNih'),
  ('MYW301', '1pzNXhuYnGe2x12rt9o7knNrloqVmc5fQ'), ('MMJ53H', '1w5QeEDhLLy6ozyHdkMVQC6Qfyn86yM4N'),
  ('KZM561', '1b_cSCNatyJbu5jdCoBru_qu6dQ1gtnx0'), ('QKZ196', '18h_9vWItoxyZ7-i7EIzh1BvrvjKEHLKE'),
  ('QKZ213', '126w-2fOuiJ8HWISzKbm5PjXSzTFwGpk3'), ('QKZ215', '1DYGd8qdUiO_Q-2DP71RnTiQwdlXZOQ7g'),
  ('MYW303', '1iscygN-5ZGPxqYCYXw-tNWjS0UG6gmla'), ('MYW711', '1oosHMmXiXkVNqwuxXXVjDkU7nX6egBks'),
  ('MYW365', '1y4iFrRip01k3EhgFDZNGzYr5vXYoilUW'), ('MYW127', '1nHntIgtu4Rd20Zfj8qrSmkdA5hUhHVpR'),
  ('MYW148', '1Ba80qcCMrxjWYdJbKdXceUrf90GuRSes')
) as v(plate, folder)
where not exists (select 1 from public.vehicles);

insert into public.places (category, name, name_en, url, position)
select * from (values
  ('parking',    'Parqueadero zona centro (debe pagar)', 'Center area parking (must pay)', 'https://maps.app.goo.gl/nS5K3tDeSo35RZMQ7', 1),
  ('gas',        'Gasolineras', 'Gas stations', 'https://maps.app.goo.gl/ANyJPrefvhNter51A', 2),
  ('restaurant', 'Restaurantes sur de la isla', 'South of the island restaurants', 'https://maps.app.goo.gl/jEMKWQPsFB7oyF3MA', 3),
  ('restaurant', 'Restaurantes', 'Restaurants', 'https://maps.app.goo.gl/Awn2NFXBje9Ap78EA', 4),
  ('beach',      'Clubs de playa', 'Beach clubs', 'https://maps.app.goo.gl/f9KdNMZBSdCCCGmf9', 5),
  ('food',       'Street food', 'Street food', 'https://maps.app.goo.gl/7r24JDPJsGdUmdWL7', 6),
  ('food',       'Desayunos', 'Breakfast', 'https://maps.app.goo.gl/XZYm67MdRzBSwMLAA', 7),
  ('food',       'Comida local', 'Local food', 'https://maps.app.goo.gl/JopmpwCndZkJpuMm6', 8),
  ('bar',        'Bares', 'Bars', 'https://maps.app.goo.gl/gF8hsymmCLEQwzxw5', 9)
) as p(category, name, name_en, url, position)
where not exists (select 1 from public.places);

insert into public.routes (name, name_en, description, description_en, maps_url, position)
select 'Buggy Vibes Tour', 'Buggy Vibes Tour',
  'Recorrido sugerido. Solo aparece en orden en la app Maps.',
  'Suggested route. It only appears in order in the Maps app.',
  'https://maps.app.goo.gl/rq6rwzJJiEZAvtXd9', 1
where not exists (select 1 from public.routes);

insert into public.settings (key, value) values
  ('pickup_point', '{"name":"Parqueadero de recogida","name_en":"Pick-up parking lot","url":"","lat":null,"lng":null,"note":"","note_en":""}'),
  ('mechanic', jsonb_build_object(
     'phone', '+573153039469',
     'es', 'Servicio de desvare a domicilio en toda la isla. Incluye cambio o reparación de llanta pinchada por $80.000 + costo de reparación. Si la llanta está inservible, se cotiza el reemplazo.',
     'en', 'Flat tire roadside assistance anywhere on the island. Includes tire change or repair for $80,000 + repair cost. If the tire is beyond repair, we will provide a replacement quote.')),
  ('return_info', jsonb_build_object(
     'es', 'Para coordinar la devolución, comunícate directamente con el empleado que te hizo la entrega. La recogida inicia a las 4:00 p. m. Si deseas entregar antes, debes parquear el vehículo y esperar hasta después de las 4:00 p. m. para que lo recojamos. El depósito se aplicará si el vehículo no se entrega a la hora pactada (generalmente 6:00 p. m. o el horario acordado con nuestro personal). Debes calcular dentro de tu recorrido el abastecimiento de combustible: si no lo haces, el faltante se descontará del depósito. No realizamos acompañamientos a la estación de servicio.',
     'en', 'To coordinate the return, contact the employee who delivered the vehicle to you. Pick-up starts at 4:00 p.m. If you want to return it earlier, you must park the vehicle and wait until after 4:00 p.m. for us to pick it up. The deposit will be applied if the vehicle is not returned at the agreed time (usually 6:00 p.m. or the time arranged with our staff). Please plan fuel refilling within your route: any missing fuel will be deducted from the deposit. We do not accompany customers to the gas station.')),
  ('parking_rules', jsonb_build_object(
     'es', 'No parquear en la zona centro. Si necesitas parquear allí, usa el parqueadero (debe pagar).',
     'en', 'Do not park in the center area. If you need to park there, use the paid parking.'))
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 10. Link permanente de documentos por vehículo (para TAG NFC)
--     y última ubicación GPS conocida de cada vehículo
-- ---------------------------------------------------------------------
alter table public.vehicles add column if not exists doc_token       text;
alter table public.vehicles add column if not exists nfc_assigned_at timestamptz;
alter table public.vehicles add column if not exists last_lat        double precision;
alter table public.vehicles add column if not exists last_lng        double precision;
alter table public.vehicles add column if not exists last_gps_at     timestamptz;
alter table public.vehicles add column if not exists last_gps_rental uuid;  -- sin FK: una 2.ª relación rentals↔vehicles rompe los embeds de la API
alter table public.vehicles drop constraint if exists vehicles_last_gps_rental_fkey;

update public.vehicles set doc_token = encode(extensions.gen_random_bytes(9), 'hex') where doc_token is null;
alter table public.vehicles alter column doc_token set default encode(extensions.gen_random_bytes(9), 'hex');
alter table public.vehicles alter column doc_token set not null;
create unique index if not exists vehicles_doc_token_idx on public.vehicles (doc_token);

-- Rellena la última ubicación con los puntos GPS que ya existían
update public.vehicles v set last_lat = g.lat, last_lng = g.lng, last_gps_at = g.recorded_at, last_gps_rental = g.rental_id
from (
  select distinct on (r.vehicle_id) r.vehicle_id, p.lat, p.lng, p.recorded_at, p.rental_id
  from public.gps_points p join public.rentals r on r.id = p.rental_id
  order by r.vehicle_id, p.recorded_at desc
) g
where v.id = g.vehicle_id and v.last_gps_at is null;

-- Página pública de documentos: cualquiera con el link (TAG NFC del vehículo) la ve, sin iniciar sesión.
-- El token es aleatorio (no se puede adivinar a partir de la placa).
create or replace function public.public_vehicle_docs(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v public.vehicles%rowtype;
begin
  if p_token is null or char_length(p_token) < 12 then return null; end if;
  select * into v from public.vehicles where doc_token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'plate', v.plate, 'name', v.name, 'kind', v.kind, 'folder', v.drive_folder_url,
    'docs', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'url', d.url) order by d.created_at)
      from public.vehicle_docs d where d.vehicle_id = v.id
    ), '[]'::jsonb)
  );
end; $$;
grant execute on function public.public_vehicle_docs(text) to anon, authenticated;
