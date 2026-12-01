# Sistema de Diseño — Inventario Patrimonial QR (`I.E. Bandera del Perú` / `UGEL Pisco`)

## 1. Propósito y Modo de Interfaz

La aplicación sigue el modo **Operate** (herramienta institucional operativa): precisión, alta legibilidad en campo y escritorio, contraste estricto **WCAG 2.1 AA**, respuesta táctil nativa en teléfonos y ausencia total de ornamento superfluo o dependencias externas en tiempo de ejecución.

El diseño responde a dos contextos de uso reales:
1. **Consulta en campo (móvil 390×844+, red Wi-Fi local):** personal docente o verificador que escanea el QR único del aula, introduce el número de orden o código patrimonial + PIN de 1–4 dígitos y revisa la ficha técnica y fotografías del bien bajo iluminación variable.
2. **Administración patrimonial (escritorio 1440×900 y tablet/móvil):** responsable de inventario que importa el padrón Excel, filtra entre 440+ bienes, captura o sube hasta 4 fotografías por bien, genera el QR del aula y exporta el padrón actualizado.

---

## 2. Identidad Visual y Paleta de Color

Inspiración institucional sobria (**UGEL Pisco / I.E. Bandera del Perú**): pizarra azul marino institucional como color de acción y autoridad, papel neutro de alto contraste para lectura prolongada y acento carmesí patrio reservado exclusivamente para el distintivo institucional y estados de alerta/error.

### Tokens Semánticos (`src/index.css`)

| Token CSS | Valor Hex | Rol | Contraste verificado |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F8FAFC` | Fondo general de aplicación | — |
| `--bg-surface` | `#FFFFFF` | Tarjetas principales, formularios, tabla | — |
| `--bg-surface-muted` | `#F1F5F9` | Cabeceras de tabla, barra lateral, metadatos | — |
| `--text-primary` | `#0F172A` | Títulos, valores de bienes, texto principal | >17:1 sobre `#FFFFFF` |
| `--text-secondary` | `#475569` | Etiquetas de campo, descripciones, subtítulos | >7.0:1 sobre `#FFFFFF` / >6.3:1 sobre `#F1F5F9` |
| `--text-muted` | `#64748B` | Texto auxiliar y placeholders | >4.6:1 sobre `#FFFFFF` |
| `--border-default` | `#CBD5E1` | Bordes de inputs, botones secundarios, selects | >1.5:1 contra superficie, foco con anillo 2px |
| `--border-subtle` | `#E2E8F0` | Divisores internos de filas y secciones | — |
| `--brand-primary` | `#1E3A5F` | Botón primario, enlace activo, foco de marca | 10.8:1 con `#FFFFFF` |
| `--brand-primary-hover` | `#162D4C` | Hover de acción primaria (solo puntero fino) | 13.1:1 con `#FFFFFF` |
| `--brand-crimson` | `#991B1B` | Emblema institucional I.E. Bandera del Perú | 8.3:1 con `#FFFFFF` |
| `--focus-ring` | `#1E3A5F` | Anillo `:focus-visible` (`2px solid`, offset `2px`) | >10:1 contra `#F8FAFC` |

### Tokens de Estado (siempre acompañados de texto e ícono, nunca color aislado)

| Estado | Texto | Fondo | Borde | Uso |
| :--- | :--- | :--- | :--- | :--- |
| **Completo (`4/4`) / Éxito** | `#14532D` | `#DCFCE7` | `#86EFAC` | Indicador `Completo 4/4`, confirmación de guardado/importación |
| **Parcial (`1/4`–`3/4`) / Aviso** | `#78350F` | `#FEF3C7` | `#FCD34D` | Indicador `Parcial`, advertencias de importación |
| **Pendiente (`0/4`) / Neutro** | `#334155` | `#F1F5F9` | `#CBD5E1` | Indicador `Pendiente 0/4` |
| **Error / Destructivo** | `#991B1B` | `#FEE2E2` | `#FCA5A5` | PIN incorrecto, bloqueo 429, límite `4/4`, eliminar imagen |

---

## 3. Tipografía Autoalojada (`@fontsource/*`)

Cero peticiones a Google Fonts o CDNs externos. Todas las fuentes se empaquetan localmente en `client/dist`:

- **Sans principal:** `@fontsource/ibm-plex-sans` (pesos `400`, `500`, `600`, `700`). Elegida por su claridad institucional y diferenciación inequívoca entre caracteres similares (`0`/`O`, `1`/`l`/`I`).
- **Monospace tabular:** `@fontsource/jetbrains-mono` (pesos `400`, `500`, `600`). Reservada exclusivamente para códigos patrimoniales (`050000021750`), números de orden, números de serie, URLs de red LAN y campos de PIN.

### Escala Tipográfica

| Rol | Tamaño | Peso | Interlineado | Notas |
| :--- | :--- | :--- | :--- | :--- |
| `h1` Título de página | `1.375rem` (22px) móvil / `1.5rem` (24px) escritorio | `700` | `1.25` | `text-wrap: balance`, un `h1` por vista |
| `h2` Sección | `1.0625rem` (17px) | `600` | `1.3` | Mayor margen superior que inferior |
| `h3` Subsección | `0.9375rem` (15px) | `600` | `1.35` | — |
| Cuerpo / Valor de campo | `1rem` (16px) | `400` | `1.5` | Medida máx. `70ch` en textos |
| Etiqueta de formulario / tabla | `0.875rem` (14px) | `500` | `1.4` | Siempre asociada con `htmlFor` |
| Metadato / Badge | `0.75rem` (12px) | `600` | `1.3` | `tabular-nums` en conteos (`0/4`..`4/4`) |
| **Inputs / Selects** | **`>= 1rem` (16px)** | `400` | `1.4` | **Obligatorio >= 16px para evitar auto-zoom en iOS** |

---

## 4. Espaciado, Geometría y Elevación

- **Escala base:** múltiplos de `4px` (`4, 8, 12, 16, 20, 24, 32, 48`).
- **Radios consistentes:**
  - Controles (`input`, `button`, `select`, `badge`): `6px` (`rounded-md`).
  - Contenedores principales (`card`, paneles, tabla): `8px` (`rounded-lg`).
  - Miniaturas de imagen: `6px` (`rounded-md`) con relación `aspect-[4/3]` o `aspect-square` fija para evitar CLS (`layout shift`).
- **Elevación:** diseño plano estructurado con bordes de `1px solid var(--border-subtle)` y fondo diferenciado (`--bg-canvas` vs `--bg-surface`). Sombra ligera reservada solo para modales/visores de imagen (`0 12px 28px -8px rgba(15, 23, 42, 0.18)`).

---

## 5. Comportamiento Móvil Nativo y Accesibilidad

1. **Viewport y Safe Areas:** `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />` (nunca `user-scalable=no`), `<meta name="theme-color" content="#1E3A5F" />`, rellenos `env(safe-area-inset-*)` en cabecera y barras inferiores.
2. **Tacto:** `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation` en botones/enlaces, `user-select: none` solo en controles (permitiendo copiar códigos patrimoniales y observaciones en fichas).
3. **Objetivos táctiles:** mínimo `44×44px` en todos los botones e inputs móviles; separación mínima de `8px`.
4. **Inputs numéricos de PIN:** `type={showPin ? 'text' : 'password'}`, `inputMode="numeric"`, `pattern="[0-9]*"`, `maxLength={4}`, `autoComplete="off"`, `spellCheck={false}`, `font-size: 16px`, botón accesible mostrar/ocultar con `aria-pressed` y `aria-label`.
5. **Iconografía:** únicamente SVG de `lucide-react` (trazo uniforme `1.75px`), `aria-hidden="true"` cuando acompaña texto, `aria-label` cuando es botón solo-ícono. Sin emojis.
6. **Estados obligatorios en toda vista:**
   - **Carga:** esqueletos estructurales (`role="status"`, `aria-busy="true"`) o indicador en botón sin bloquear el resto de la página.
   - **Vacío:** mensaje instructivo con acción siguiente clara.
   - **Error:** alerta inline con `role="alert"` / `aria-live="polite"`, causa clara y acción de recuperación (p. ej. tiempo de espera en `429`).
7. **Navegación por teclado y lectores de pantalla:** enlace *Saltar al contenido principal*, foco visible con `:focus-visible`, etiquetas `<label htmlFor>`, modales con `<dialog>` nativo o gestión de foco + cierre con `Escape`.

---

## 6. Reglas de Movimiento (`animate` / `emil-design-eng`)

- **Curva única de UI:** `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`.
- **Solo propiedades GPU:** `transform` y `opacity` (prohibido `transition: all` y prohibido animar `width`/`height`/`margin`/`padding`).
- **Feedback táctil de botones:** `transition: transform 140ms var(--ease-out), background-color 140ms ease, border-color 140ms ease`; `:active { transform: scale(0.97); }`.
- **Hover protegido:** todo `:hover` visual va dentro de `@media (hover: hover) and (pointer: fine)` para evitar estados pegados en pantallas táctiles.
- **Visor de imagen / modal:** entrada desde `scale(0.96)` + `opacity: 0` en `180ms var(--ease-out)` (nunca `scale(0)`).
- **Reducción de movimiento:** bajo `@media (prefers-reduced-motion: reduce)` se suprimen traslaciones y escalas, conservando solo transiciones breves de opacidad (`150ms ease`).
- **Sin movimiento en filtros ni listas de trabajo:** la tabla filtrable del panel admin actualiza sin animaciones de entrada para mantener velocidad operativa.

---

## 7. Patrones Rechazados Explícitamente

- Sin *eyebrows* ni etiquetas decorativas encima de los encabezados `h1`/`h2`.
- Sin bordes laterales de acento en cajas redondeadas (usar borde completo o ícono/etiqueta semántica).
- Sin tarjetas anidadas ni rejillas uniformes de "icono + título + descripción" donde corresponde una lista o tabla densa.
- Sin dependencias externas (`fonts.googleapis.com`, CDNs de scripts o estilos).
