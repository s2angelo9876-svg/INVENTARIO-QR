# Inventario Patrimonial QR — I.E. Bandera del Perú (UGEL Pisco)

Aplicación web *mobile-first* para consultar las características y fotografías (hasta 4 por bien) del inventario patrimonial mediante un **código QR único** en la red local Wi-Fi, con panel privado para importar el Excel del inventario, filtrar en vivo al registrar fotos, generar el QR e imprimir carteles y exportar el padrón actualizado.

## Requisitos
- **Node.js 24+** (`v24.19.0` verificado; utiliza `node:sqlite` integrado sin compiladores nativos).
- **npm 11+**.
- Red local **Wi-Fi** compartida entre el equipo servidor y los celulares que escanean el QR.

## Instalación y Compilación
Desde la raíz del proyecto (`qr-inventario-app`):

```powershell
npm run install:all
npm run build
```

## Cómo Ejecutarlo
Puedes iniciar el servidor haciendo doble clic en `iniciar.bat` (compila automáticamente si faltan `client/dist` o `server/dist`), o desde la terminal:

```powershell
npm start
```

El servidor escucha en `http://0.0.0.0:3000` (configurable mediante la variable de entorno `PORT`).

## Primer Uso (Configuración Inicial)
1. **Abrir el setup desde la misma PC** (por seguridad, la configuración inicial solo acepta conexiones locales *loopback*):
   - `http://localhost:3000/admin/setup`
   - Crea tu **contraseña privada de administrador** (mínimo 8 caracteres) y el **PIN único numérico de consulta** (1 a 4 dígitos, ej. `1234`).
2. **Habilitar el acceso desde celulares en la red Wi-Fi (Firewall de Windows):**
   Ejecuta este comando en un **PowerShell abierto como Administrador**:
   ```powershell
   New-NetFirewallRule -DisplayName "Inventario QR" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```
3. **Importar el Excel del inventario:**
   - Inicia sesión en `/admin/login` y entra a **Importar Excel** (`/admin/importar`).
   - Sube el archivo `MI_INVENTARIO_2025-DICIEMBRE.xlsx` (disponible en `data/MI_INVENTARIO_2025-DICIEMBRE.xlsx`), revisa la vista previa (440 ítems) y haz clic en confirmar importación.
4. **Cargar las fotos de los bienes (máx. 4 por ítem):**
   - En **Bienes** (`/admin`), escribe para filtrar el Excel en tiempo real, selecciona el bien y sube hasta 4 fotografías (desde PC o cámara del celular en la misma red Wi-Fi).
5. **Generar e imprimir el código QR único:**
   - Entra a **Código QR** (`/admin/qr`), verifica que la URL seleccionada apunte a la **IP Wi-Fi local** del equipo (ej. `http://<IP-WIFI>:3000/`), descarga el PNG/SVG o imprime el cartel.
6. **Ajustar el PIN y exportar Excel:**
   - En **Ajustes** (`/admin/ajustes`) puedes cambiar el PIN único numérico de 1 a 4 dígitos, cambiar la clave de administrador y descargar el Excel actualizado con el conteo y estado de fotos.

> **Recomendación de red:** Asigna una **IP local fija (reserva DHCP)** en tu router para la PC que ejecuta la aplicación, de modo que la dirección del código QR impreso no cambie al reiniciar el equipo.

## Despliegue 100% Gratuito en la Nube (Render + Neon PostgreSQL + Cloudflare R2)

Para tener acceso permanente 24/7 desde cualquier celular (incluso en vacaciones o durante auditorías sin depender de una PC encendida), la aplicación soporta almacenamiento cloud gratuito de forma nativa:

- **Servidor Web:** Render (plan Free con `Dockerfile` y `render.yaml`).
- **Base de Datos:** Neon PostgreSQL (plan Free, 0.5 GB, se despierta automáticamente ante cada consulta sin pausarse cada 7 días).
- **Fotografías Privadas:** Cloudflare R2 (plan Free, 10 GB/mes y sin cobros por transferencia). Las fotos WebP (máx. 1600 px y miniatura 400 px) permanecen en un bucket **privado** y se sirven únicamente a través de `/api/images/:imageId` tras validar el PIN o la sesión de administrador.

> Si `DATABASE_URL` y las variables `R2_*` no están configuradas, el servidor continúa operando automáticamente en modo local con SQLite y disco local.

### Pasos de despliegue
1. **Crear base de datos en Neon (`https://neon.tech`):**
   - Crea un proyecto gratuito y copia la cadena de conexión **Pooled** (`DATABASE_URL`, terminada en `?sslmode=require`).
2. **Preparar bucket en Cloudflare R2:**
   - Crea un bucket privado (ej. `inventario-qr-fotos`) sin acceso público.
   - En **R2 → Manage R2 API Tokens**, genera un token con permisos **Object Read & Write** para ese bucket y anota `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY`.
3. **Subir el repositorio a GitHub** (sin incluir `.env`, `server/storage` ni `data/*.xlsx`).
4. **Desplegar en Render (`https://render.com`):**
   - Selecciona **New → Blueprint** (detecta `render.yaml` automáticamente) o **New → Web Service** eligiendo runtime **Docker**.
   - Configura las variables secretas listadas en `.env.example`: `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` y `R2_BUCKET_NAME`.
   - Render inyecta `RENDER=true`, `RENDER_EXTERNAL_URL` y `PORT` automáticamente.
5. **Primer uso en la nube:**
   - Abre `https://<tu-servicio>.onrender.com/admin/setup`, define la contraseña de administrador y el PIN de consulta (el endpoint queda bloqueado automáticamente tras el primer uso).
   - Inicia sesión en `/admin/login`, importa `data/MI_INVENTARIO_2025-DICIEMBRE.xlsx` desde `/admin/importar` y descarga el cartel QR definitivo en `/admin/qr`.

## Pruebas
```powershell
npm --prefix server test
npm --prefix e2e test
```

## Auditorías y Documentación Técnica
- Contrato técnico y criterios de aceptación: `docs/CONTRACT.md`
- Sistema visual y diseño UI: `docs/DESIGN.md`
- Informes de auditoría funcional/seguridad y UI/UX: `docs/audits/`
