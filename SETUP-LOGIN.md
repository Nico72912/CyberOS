# Activar el login, las claves y el panel de administrador

Mientras `firebase-config.js` tenga los valores `PEGA_...`, el login está desactivado y la web sigue abierta.

## 1. Proyecto de Firebase (gratis)
1. https://console.firebase.google.com → **Crear un proyecto** (sin Analytics).
2. **Authentication → Comenzar → Correo electrónico/contraseña → Activar** (solo la primera opción).
3. **Firestore Database → Crear base de datos → modo producción**, región `eur3`.
4. **Configuración (⚙) → Tus apps → `</>` (Web)** → registra la app y copia `firebaseConfig`.

## 2. Configuración
Pega `apiKey`, `authDomain`, `projectId` y `appId` en `firebase-config.js`. (La apiKey web es pública por diseño; lo que protege tus datos son las reglas.)

## 3. Tu cuenta de administrador (la primera clave)
Como crear una cuenta exige una clave, la primera se crea a mano **una sola vez**:
1. En Firebase → **Authentication → Users → Add user**: correo `administrador@cyberos-login.com` y tu contraseña.
2. Copia su **User UID** y pégalo en `firebase-config.js` (`CYBEROS_ADMIN_UID`) y en `firestore.rules` (función `isAdmin`).
3. En **Firestore → Reglas** pega `firestore.rules` y **Publica**.
4. Entra en `/panel.html` con usuario `administrador`. La primera vez te pedirá crear el **PIN**; luego te lo pide siempre.

## 4. Dominio autorizado
Firebase → **Authentication → Configuración → Dominios autorizados** → añade tu dirección de Cloudflare (`cyberos.<tu-subdominio>.workers.dev`).

## 5. Puerta en el servidor (Cloudflare)
En Cloudflare → tu Worker `cyberos` → **Settings → Variables and Secrets** → **Add** → tipo **Secret**:
- Nombre: `SESSION_SECRET`
- Valor: una cadena larga y aleatoria (por ejemplo, 40 caracteres cualquiera). No la compartas.

Con eso, todas las páginas exigen una cookie firmada: sin pasar por el login no se entra, ni escribiendo la dirección de `start.html`. Sin ese secreto, la web queda abierta (a propósito, para que no te quedes fuera mientras configuras).

## Uso
- **Generar claves:** en el panel, sección *Claves de acceso*: días (30 por defecto, 0 = ilimitado), cantidad y nota. La clave se copia al portapapeles. Los días cuentan desde que la persona la usa.
- **Crear cuenta:** la persona va a `/login.html` → *Crear cuenta*, escribe usuario, contraseña y la clave. Sin clave válida no queda ninguna cuenta.
- **Gestionar:** en *Usuarios* puedes dar **+30 días**, **Ilimitado**, **Bloquear** o **Borrar**. Al caducar, no puede entrar.
- **Invitado:** el botón *Jugar como invitado* abre `guest.html` con 5 juegos (2048, Tetris, Wordle, Pac-Man, Snake). Para cambiar la lista edita `GUEST_PAGES` en `cf/worker.js` y los enlaces en `guest.html`.

## Límites que conviene saber
- La caducidad se aplica al iniciar sesión y cada 12 h como máximo (la cookie nunca dura más que la cuenta).
- Firebase deja crear la cuenta de acceso aunque no haya clave, pero queda vacía y el sistema la borra; sin clave no tiene permisos para nada.
- El PIN es una segunda capa en el navegador; la seguridad real del panel es tu cuenta de administrador y las reglas de Firestore.
- Cloudflare gratis permite unas 100.000 ejecuciones de Worker al día; las imágenes y scripts no cuentan, las páginas sí.
- Se guardan usuario, nombre y páginas visitadas. Si hay menores, necesitas permiso de sus tutores.

## Recuperar la cuenta si se olvida la contraseña
Las cuentas no tienen correo real, así que se recuperan con un **código de recuperación** (16 caracteres, se guarda cifrado en D1).
- Cada cuenta nueva recibe su código al registrarse (se muestra una sola vez). Las cuentas antiguas lo generan en **Ajustes → Recuperar cuenta**.
- Quien olvida la contraseña pulsa **¿Olvidaste tu contraseña?** en `/login.html`, escribe usuario + código + contraseña nueva. El código usado deja de servir y se muestra uno nuevo. Tras 5 fallos, bloqueo de 1 hora.
- Si alguien perdió la contraseña y el código: en `/panel.html` → **Usuarios** → **Código de recuperación**, y pásale el código solo si estás seguro de quién es.
- La cuenta de administrador no se recupera así (usa la consola de Firebase).

Para que el cambio de contraseña funcione hace falta **una vez** una clave de cuenta de servicio:
1. Firebase → ⚙ **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada** (descarga un `.json`).
2. Cloudflare → Worker `cyberos` → **Settings → Variables and Secrets → Add → Secret**: nombre `FIREBASE_SERVICE_ACCOUNT`, valor: **todo el contenido** del `.json`.
3. Borra el `.json` descargado. Sin este secreto los códigos se generan igual, pero el cambio de contraseña responde "recuperación no activada".
