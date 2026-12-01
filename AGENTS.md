# Reglas del Proyecto (`qr-inventario-app`)

## Propiedad de Carpetas
- `server/` → propiedad exclusiva de **backend**
- `client/` y `docs/DESIGN.md` → propiedad exclusiva de **frontend**
- `e2e/` → propiedad exclusiva de **e2e**
- `docs/audits/` → propiedad exclusiva de **audit-func** y **audit-uiux**
- `AGENTS.md`, `docs/CONTRACT.md` y el `package.json` raíz → propiedad exclusiva del **coordinador** (si necesitas un cambio, solicítalo en el board).
- **Regla estricta:** nunca editar archivos fuera de tu carpeta asignada.

## Entorno, Comandos y Git
- Cada carpeta (`server/`, `client/`, `e2e/`) tiene su propio `package.json` y lockfile (no hay npm workspaces).
- `npm install` / `npm i` requieren red → ejecutarlos con `BypassSandbox: true` y como comando independiente (sin encadenar otros pasos). Todo lo demás (compilar, probar, lint) se ejecuta en el sandbox (`BypassSandbox: false`). Ante un error transitorio `EPERM mkdir` en Windows, reintentar hasta 2 veces.
- Un servidor iniciado dentro del sandbox solo es accesible desde ese mismo comando: iniciar y probar en un solo comando (o usar `webServer` en Playwright).
- Commits por área: `git add <tu-carpeta> && git commit -m "<area>: <mensaje>"`. Si aparece un bloqueo por `.git/index.lock`, esperar un instante y reintentar.

## Idioma y Conectividad
- Toda la interfaz de usuario, mensajes de error y respuestas en el board van en **español**.
- **Sin dependencias de CDN/red en tiempo de ejecución:** la aplicación operará en red local Wi-Fi (posiblemente sin acceso a internet). Empaquetar las fuentes tipográficas localmente mediante paquetes `@fontsource/*` e incluir todos los recursos en local.

## Protocolo de Auditoría con Skills (Obligatorio)
Las skills están instaladas en `C:\Users\MSI\.gemini\config\skills\<nombre>\SKILL.md`. Deben leerse con `read_file` usando su ruta absoluta (no depender del descubrimiento automático).

1. **Antes de empezar cada tarea o pantalla:** leer las skills de **construcción** asignadas a tu rol.
2. **Después de CADA cambio relevante y antes de cualquier post `[done]`:** auto-auditarse leyendo y aplicando las skills de **auditoría** de tu rol, e incluir obligatoriamente en el post del board un bloque `Auditoría:` con una línea por skill:
   - `<skill>: OK`
   - `<skill>: corregido <qué se corrigió>`
   - `<skill>: pendiente <motivo>`
3. **Auditores (`audit-func` y `audit-uiux`):**
   - Escriben un informe por revisión en `docs/audits/func-<n>.md` o `docs/audits/uiux-<n>.md` detallando: hallazgo, severidad (`alta` / `media` / `baja`), `archivo:línea`, skill que lo detectó y corrección sugerida.
   - Publican los hallazgos mencionando al autor responsable (`@backend`, `@frontend` o `@e2e`) y aprueban explícitamente cuando todo esté resuelto (`aprobado <hito/pantalla>`).
   - **Los auditores nunca editan código de la app.**
4. Si una skill menciona ejecutar un script Python (Python no está disponible en el entorno), leer directamente los archivos de datos/referencias de esa skill (`references/`, `data/`).

### Asignación de Skills por Rol

| Rol | Skills de Construcción | Skills de Auditoría |
| :--- | :--- | :--- |
| **backend** | `using-agent-skills`, `api-and-interface-design`, `incremental-implementation`, `test-driven-development`, `security-and-hardening` | `code-review-and-quality`, `security-and-hardening`, `performance-optimization`, `code-simplification` |
| **frontend** | `ui-ux-pro-max`, `frontend-ui-engineering`, `emil-design-eng`, `mobile-native`, `pick-ui-library`, `animate` | `web-design-guidelines`, `impeccable` (audit/critique/polish), `break-ui`, `review-animations` |
| **e2e** | `browser-testing-with-devtools`, `test-driven-development`, `debugging-and-error-recovery` | `code-review-and-quality` |
| **audit-func** | — | `code-review-and-quality`, `security-and-hardening`, `api-and-interface-design`, `performance-optimization`, `test-driven-development`, `browser-testing-with-devtools` |
| **audit-uiux** | — | `web-design-guidelines`, `impeccable`, `frontend-ui-engineering` (WCAG 2.1 AA), `break-ui`, `mobile-native`, `emil-design-eng`, `ui-ux-pro-max`, `review-animations` |
