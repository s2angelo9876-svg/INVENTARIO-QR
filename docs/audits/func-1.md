# Informe de Auditoría Funcional y de Seguridad #1 — Backend Hito 1

- **Commit auditado:** `c325309ae823eeb9f1c04b296d8852c87119c56b` (`server/`)
- **Fecha:** 2026-12-01
- **Resultado:** **APROBADO (hito 1)** — Sin hallazgos de severidad alta ni media.

## Verificación Ejecutada
- `npm --prefix server run build` → `tsc` compiló sin errores (`exit 0`).
- `npm --prefix server test` → `1 passed (1)`, `8 passed (8)` en `server/tests/hito1.auth.test.ts`.
- Revisión completa de `server/package.json`, `server/src/**` y `server/tests/**` contra `docs/CONTRACT.md` y las skills `code-review-and-quality`, `security-and-hardening`, `api-and-interface-design`, `performance-optimization` y `test-driven-development`.

## Controles Verificados (OK)
- **Setup exclusivo en loopback:** `server/src/routes/setup.ts:19-26` y `server/src/utils/network.ts:3-12` validan `req.socket?.remoteAddress` contra `127.0.0.1`, `::1`, `::ffff:127.0.0.1` (ignorando `X-Forwarded-For`) y ejecutan la escritura inicial en `BEGIN IMMEDIATE` (`server/src/db/database.ts:63-78`).
- **Anti-fuerza bruta en login admin:** `server/src/routes/adminAuth.ts:18-23` y `server/src/auth/middleware.ts:34-59` aplican límite de 5 intentos fallidos en 15 minutos por IP devolviendo `429` `{ error: "DEMASIADOS_INTENTOS", retryAfterSeconds }`.
- **Aislamiento de sesiones y cookies:** tokens aleatorios de 256 bits almacenados como hash SHA-256 en SQLite (`server/src/auth/crypto.ts:32-38`), verificación de `type` en `hasValidSession` (`server/src/db/database.ts:92-113`), cookies `httpOnly: true`, `sameSite: 'strict'`, `secure: false`, `maxAge: 8h`.
- **Hashing de secretos:** `crypto.scrypt` con salt aleatorio de 16 bytes y `crypto.timingSafeEqual` (`server/src/auth/crypto.ts:8-30`), límite de 128 caracteres.
- **SQLite seguro y rendimiento:** únicamente sentencias preparadas con parámetros `?`, `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON` e índice `idx_sessions_expires_at` (`server/src/db/database.ts:20-38`).

## Hallazgos (No Bloqueantes)

1. **[Baja] Payload JSON superior a 1 MB devuelve 500 en lugar de 413**
   - **Archivo:** `server/src/app.ts:44-59`
   - **Skills:** `code-review-and-quality`, `api-and-interface-design`
   - **Detalle:** `express.json({ limit: '1mb' })` lanza un error con `status: 413` (`type: 'entity.too.large'`) que no es `SyntaxError`, por lo que cae al bloque `500 ERROR_INTERNO`.
   - **Corrección sugerida:** Capturar `status === 413` en el middleware de errores y responder `413` con `{ error: 'PAYLOAD_MUY_GRANDE', message: 'El cuerpo de la solicitud excede el límite permitido' }`.

2. **[Baja] Falta prueba explícita de aislamiento de sesión (`public` vs `admin`)**
   - **Archivo:** `server/tests/hito1.auth.test.ts:106-157`
   - **Skills:** `test-driven-development`, `security-and-hardening`
   - **Detalle:** `AppDatabase.hasValidSession` ya filtra por `type IN (...)` en `server/src/db/database.ts:100-105`, pero aún no hay una prueba que envíe un token `public` dentro de la cookie `admin_session` para garantizar regresión `401`.
   - **Corrección sugerida:** Añadir caso de prueba con `db.createSession('public', 60_000)` enviado como `admin_session` verificando respuesta `401`.

3. **[Baja] Contraseña compuesta solo por espacios aceptada en setup**
   - **Archivo:** `server/src/routes/setup.ts:33-39`
   - **Skills:** `security-and-hardening`
   - **Detalle:** Cumple literalmente el mínimo de 8 caracteres del contrato, pero permitiría una contraseña de 8 espacios (`"        "`).
   - **Corrección sugerida:** Opcionalmente validar `adminPassword.trim().length > 0` (manteniendo longitud sin recortar si se desea) o documentar si se admite cualquier carácter.
