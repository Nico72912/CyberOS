// Configuración de Firebase para el login de CyberOS.
// Mientras apiKey empiece por "PEGA", el login está DESACTIVADO y la web queda abierta.
// Pasos en SETUP-LOGIN.md.
window.CYBEROS_FIREBASE = {
  apiKey: "PEGA_AQUI_TU_API_KEY",
  authDomain: "PEGA_AQUI.firebaseapp.com",
  projectId: "PEGA_AQUI",
  appId: "PEGA_AQUI"
};

// UID de tu cuenta de administrador (Firebase Console > Authentication > Users).
// La seguridad real está en firestore.rules; esto solo decide a qué pantalla te lleva.
window.CYBEROS_ADMIN_UID = "ma2YQgSZovcch5qUqpkwkFztGMJ3";
