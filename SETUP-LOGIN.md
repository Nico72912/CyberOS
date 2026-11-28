# Activar el login y el panel de administrador

Mientras `firebase-config.js` tenga los valores `PEGA_...`, el login está desactivado y la web sigue abierta.

## 1. Crear tu proyecto de Firebase (gratis)
1. Entra en https://console.firebase.google.com y pulsa **Crear un proyecto** (puedes desactivar Google Analytics).
2. **Authentication → Comenzar → Método de acceso → Correo electrónico/contraseña → Activar** (solo la primera opción, no el enlace por correo).
3. **Firestore Database → Crear base de datos → modo producción**, elige una región europea (por ejemplo `eur3`).
4. **Configuración del proyecto (⚙) → Tus apps → icono `</>` (Web)** → registra la app y copia el objeto `firebaseConfig`.

## 2. Poner tu configuración
Edita `firebase-config.js` y pega `apiKey`, `authDomain`, `projectId` y `appId`.
La `apiKey` de Firebase para web es pública por diseño; lo que protege tus datos son las reglas del paso 4.

## 3. Crear tu cuenta de administrador
1. Abre `/login.html` → **Pedir acceso** y regístrate con tu usuario.
2. En Firebase Console → **Authentication → Users** copia el **User UID** de esa cuenta.
3. Pégalo en `firebase-config.js` (`CYBEROS_ADMIN_UID`) y en `firestore.rules` (función `isAdmin`).

## 4. Publicar las reglas
Firebase Console → **Firestore Database → Reglas** → pega el contenido de `firestore.rules` → **Publicar**.

## 5. Autorizar tu dominio
Firebase Console → **Authentication → Configuración → Dominios autorizados** → añade tu dirección de Vercel (por ejemplo `cyberos-os.vercel.app`).

## Uso
- La gente entra por `/login.html`, pide acceso y espera. Tú entras en `/panel.html` con tu cuenta, aprobada o rechazas, y ves la última conexión y las páginas visitadas.
- `class.html` (la entrada del sistema) comprueba la sesión; quien no esté aprobado vuelve al login.

## Limitaciones
- La puerta es del lado del cliente: controla la entrada por `class.html`, pero alguien que conozca la dirección de otra página (por ejemplo `start.html`) podría abrirla directamente.
- Se guardan usuario, nombre y páginas visitadas. Si los usuarios son menores, necesitas el permiso de sus tutores y un aviso de privacidad (la pantalla de solicitud ya incluye un aviso).
