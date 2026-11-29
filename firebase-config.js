// Configuración de Firebase para el login de CyberOS.
// Mientras apiKey empiece por "PEGA", el login está DESACTIVADO y la web queda abierta.
// Pasos en SETUP-LOGIN.md.
window.CYBEROS_FIREBASE = {
  apiKey: "AIzaSyCecYM-0SYH0Ck6cmqFsqR6Y2YFG1Bu6sA",
  authDomain: "cyberos-9246c.firebaseapp.com",
  projectId: "cyberos-9246c",
  appId: "1:285455238878:web:148b046867ff9c7504a44f"
};

// UID de tu cuenta de administrador (Firebase Console > Authentication > Users).
// La seguridad real está en firestore.rules; esto solo decide a qué pantalla te lleva.
window.CYBEROS_ADMIN_UID = "ma2YQgSZovcch5qUqpkwkFztGMJ3";
