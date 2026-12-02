-- =====================================================================
-- Usuarios DEMO (clave 1234 para todos). Se puede ejecutar varias veces:
-- restablece las claves y vuelve a crear el alquiler demo del cliente.
--   · Admin    → #/admin    usuario: admin     clave: 1234
--   · Operario → #/admin    usuario: operario  clave: 1234
--   · Cliente  → #/cliente  documento: cliente PIN: 1234
-- =====================================================================

-- 1. Admin y operario
insert into public.admin_users (username, password_hash, full_name, role)
values
  ('admin',    extensions.crypt('1234', extensions.gen_salt('bf')), 'Admin Demo',    'admin'),
  ('operario', extensions.crypt('1234', extensions.gen_salt('bf')), 'Operario Demo', 'operator')
on conflict (username) do update
  set password_hash = excluded.password_hash, full_name = excluded.full_name, role = excluded.role,
      failed_attempts = 0, locked_until = null;

-- 2. Vehículo demo (para no ocupar un buggy real)
insert into public.vehicles (plate, name, kind, notes)
values ('DEMO1', 'Buggy Demo', 'buggy', 'Vehículo de prueba')
on conflict (plate) do nothing;

-- 3. Cliente: un alquiler activo con documento "cliente" y PIN 1234
--    (el cliente entra con documento + PIN mientras su alquiler esté activo)
delete from public.rentals where document_norm = 'CLIENTE';

with v as (
  select id from public.vehicles where plate = 'DEMO1'
), op as (
  select id, full_name from public.admin_users where username = 'operario'
), r as (
  insert into public.rentals (vehicle_id, operator_id, operator_name, client_name, client_document,
                              document_norm, client_phone, due_at, notes)
  select v.id, op.id, op.full_name, 'Cliente Demo', 'cliente', 'CLIENTE', '3000000000',
         now() + interval '2 hours', 'Alquiler de prueba'
  from v, op
  returning id
)
insert into public.rental_secrets (rental_id, pin_hash)
select r.id, extensions.crypt('1234', extensions.gen_salt('bf')) from r;

update public.vehicles set status = 'rented' where plate = 'DEMO1';
