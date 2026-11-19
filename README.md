# San Andrés Vibes · Alquiler de buggies + encuestas (PWA)

> **Nuevo:** la app ahora gestiona alquileres de buggies/mulas con tres perfiles (admin, operario, cliente).
> Ver la sección [Alquileres](#alquileres-admin-operario-y-cliente) al final. Ejecuta también `supabase/rental.sql`.


App web instalable (PWA) en React + Vite + Supabase para medir la satisfacción de los clientes de
**San Andrés Vibes Experiences**, el servicio de alquiler de buggies, mulas y botes pontón en San Andrés Islas.

- **App pública:** https://cashlessmot2026.github.io/vibes/
- **Panel admin:** https://cashlessmot2026.github.io/vibes/#/admin (la ruta se cambia con la variable `ADMIN_PATH` del repositorio)

## Funciones

**Cliente**
- Botón *Escanear QR / NFC*: abre la cámara trasera para el QR y, en Android (Chrome), lee también TAG NFC.
  En iPhone los TAG NFC los lee el propio sistema: al acercar el teléfono se abre la encuesta.
- Disponible en 6 idiomas (español, inglés, francés, italiano, alemán y portugués). Detecta el idioma del teléfono
  y se puede cambiar con los botones de la portada o con el globo en cada pregunta.
- Se adapta a cualquier pantalla: iPhone (incluido SE y modelos con notch), Android, tablets y escritorio.
- Encuesta paso a paso con barra de progreso, estrellas, opción única o múltiple, Sí/No y texto.
- Banner automático con fotos de los vehículos en todas las preguntas.
- Al terminar ve los botones para dejar reseña en **Google** (Place ID `ChIJSTFP4YUpRAkRQNgr1cRHY7Y`) y en **Tripadvisor**.
- Se puede instalar en iOS y Android. Funciona sin internet: las encuestas quedan en cola y se envían al volver la conexión.

**Admin** (usuario y contraseña propios, guardados cifrados con bcrypt)
- Resumen: total de encuestas, calificación promedio, % de satisfacción, % de recomendación, evolución en el tiempo,
  niveles de satisfacción, calificación por aspecto y resultados de las preguntas de opción.
- **Ranking de QR**: los trabajadores ordenados por calificación.
- Comentarios con filtros y exportación a CSV (Excel).
- Editor de preguntas: crear, editar, ordenar, ocultar y eliminar, con traducción a los 5 idiomas
  (si un idioma queda vacío, la pregunta se muestra en español).
- Equipo y QR: alta de trabajadores con un **TAG único**, más el **QR genérico**. Descarga de cada QR como tarjeta PNG con el logo.
- **Grabar TAG NFC**: botón *NFC* en cada tarjeta (Chrome en Android con NFC). Graba el mismo link del QR, así que el TAG
  funciona en iPhone y Android. Alternativa: la app gratuita *NFC Tools* → Escribir → URL → pega el link.
- Se actualiza solo cada minuto.

## Configurar Supabase (una sola vez)

1. Supabase → **SQL Editor** → pega todo [`supabase/schema.sql`](supabase/schema.sql) → **Run**.
   El script crea las tablas, la seguridad (RLS), las funciones y 7 preguntas iniciales.
2. Ejecuta también el archivo local `supabase/admin-user.sql`, que crea el usuario del panel.
   Ese archivo no se sube a GitHub para no publicar la contraseña.
   Después de 5 intentos fallidos el acceso se bloquea 15 minutos.
3. Para cambiar la contraseña, ejecuta en el SQL Editor:
   ```sql
   update public.admin_users
   set password_hash = extensions.crypt('NUEVA-CLAVE', extensions.gen_salt('bf'))
   where username = 'admin';
   ```

## Cómo funcionan los QR

| QR | URL | A quién se asignan las respuestas |
|---|---|---|
| Genérico | `https://cashlessmot2026.github.io/vibes/#/` | A nadie (aparece como "QR general") |
| Trabajador | `https://cashlessmot2026.github.io/vibes/#/t/CARLOS-7K2` | Al trabajador con ese TAG |

Los TAG se crean en el panel → **Equipo y QR**. Si desactivas a un trabajador, sus QR siguen funcionando
pero las encuestas nuevas ya no se le asignan.

## Desarrollo local

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Despliegue

Cada `push` a `main` publica la app en GitHub Pages (`.github/workflows/deploy.yml`).
Para cambiar la ruta secreta del panel, crea en GitHub la variable `ADMIN_PATH`
(*Settings → Secrets and variables → Actions → Variables*) y vuelve a ejecutar el workflow.

> La llave `sb_publishable_…` es pública por diseño. La seguridad de los datos la dan las políticas RLS del esquema:
> los clientes solo pueden **enviar** encuestas, y solo los administradores pueden leerlas.

## Estructura

```
src/
  pages/        Welcome (portada), Survey (preguntas), Thanks (reseñas)
  components/   VehicleSlider, Stars, Scanner (QR con cámara), InstallButton
  admin/        AdminApp (login + menú), Dashboard, Questions, Workers, useData
  lib/          supabase.js, survey.js (caché offline y cola de envíos)
public/
  vehicles/     fotos de los vehículos (WebP)
  icons/        íconos de la PWA
supabase/schema.sql
```


## Alquileres (admin, operario y cliente)

Ejecuta **`supabase/rental.sql`** en el SQL Editor (después de `schema.sql`). Es idempotente.

| Perfil | Entra por | Con | Puede |
|---|---|---|---|
| **Admin** | `#/admin` | usuario + contraseña | Todo: operarios, vehículos y documentos, lugares y rutas, ajustes, tiempos y GPS, detalle de clientes, encuesta |
| **Operario** | `#/admin` | usuario + contraseña | Crear cliente y alquiler (el contador arranca solo), terminar alquiler con foto del comprobante de combustible, crear vehículos, ver el mapa |
| **Cliente** | `#/cliente` | documento + PIN de 4 dígitos | Ver su vehículo, contador, documentos, parqueadero, lugares, ruta, mecánico de emergencia; GPS opcional |

- Los usuarios de todos los perfiles están en la base de datos (bcrypt + token por encabezado); **no se usa Supabase Auth**.
- Al crear el alquiler el operario ve el PIN **una sola vez** (puede enviarlo por WhatsApp). Puede generar uno nuevo desde el detalle.
- Al **terminar el alquiler** se guardan tiempo de uso, comprobante y puntos GPS; el vehículo queda disponible y al
  cliente le aparece la **encuesta**. Cuando la responde, su acceso se cierra.
- El GPS del cliente es opcional y solo funciona con la app abierta (limitación de las PWA, más estricta en iPhone).
- Documentos de vehículos: solo el admin los edita (subir foto/PDF o pegar enlace de Drive). Los archivos van al bucket
  público `sav-files` de Supabase Storage; si la subida falla por permisos, usa enlaces de Drive.
- El script crea 21 vehículos con las placas de las carpetas de Drive y los enlaces a cada carpeta: ajusta nombre y tipo en el panel.
- En **Ajustes** el admin define el parqueadero de recogida (marcándolo en el mapa), el mecánico y los textos de devolución.
- Mapas con Leaflet + OpenStreetMap (sin API key).
