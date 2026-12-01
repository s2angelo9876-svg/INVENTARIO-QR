# Informe de Auditoría Funcional y de Seguridad #3 — Backend Hito 3

- **Commit auditado:** `aa057d46e728d0c3619dff64f5234e44055be93d` (`server/`)
- **Fecha:** 2026-12-01
- **Resultado:** **APROBADO (hito 3)** — Sin hallazgos de severidad alta ni media.

## Verificación Ejecutada
- `npm --prefix server run build` → `tsc` compiló sin errores (`exit 0`).
- `npm --prefix server test` → `3 passed (3)`, `15 passed (15)` (`hito1.auth.test.ts` 8 + `hito2.import.test.ts` 4 + `hito3.items-images.test.ts` 3).
- Revisión de `server/src/routes/adminItems.ts`, `server/src/services/imageStore.ts`, `server/src/db/database.ts`, `server/src/routes/adminAuth.ts` y `server/tests/hito3.items-images.test.ts`.
- Confirmado cierre de los 2 hallazgos bajos de `docs/audits/func-2.md` (`D.N.I.` y pruebas de hoja oculta + reimportación con actualización).

## Controles Verificados (OK)
- **Protección de endpoints admin:** `createAdminItemsRouter` está montado después de `router.use(requireAdmin)` (`server/src/routes/adminAuth.ts:60-76`).
- **Validación de imágenes y atomicidad:**
  - Decodificación real con `sharp(buffer, { failOn: 'error' })` validando formato (`jpeg`, `png`, `webp`) y dimensiones > 0 antes de escribir ningún archivo (`server/src/services/imageStore.ts:51-100`), respondiendo `415 FORMATO_INVALIDO` de forma atómica si algún archivo del lote es inválido.
  - Rotación EXIF (`.rotate()`), generación WebP q80 máx. 1600 px y `_thumb.webp` máx. 400 px (`server/src/services/imageStore.ts:76-88`), eliminando metadatos EXIF por defecto.
  - Límite de 4 imágenes por ítem verificado antes de procesar y reforzado atómicamente en `BEGIN IMMEDIATE` (`server/src/db/database.ts:644-684`), con limpieza en disco si una carrera concurrente supera el límite (`server/src/routes/adminItems.ts:142-156`), respondiendo `409 LIMITE_IMAGENES`.
- **Prevención de Path Traversal:** `assertSafePathSegment` (`^[a-zA-Z0-9_-]{1,64}$`) y verificación de prefijo `target.startsWith(root + path.sep)` en `server/src/services/imageStore.ts:23-49, 102-138`.
- **SQLite seguro y rendimiento:** `listItems` usa parámetros `?` y `escapeLikeToken` con `ESCAPE '\'` (`server/src/db/database.ts:66-68, 400-464`), calcula `counts` e `items` paginados (máx. 200) sin N+1 apoyado en `idx_item_images_item`.

## Hallazgos (No Bloqueantes)

1. **[Baja] Posibles archivos huérfanos si `db.addItemImages` lanza excepción inesperada**
   - **Archivo:** `server/src/routes/adminItems.ts:134-156`
   - **Skills:** `code-review-and-quality`
   - **Detalle:** Si `writeProcessedImages` escribe los `.webp` y `db.addItemImages` lanzara una excepción inesperada (distinta de retornar `{ ok: false }`), los archivos escritos no se limpiarían en el `catch` externo.
   - **Corrección sugerida:** Envolver `db.addItemImages(...)` en un `try/catch` que invoque `deleteImageFiles` para cada imagen antes de relanzar el error.

2. **[Baja] Ampliar pruebas de regresión en reordenamiento y path traversal**
   - **Archivo:** `server/tests/hito3.items-images.test.ts:150-267`
   - **Skills:** `test-driven-development`, `security-and-hardening`
   - **Detalle:** Aunque la lógica de `reorderItemImages` (`database.ts:718-760`) y `resolveSafeItemImagePath` (`imageStore.ts:33-49`) valida pertenencia y segmentos seguros, falta un caso de prueba explícito para `PUT /images/order` con IDs de otro ítem/duplicados (`400`) y `DELETE` con segmento tipo traversal.
   - **Corrección sugerida:** Añadir aserciones en `hito3.items-images.test.ts` para lista inválida/duplicada en `PUT /images/order` (`400`) y `DELETE` con ID inválido (`404`).
