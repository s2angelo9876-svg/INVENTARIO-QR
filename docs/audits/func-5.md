# Informe de Auditoría Funcional y de Seguridad #5 — Backend Hitos 5–6 e Integración Final

- **Commits auditados:** `5326acb` (Hito 5) y `8d0c7c4` (Hito 6) en `server/`, integrados con `client/` (`9ce881d`) y `e2e/` (`0265212`).
- **Fecha:** 2026-12-01
- **Resultado:** **APROBADO (hito 5, hito 6 y revisión final funcional/seguridad)** — Sin hallazgos de severidad alta ni media.

## Verificación Ejecutada
- `git status --short` limpio en `server/` y `HEAD` en `8d0c7c40db610b2ecee6c0d18da512eb0ef67e36`.
- `npm --prefix server run build` → `tsc` compiló sin errores (`exit 0`).
- `npm --prefix server test` → `6 passed (6)`, `25 passed (25)`:
  - `tests/hito1.auth.test.ts` (8 tests)
  - `tests/hito2.import.test.ts` (4 tests)
  - `tests/hito3.items-images.test.ts` (3 tests)
  - `tests/hito4.public-images.test.ts` (4 tests)
  - `tests/hito5.network-qr-export-settings.test.ts` (4 tests)
  - `tests/hito6.spa.test.ts` (2 tests)
- Verificados artefactos compilados: `server/dist/index.js` y `client/dist/index.html` presentes.
- Revisión de integración de contratos HTTP entre `client/src/lib/api.ts`, `client/src/types/api.ts`, `client/src/pages/*`, `server/src/routes/*` y `e2e/tests/inventario.spec.ts`.
- Confirmado cierre del hallazgo bajo de `docs/audits/func-4.md` (`Cache-Control: private` y rechazo `401` de token `public` en cookie `admin_session` en `server/tests/hito4.public-images.test.ts:244-257`).

## Controles Verificados — Hitos 5 y 6 (OK)
- **Red LAN (`GET /api/admin/network`):** `server/src/utils/network.ts:23-54` y `server/src/routes/adminTools.ts:74-82` filtran IPv4 no internas y ordenan prefiriendo `Wi-Fi`/`WLAN` y relegando adaptadores virtuales (`vEthernet`, `VMware`, `VirtualBox`, `WSL`, etc.).
- **Generación de QR (`GET /api/admin/qr`):** `server/src/routes/adminTools.ts:84-142` valida longitud (`<= 2048`), parseo con `new URL()`, protocolo estricto `http:`/`https:`, formato `png`/`svg`, e incluye `Content-Security-Policy: default-src 'none'` en respuestas SVG.
- **Exportación Excel (`GET /api/admin/export`):** `server/src/services/excelExporter.ts:1-61` y `server/src/db/database.ts:251-300` consultan en una sola sentencia SQL (`LEFT JOIN` + `GROUP BY`), conservan columnas originales + `N° FOTOS` + `ESTADO FOTOS` (`Pendiente`/`Parcial`/`Completo`), preservan ceros a la izquierda (`numFmt = '@'`), saltos de línea (`wrapText: true`) y omiten cualquier dato de `DNI`.
- **Ajustes (`PUT /api/admin/settings/pin` y `/password`):** `server/src/routes/adminTools.ts:15-72` valida PIN `^\d{1,4}$`, verifica `currentPassword` con `scrypt` + `timingSafeEqual`, exige `newPassword` `8..128` caracteres no solo espacios y almacena hashes `scrypt` con salt aleatorio.
- **Servicio estático y fallback SPA:** `server/src/app.ts:54-74` sirve `client/dist` (`maxAge: '1h'` para assets y `Cache-Control: no-cache` en `index.html`), aplica fallback SPA únicamente a `GET` fuera de `/api/*`, y mantiene JSON `404 NO_ENCONTRADO` para `/api/*` inexistentes.
- **Integración Frontend ↔ Backend (`client/src/lib/api.ts` ↔ `server/src/routes/*`):**
  - `PublicLookupPage.tsx:84` omite `pin` cuando `hasSession && !pin`, alineado con `server/src/routes/public.ts:49-83`.
  - `ItemDetailPanel.tsx` envía campo multipart `images`, maneja `409 LIMITE_IMAGENES`, `DELETE` y `PUT .../images/order` exactamente según contrato.
  - `AdminImportPage.tsx`, `AdminQrPage.tsx`, `AdminSettingsPage.tsx` y `SetupPage.tsx` coinciden 1:1 en rutas, códigos de estado y tipos con el backend.

## Hallazgos (No Bloqueantes)

1. **[Baja] Sesiones previas no se revocan al cambiar PIN o contraseña**
   - **Archivo:** `server/src/routes/adminTools.ts:15-72`
   - **Skills:** `security-and-hardening`
   - **Detalle:** Al actualizar el PIN o la contraseña de administrador, las sesiones `public` (30 min) o `admin` (8 h) emitidas anteriormente permanecen vigentes hasta su expiración natural.
   - **Corrección sugerida:** Opcionalmente eliminar sesiones `public` al cambiar el PIN y otras sesiones `admin` distintas de la actual al cambiar la contraseña.

2. **[Baja] Cabecera `Content-Security-Policy` global ausente en SPA**
   - **Archivo:** `server/src/app.ts:28-33`
   - **Skills:** `security-and-hardening`
   - **Detalle:** Las cabeceras `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy` están presentes globalmente y `CSP` está en QR SVG (`adminTools.ts:126`), pero no hay política `Content-Security-Policy` global en las respuestas HTML del SPA.
   - **Corrección sugerida:** Añadir una CSP restrictiva (`default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'`) dado que no existen CDNs externos.
