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

## Pruebas
```powershell
npm --prefix server test
npm --prefix e2e test
```

## Auditorías y Documentación Técnica
- Contrato técnico y criterios de aceptación: `docs/CONTRACT.md`
- Sistema visual y diseño UI: `docs/DESIGN.md`
- Informes de auditoría funcional/seguridad y UI/UX: `docs/audits/`
