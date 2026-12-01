# Auditoría UI/UX #1 — Revisión inicial de todas las rutas (`client/` y `docs/DESIGN.md`)

- **Revisión:** Commit `4c0f2d7` (sobre `f0e4a11`)
- **Alcance:** Inspección visual de 16 capturas (390×844 y 1440×900) + auditoría de código en `docs/DESIGN.md`, `client/index.html`, `client/src/index.css`, `client/src/components/**`, `client/src/pages/**`.
- **Verificación de dependencias externas y `data-testid`:**
  - Cero CDN externos: fuentes autoalojadas `@fontsource/ibm-plex-sans` y `@fontsource/jetbrains-mono` en `client/package.json:13-14` y `client/src/index.css:1-7`.
  - Todos los `data-testid` obligatorios de `docs/CONTRACT.md` presentes en las rutas correspondientes.
  - Contraste base WCAG 2.1 AA, jerarquía de encabezados (`h1`/`h2`/`h3`), inputs `>= 16px` (`client/src/index.css:57-60`), `inputMode="numeric"`, `100dvh`, `viewport-fit=cover`, `-webkit-tap-highlight-color: transparent`, `@media (hover: hover) and (pointer: fine)` y `prefers-reduced-motion` implementados de base.

---

## Hallazgos

### 1. Foco de teclado invisible en botones de carga de archivos (`sr-only` dentro de `<label>`)
- **Severidad:** Alta
- **Ubicación:**
  - `client/src/components/ItemDetailPanel.tsx:275-322` (`Elegir de galería` y `Tomar foto`)
  - `client/src/pages/AdminImportPage.tsx:102-116` (`Seleccionar archivo .xlsx` / `Cambiar archivo Excel`)
- **Skill:** `web-design-guidelines`, `frontend-ui-engineering` (WCAG 2.1 AA 2.4.7 Focus Visible), `impeccable` (`audit`)
- **Detalle:** Los `<input type="file" className="sr-only" />` reciben el foco de `Tab`, pero al estar recortados a `1×1px`, el contorno `:focus-visible` no es visible sobre el `<label>` estilizado como botón. Un usuario de teclado no puede saber cuándo el foco está sobre estos controles.
- **Corrección sugerida:** Añadir `has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--focus-ring)] has-[:focus-visible]:outline-offset-2` (o `focus-within:...`) a las etiquetas `<label>` que envuelven los `input[type="file"]`.

### 2. La acción «Imprimir cartel» en `/admin/qr` imprime toda la navegación y controles del panel
- **Severidad:** Media
- **Ubicación:**
  - `client/src/pages/AdminQrPage.tsx:50-198` (especialmente `:53` y `:152-160`)
  - `client/src/components/ui/AdminLayout.tsx:123, 240`
  - `client/src/index.css`
- **Skill:** `impeccable` (`polish` / `critique`), `ui-ux-pro-max`
- **Detalle:** El botón `Imprimir cartel` invoca `window.print()`, pero no existen utilidades `print:hidden` ni estilos `@media print`. Al imprimir, aparecen la barra superior de administración, el `<h1>` y la tarjeta izquierda de configuración IP junto al cartel QR.
- **Corrección sugerida:** Marcar con `print:hidden` el `<header>` en `AdminLayout.tsx`, el título `<h1>` (o un `print:hidden` específico en `AdminQrPage`) y el panel izquierdo de configuración de red en `AdminQrPage.tsx`, dejando visible y centrado solo el cartel imprimible (`print:border-0 print:p-0`).

### 3. Botones de descarga QR (`Descargar PNG` / `Descargar SVG`) sin estado visual deshabilitado cuando la URL es inválida
- **Severidad:** Media
- **Ubicación:** `client/src/pages/AdminQrPage.tsx:124-150`
- **Skill:** `web-design-guidelines`, `impeccable` (`polish`), `frontend-ui-engineering`
- **Detalle:** Cuando `!urlValid`, ambos enlaces `<a>` aplican `aria-disabled={!urlValid}` y `e.preventDefault()`, pero conservan exactamente la apariencia activa (`bg-[var(--brand-primary)] text-white` y `.btn-press`), a diferencia del botón vecino `Imprimir cartel` (`disabled:opacity-40`).
- **Corrección sugerida:** Aplicar clases condicionales cuando `!urlValid` (`pointer-events-none opacity-40` o `cursor-not-allowed opacity-40` sin `btn-press`/`hover-*`).

### 4. Objetivos táctiles menores a 44×44 px y enlace de salto oculto bajo cabecera sticky
- **Severidad:** Media
- **Ubicación:**
  - `client/src/pages/PublicLookupPage.tsx:150, 235, 418` (`Admin` con `min-h-[40px]`; `Cerrar sesión` y `Cerrar sesión de consulta` con `py-1 text-xs`, ~24 px de alto)
  - `client/src/components/ui/PinInput.tsx:74`, `client/src/pages/SetupPage.tsx:156`, `client/src/pages/LoginPage.tsx:149` (botón mostrar/ocultar `h-9 w-9` = 36×36 px)
  - `client/src/pages/AdminItemsPage.tsx:195, 340, 349` (botón limpiar `h-8 w-8` = 32×32 px; paginación `min-h-[40px]`)
  - `client/src/components/ItemDetailPanel.tsx:227, 382, 388, 397, 409` (`Volver al listado` y `Eliminar` con `min-h-[40px]`, botones de reordenar `h-10 w-10` separados por `gap-1` = 4 px)
  - `client/src/components/ui/AdminLayout.tsx:123, 239` (cabecera `sticky top-0` sin `scroll-mt-20` en `#main-content`, y sin `pb-[calc(1.25rem+env(safe-area-inset-bottom))]`)
- **Skill:** `mobile-native`, `ui-ux-pro-max`, `web-design-guidelines`, `docs/DESIGN.md` (§5.3)
- **Detalle:** `docs/DESIGN.md` exige objetivos táctiles de `>= 44×44px` y separación mínima de `8px`. Además, al activar el skip-link hacia `#main-content` en `AdminLayout`, la cabecera sticky puede tapar la parte superior del contenido enfocado.
- **Corrección sugerida:** Ajustar los controles táctiles clave a `min-h-[44px]` / `h-11 w-11` (y `min-h-[44px] inline-flex items-center px-2` en `Cerrar sesión`), usar `gap-2` (`8px`) entre botones de reordenar en `ItemDetailPanel.tsx:382`, y añadir `scroll-mt-20 pb-[calc(1.25rem+env(safe-area-inset-bottom))]` en `AdminLayout.tsx:239`.

### 5. Transformación `uppercase` altera unidades SI (`ANCHO (CM)`) y falta `aria-invalid` / foco al primer error en formularios
- **Severidad:** Media
- **Ubicación:**
  - `client/src/pages/PublicLookupPage.tsx:369` (`uppercase` en `<dt>` convierte `ANCHO (cm)` en `ANCHO (CM)`, visible en `ficha-item-mobile.png` y `ficha-item-desktop.png`, inconsistente con `ItemDetailPanel.tsx:520` que muestra `ANCHO (cm)`)
  - `client/src/pages/PublicLookupPage.tsx:59-69, 196-212`, `client/src/pages/SetupPage.tsx:40-49`, `client/src/pages/LoginPage.tsx:49-54`, `client/src/pages/AdminSettingsPage.tsx:26-61`
- **Skill:** `web-design-guidelines`, `impeccable` (`polish`), `frontend-ui-engineering`
- **Detalle:** Convertir `(cm)` a `(CM)` altera el símbolo de unidad SI y crea inconsistencia entre vista pública y panel admin. Por otro lado, los formularios con `noValidate` muestran alertas generales pero no marcan `aria-invalid` en los inputs ni mueven el foco al primer campo inválido al enviar.
- **Corrección sugerida:** Eliminar `uppercase` en `PublicLookupPage.tsx:369` (manteniendo `text-xs font-semibold tracking-wide text-[var(--text-secondary)]`) para conservar `ANCHO (cm)`, `LARGO (cm)`, `ALTO (cm)` igual que `ItemDetailPanel.tsx`; agregar `aria-invalid` y `.focus()` sobre el primer campo inválido al fallar la validación cliente.

### 6. Envoltura estrecha de denominación larga en tabla móvil de `/admin/importar` y detalles operativos en `/admin`
- **Severidad:** Baja
- **Ubicación:**
  - `client/src/pages/AdminImportPage.tsx:239-241, 250-275`
  - `client/src/pages/AdminItemsPage.tsx:268, 312`
  - `client/src/components/ItemDetailPanel.tsx:403-413`
- **Skill:** `break-ui`, `web-design-guidelines`, `impeccable` (`audit`)
- **Detalle:**
  - En `importar-mobile.png`, `MESA ALUMINIO CON MELAMINA CON GARROCHAS` se envuelve en 6 líneas dentro de una columna estrecha porque `ORDEN` y `CÓDIGO PATRIMONIAL` no tienen `whitespace-nowrap` y `DENOMINACIÓN` no tiene `min-w-[180px]`. Además, en `AdminImportPage.tsx:239-241` falta `min-w-0 break-words` en los metadatos `<dd>`.
  - En `AdminItemsPage.tsx:312`, el texto `truncate` de marca/modelo/serie carece de atributo `title` para lectura completa en escritorio, y en recargas de filtro (`loading && data`) no se expone `aria-busy={loading}` ni indicador sutil.
  - En `ItemDetailPanel.tsx:403-413`, `image-delete` elimina la fotografía de inmediato sin confirmación inline ni opción de deshacer (`web-design-guidelines`: acciones destructivas). *(Nota: si se añade confirmación en dos pasos o inline, mantener el `data-testid="image-delete"` en el control accesible.)*
- **Corrección sugerida:** Añadir `whitespace-nowrap tabular-nums` a `Orden`/`Código patrimonial` y `min-w-[190px]` a `Denominación` en `AdminImportPage.tsx`, `min-w-0 break-words` en metadatos `<dd>`, `title` y `aria-busy={loading}` en `AdminItemsPage.tsx`, y confirmación breve inline (p. ej. segundo clic «Confirmar») en `image-delete`.

### 7. Pulido de movimiento reducido, cierre con `Escape` en menú móvil y retorno de foco en visor
- **Severidad:** Baja
- **Ubicación:**
  - `client/src/index.css:156-171`
  - `client/src/components/ui/AdminLayout.tsx:192-236`
  - `client/src/components/ui/PhotoLightbox.tsx:26-36`
- **Skill:** `review-animations`, `mobile-native`, `web-design-guidelines`
- **Detalle:**
  - Bajo `@media (prefers-reduced-motion: reduce)`, las clases `animate-pulse` de esqueletos siguen pulsando continuamente.
  - El menú móvil `#admin-mobile-nav` no se cierra al pulsar `Escape`.
  - Al cerrar `PhotoLightbox`, conviene asegurar que el foco regrese al botón de la miniatura que lo abrió.
- **Corrección sugerida:** Agregar `.animate-pulse { animation: none; }` dentro de `@media (prefers-reduced-motion: reduce)` en `index.css`; escuchar `Escape` en `AdminLayout.tsx` cuando `mobileMenuOpen` esté abierto; guardar `document.activeElement` antes de `showModal()` en `PhotoLightbox.tsx` y restaurarlo al cerrar.

---

## Resumen de estado por pantalla

- **Pendiente de corrección (hallazgos 1–5):**
  - `/` (Búsqueda pública y ficha): hallazgos #4 y #5.
  - `/admin/setup` y `/admin/login`: hallazgos #4 y #5.
  - `/admin` y `/admin/items/:id`: hallazgos #1 (Alta), #4, #6, #7.
  - `/admin/importar`: hallazgos #1 (Alta), #4, #6.
  - `/admin/qr`: hallazgos #2 y #3.
  - `/admin/ajustes`: hallazgos #4 y #5.
