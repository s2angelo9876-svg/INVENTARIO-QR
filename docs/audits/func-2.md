# Informe de Auditoría Funcional y de Seguridad #2 — Backend Hito 2

- **Commit auditado:** `86921d7fd6b724cd8342eb032eda0eec7a3edca4` (`server/`)
- **Fecha:** 2026-12-01
- **Resultado:** **APROBADO (hito 2)** — Sin hallazgos de severidad alta ni media.

## Verificación Ejecutada
- `npm --prefix server run build` → `tsc` compiló sin errores (`exit 0`).
- `npm --prefix server test` → `2 passed (2)`, `12 passed (12)` (`hito1.auth.test.ts` + `hito2.import.test.ts`).
- Verificación directa de `parseExcelBuffer` contra `data/MI_INVENTARIO_2025-DICIEMBRE.xlsx`:
  - `meta`: `INVENTARIO PATRIMONIAL 2025`, `UNIDAD DE GESTIÓN EDUCATIVA LOCAL DE PISCO`, `BANDERA DEL PERÚ`.
  - `general`: únicamente `I.E.`, `Usuario – Apellidos y nombres`, `Órgano o unidad orgánica` y `Ubicación física`, sin `DNI` ni `21428947`.
  - Criterios de aceptación: `Hoja1` visible (`Hoja5` oculta), `headerRow: 16`, 440 ítems (`1..440`), ítem 1 (`803700121561`), ítem 188 (`050000021750` con cero inicial), ítem 440 (sin código, `HP`, `PORTATIL`, `AF-MSS915`, observación multilínea `\n`), exactamente 17 ítems sin código y reimportación idempotente (`created: 0, updated: 0, unchanged: 440`) conservando `item_images`.
- Confirmado cierre de los 3 hallazgos bajos de `docs/audits/func-1.md` (`413`, test de aislamiento `public` vs `admin_session`, rechazo de contraseña solo espacios).

## Controles Verificados (OK)
- **Privacidad (DNI):** `server/src/services/excelImporter.ts:180-274` excluye `DNI`, secciones de personal inventariador a la derecha y filtra cualquier mención a `DNI` antes de devolver o persistir `general`.
- **SQLite seguro y atomicidad:** `server/src/db/database.ts:196-329` ejecuta `commitImport` dentro de `BEGIN IMMEDIATE` con sentencias preparadas fuera del bucle (`insertStmt`, `updateStmt`), emparejando por `codigoPatrimonial` y fallback `(orden + denominacion)`.
- **Límites de carga y errores:** `multer` en memoria acotado a 20 MB / 1 archivo (`server/src/routes/adminImport.ts:10-13`) con manejo `413` en `server/src/app.ts:48-65` y caché en memoria acotada a 50 previews / 10 min (`server/src/services/excelImporter.ts:28-29, 503-559`).

## Hallazgos (No Bloqueantes)

1. **[Baja] Patrón de filtrado de DNI ante variantes con puntos (`D.N.I.`)**
   - **Archivo:** `server/src/services/excelImporter.ts:208, 229, 271`
   - **Skills:** `security-and-hardening`
   - **Detalle:** `/\bdni\b/i` detecta `DNI`, pero no `D.N.I.:` si apareciera en futuros archivos Excel.
   - **Corrección sugerida:** Usar `/\bd\.?n\.?i\.?\b/i` (y/o normalizar puntos al comparar etiquetas).

2. **[Baja] Cobertura de pruebas para hoja oculta y actualización de ítems en reimportación**
   - **Archivo:** `server/tests/hito2.import.test.ts:85-266`
   - **Skills:** `test-driven-development`, `code-review-and-quality`
   - **Detalle:** `excelImporter.ts:332-334` rechaza hojas ocultas (`Hoja5`) y `database.ts:258-280` actualiza ítems modificados conservando imágenes, pero aún no hay casos de prueba dedicados para ambos caminos.
   - **Corrección sugerida:** Agregar pruebas verificando `400` al solicitar `sheet=Hoja5` y `updated >= 1` tras modificar un ítem y reimportar conservando `item_images`.
