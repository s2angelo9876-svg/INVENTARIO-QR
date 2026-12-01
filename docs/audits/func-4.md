# Informe de Auditoría Funcional y de Seguridad #4 — Backend Hito 4

- **Commit auditado:** `e32404f190d09cee072bd076bb25c5837f27a78e` (`server/`)
- **Fecha:** 2026-12-01
- **Resultado:** **APROBADO (hito 4)** — Sin hallazgos de severidad alta ni media.

## Verificación Ejecutada
- `npm --prefix server run build` → `tsc` compiló sin errores (`exit 0`).
- `npm --prefix server test` → `4 passed (4)`, `19 passed (19)` (`hito1` 8 + `hito2` 4 + `hito3` 3 + `hito4` 4).
- Revisión de `server/src/routes/public.ts`, `server/src/routes/images.ts`, `server/src/auth/middleware.ts`, `server/src/db/database.ts` (`findPublicItem`, `getImageOwner`), `server/src/app.ts` y `server/tests/hito4.public-images.test.ts`.
- Confirmado cierre de los 2 hallazgos bajos de `docs/audits/func-3.md` (`try/catch` de limpieza en `adminItems.ts` y pruebas `400`/`404` en `hito3.items-images.test.ts`).

## Controles Verificados (OK)
- **Privacidad previa al PIN:** `POST /api/public/lookup` (`server/src/routes/public.ts:57-94`) valida el PIN o `pub_session` antes de consultar `db.findPublicItem(item)`; cualquier petición sin PIN/sesión válida responde `401 PIN_INCORRECTO` sin revelar si el ítem existe (`404` solo tras autenticar).
- **Anti-fuerza bruta y rate limiting:**
  - `pinFailureLimiter` (`server/src/routes/public.ts:25-31`, `server/src/auth/middleware.ts:34-60`): 5 fallos `401` en 10 min por IP → `429 { error: "DEMASIADOS_INTENTOS", retryAfterSeconds }`, usando `requestWasSuccessful: (_req, res) => res.statusCode !== 401` para no penalizar `404` ni `400` legítimos.
  - `generalLookupLimiter` (`server/src/routes/public.ts:18-23`): 60 req/min por IP → `429`.
- **Aislamiento de sesiones y cookies:**
  - `pub_session` (`httpOnly: true`, `sameSite: 'strict'`, `secure: false`, `maxAge: 30 min`) verificada con `type IN ('public')`; `POST /api/public/logout` revoca en DB y limpia cookie.
  - `GET /api/images/:imageId` (`server/src/routes/images.ts:12-22`) exige `pub_session` (`['public']`) o `admin_session` (`['admin']`), respondiendo `401` en otro caso.
- **Seguridad de imágenes y consultas:** `assertSafePathSegment` + `resolveSafeItemImagePath` (`server/src/routes/images.ts:30-50`), lectura asíncrona con `fs/promises`, `Content-Type: image/webp`, `Cache-Control: private, max-age=3600`, y búsqueda por código de 12 dígitos vs `N° DE ORDEN` con sentencias preparadas (`server/src/db/database.ts:499-517`).

## Hallazgos (No Bloqueantes)

1. **[Baja] Ampliar pruebas de aislamiento negativo y cabeceras en `/api/images/:imageId`**
   - **Archivo:** `server/tests/hito4.public-images.test.ts:225-273`
   - **Skills:** `test-driven-development`, `security-and-hardening`
   - **Detalle:** La implementación de `images.ts` verifica tipos de sesión, `Cache-Control: private` y `assertSafePathSegment`, pero las pruebas no verifican aún la cabecera `Cache-Control` ni el rechazo `401` al colocar un token `public` en la cookie `admin_session` contra `/api/images/:imageId`.
   - **Corrección sugerida:** Añadir aserciones para `cache-control` (`private`) y token cruzado (`401`) en `hito4.public-images.test.ts`.
