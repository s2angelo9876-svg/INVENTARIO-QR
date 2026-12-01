# Contrato Técnico (`docs/CONTRACT.md`)

## Stack y Herramientas
- **server/**: Node 24 + Express + TypeScript (`tsc` → `server/dist`), `node:sqlite` (`DatabaseSync`), `exceljs`, `multer` (en memoria, máx. 10 MB por archivo, `jpeg`/`png`/`webp`), `sharp` (`.rotate()` por EXIF, máx. 1600 px WebP q80 + miniatura 400 px `_thumb.webp`), `qrcode`, `express-rate-limit`, `cookie-parser`, hash de contraseñas/PIN con `crypto.scrypt` + salt + `crypto.timingSafeEqual`. Pruebas con `vitest` + `supertest`.
- **client/**: React + Vite + TypeScript + Tailwind CSS, React Router, fuentes autoalojadas `@fontsource/*`.
- **e2e/**: `@playwright/test` con `channel: 'msedge'` (sin descargar navegadores).

## Ejecución y Entorno
- Variables de entorno:
  - `PORT` (por defecto `3000`)
  - `HOST` (por defecto `0.0.0.0`)
  - `STORAGE_DIR` (por defecto `server/storage`; contiene `inventario.db` e `images/<itemId>/<uuid>.webp` + `<uuid>_thumb.webp`).
- En producción el servidor sirve `client/dist` como estático, con fallback SPA para todas las rutas que no empiezan por `/api`.
- En desarrollo, Vite en `:5173` hace proxy de `/api` → `http://localhost:3000`.
- Cookies: `httpOnly: true`, `sameSite: 'strict'`, `secure: false` (necesario para HTTP en red local Wi-Fi).

## Primer Uso (Setup)
- `GET /api/setup/status` → `{ needsSetup: boolean }`
- `POST /api/setup` `{ adminPassword (≥8 caracteres), pin (^\d{1,4}$) }` → `204`
  - Permitido **SOLO** si `needsSetup === true` **Y** la petición viene de *loopback* (`127.0.0.1` / `::1` / `::ffff:127.0.0.1`); en caso contrario responder `403`.

## Endpoints Públicos
- `GET /api/public/meta` → `{ title: "INVENTARIO PATRIMONIAL 2025", entity: "UNIDAD DE GESTIÓN EDUCATIVA LOCAL DE PISCO", institution: "BANDERA DEL PERÚ" }` (extraído de la última importación; `null` antes de importar).
- `POST /api/public/lookup` `{ item: string, pin?: string }`
  - `200`: `{ item: ItemDetail }` + cookie `pub_session` (30 min) que permite omitir `pin` en búsquedas posteriores.
  - `400`: `{ error: "VALIDACION" }`
  - `401`: `{ error: "PIN_INCORRECTO" }`
  - `404`: `{ error: "ITEM_NO_ENCONTRADO" }` (solo se devuelve cuando el PIN o `pub_session` ya son válidos).
  - `429`: `{ error: "DEMASIADOS_INTENTOS", retryAfterSeconds }` tras 5 intentos de PIN fallidos por IP en 10 min (bloqueo de 10 min).
  - Limitador general de 60 peticiones/min por IP.
  - **Regla de seguridad:** ningún dato del ítem se envía antes de validar el PIN o sesión.
- `POST /api/public/logout` → borra `pub_session` (`204`).
- `GET /api/images/:imageId?size=thumb|full` → devuelve imagen `image/webp`; requiere `pub_session` o `admin_session`, si no `401`.

## Endpoints de Administración
Cookie `admin_session` (duración 8 h). Todo `/api/admin/*` salvo `/api/admin/login` responde `401` si no tiene sesión válida.
- `POST /api/admin/login` `{ password }` → `204` (5 intentos fallidos en 15 min por IP → `429`)
- `POST /api/admin/logout` → `204`
- `GET /api/admin/me` → `{ ok: true }`
- `POST /api/admin/import/preview` (`multipart/form-data`, campo `file` `.xlsx`, parámetro opcional `sheet` / `keyColumn`) → `{ importId, sheets: [{ name, hidden }], sheet, headerRow, columns: [{ key, label }], itemCount, general: [{ label, value }], sample: ItemSummary[5], warnings: string[] }`. Las vistas previas se guardan en memoria 10 min.
- `POST /api/admin/import/commit` `{ importId }` → `{ created, updated, unchanged, totalItems, warnings }`.
- `GET /api/admin/items?q=&photos=all|none|partial|complete&page=1&pageSize=50` → `{ items: ItemSummary[], total, counts: { none, partial, complete } }`. `q` coincide sin distinguir mayúsculas ni tildes con `orden`, `codigoPatrimonial`, `denominacion`, `marca`, `modelo`, `serie`, `color` y cualquier valor de campo.
- `GET /api/admin/items/:id` → `ItemDetail`
- `PATCH /api/admin/items/:id` `{ fields: Record<string, string> }` → `ItemDetail`
- `POST /api/admin/items/:id/images` (`multipart/form-data`, campo `images`, 1..4 archivos) → `201` `{ images }`
  - `409` `{ error: "LIMITE_IMAGENES", max: 4, current }` si el total superaría 4 (rechazar todo el lote completo).
  - `415` si algún archivo no es imagen válida (`jpeg`/`png`/`webp`).
- `DELETE /api/admin/items/:id/images/:imageId` → `204`
- `PUT /api/admin/items/:id/images/order` `{ imageIds: string[] }` → `{ images }`
- `PUT /api/admin/settings/pin` `{ pin }` (`^\d{1,4}$`) → `204`
- `PUT /api/admin/settings/password` `{ currentPassword, newPassword (≥8) }` → `204`
- `GET /api/admin/network` → `{ addresses: [{ iface, address }], port, suggestedUrl: "http://<ipv4 LAN>:<port>/" }` (IPv4 no internas, prefiriendo interfaces Wi-Fi/WLAN).
- `GET /api/admin/qr?url=<http(s) url>&format=png|svg` → imagen PNG o SVG (URL validada con `http:` o `https:`).
- `GET /api/admin/export` → archivo `.xlsx` con las columnas originales + `N° FOTOS` + `ESTADO FOTOS` (`Pendiente` / `Parcial` / `Completo`).
- `GET /api/health` → `{ ok: true }`

## Tipos Compartidos
- `ItemSummary`:
  `{ id, orden, codigoPatrimonial: string | null, denominacion, marca, modelo, serie, situacion, estado, imageCount, thumbUrl: string | null }`
- `ItemDetail`:
  `{ id, orden, codigoPatrimonial: string | null, denominacion, fields: [{ label, value }], general: [{ label, value }], images: [{ id, url, thumbUrl, order }] }`
  - `fields` mantiene el orden exacto de las columnas del Excel con estas etiquetas limpias:
    `N° DE ORDEN`, `CÓDIGO PATRIMONIAL`, `DENOMINACIÓN`, `MARCA`, `MODELO`, `TIPO`, `COLOR`, `SERIE`, `ANCHO (cm)`, `LARGO (cm)`, `ALTO (cm)`, `OTROS`, `SITUACIÓN`, `ESTADO DE CONSERVACIÓN`, `OBSERVACIÓN`
  - `general` incluye: `I.E.`, `Usuario – Apellidos y nombres`, `Órgano o unidad orgánica`, `Ubicación física` (**nunca incluir DNI**).

## Reglas del Importador Excel y Búsqueda
- Buscar en las primeras 40 filas una celda que coincida (sin tildes ni mayúsculas) con `N[°º] DE ORDEN` → esa es la fila de cabecera `r`.
- Etiqueta de cada columna = texto en `r+1` (o en `r` si está vacío); si `r+2` tiene texto en esa columna, la etiqueta final es el texto de `r+2` (`ANCHO (cm)`, `LARGO (cm)`, `ALTO (cm)`). Se ignora la etiqueta de grupo `DESCRIPCIÓN` y `DIMENSIONES`.
- Datos = filas posteriores con columna `A` entera positiva y columna `C` no vacía.
- Normalizar `-`, ` - ` y espacios sueltos a `""`. Conservar saltos de línea (`\n`) dentro de las celdas (como `OBSERVACIÓN`). Leer los códigos patrimoniales como texto conservando ceros a la izquierda.
- Metadatos generales = de las filas anteriores a la cabecera, celdas que terminan en `:` (más el caso especial `I.E.`) → tomar la siguiente celda no vacía a la derecha (excluyendo `DNI`).
- Procesar solo hojas visibles; por defecto la primera visible (`Hoja1`).
- *Fallback:* si no se encuentra `"N° DE ORDEN"`, tomar la primera fila con `>= 3` celdas de texto como cabecera y permitir elegir la columna clave (`keyColumn` en preview).
- **Búsqueda pública:** si la entrada `item` coincide exactamente con un código patrimonial de 12 dígitos, buscar por código; si no, buscar por `N° DE ORDEN`.
- **Emparejamiento al reimportar:** por `codigoPatrimonial` cuando exista; si no existe, por `(orden + denominacion)` para conservar siempre las imágenes asociadas.
- **Criterios de aceptación sobre `data/MI_INVENTARIO_2025-DICIEMBRE.xlsx`:**
  - Exactamente **440 ítems** (`1`..`440`).
  - Ítem 1 = `803700121561`, `MONITOR`, `LG`, `E19518Z`, serie `301NDMT64187`, `USO`, `BUENO`.
  - Ítem 188 = `LAPTOP XO 1.5`, código `050000021750` (ceros iniciales conservados).
  - Ítem 440 = `LAPTOP`, `HP`, sin código patrimonial, tipo `PORTATIL`, serie `AF-MSS915`, observación multilínea `Procesador Corei5-8250\nMemoria 4Gb de RAM\nDisco Duro 256Gb`.
  - Exactamente **17 ítems sin código patrimonial**.
  - `general` contiene `I.E.` = `BANDERA DEL PERÚ` y `Ubicación física` = `AULA INNOVACIÓN PEDAGÓGICA` (sin DNI).
  - Reimportar dos veces seguidas arroja `created: 0` y conserva intactas las imágenes.

## Rutas del Cliente (`client/`)
- `/` — búsqueda pública + ficha compacta del ítem
- `/admin/setup` — configuración inicial (contraseña admin + PIN global)
- `/admin/login` — acceso privado de administrador
- `/admin` y `/admin/items/:id` — lista filtrable de ítems + panel de detalle y gestor de imágenes (máx. 4)
- `/admin/importar` — carga, vista previa y confirmación de importación del Excel
- `/admin/qr` — generador de QR único con detección de IP Wi-Fi y descarga PNG/SVG
- `/admin/ajustes` — cambio de PIN global (1–4 dígitos), cambio de contraseña admin y exportación a Excel

## `data-testid` Obligatorios (para E2E)
- Público: `lookup-item`, `lookup-pin`, `lookup-submit`, `lookup-error`, `item-detail`, `item-field` (con atributo `data-label`), `item-image`, `new-search`
- Setup: `setup-password`, `setup-pin`, `setup-submit`
- Login: `admin-password`, `admin-login-submit`
- Admin: `import-file`, `import-preview`, `import-commit`, `import-result`, `items-search`, `items-filter-photos`, `item-row` (con `data-orden`), `image-upload-input`, `image-count` (texto `n/4`), `image-thumb`, `image-delete`, `image-limit-msg`, `settings-pin`, `settings-pin-save`, `qr-image`, `qr-download-png`, `qr-download-svg`, `export-excel`

## Requisitos UX/UI
- Diseño *mobile-first* en la vista pública (`/`).
- Input del PIN con `inputMode="numeric"`, `maxLength={4}`, `autoComplete="off"`, botón mostrar/ocultar, `font-size >= 16px` (evitar auto-zoom en iOS).
- Estados vacíos, de carga y de error claros en todas las vistas.
- Subida de fotos en admin con soporte cámara (`capture="environment"`) y galería, vista previa, reordenamiento, eliminación y bloqueo claro al llegar a `4/4`.
- Filtro en vivo en admin con *debounce* de 200 ms e indicadores visuales (`Pendiente 0/4`, `Parcial`, `Completo 4/4`).
- Accesibilidad **WCAG 2.1 AA** (contraste, foco visible, etiquetas asociadas, navegación por teclado).
