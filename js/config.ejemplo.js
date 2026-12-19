// =========================================================
// CONFIGURACIÓN (PLANTILLA DE EJEMPLO)
// Copia este archivo como config.js y rellénalo. Las actualizaciones
// de la app NUNCA traerán config.js, para no pisar tus datos.
// Este es el ÚNICO archivo que tienes que rellenar con tus datos.
// La guía (GUIA.md) te explica de dónde sale cada valor.
//
// ¿Es seguro que esto esté en GitHub, a la vista de todos?
// Sí. Estos datos solo identifican tu proyecto de Firebase, no dan
// acceso a nada. Lo que protege tus datos es:
//   1) tu usuario y contraseña (Firebase Authentication), y
//   2) las reglas de Firestore (archivo firestore.rules), que
//      solo dejan leer y escribir a TU usuario.
// =========================================================

// 1) Lo copias de: Consola de Firebase > ⚙️ Configuración del proyecto > Tus apps > Web
export const firebaseConfig = {
  apiKey: "PEGA_AQUI_TU_API_KEY",
  authDomain: "TU-PROYECTO.firebaseapp.com",
  projectId: "TU-PROYECTO",
  storageBucket: "TU-PROYECTO.firebasestorage.app",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000",
};

// 2) Clave de reCAPTCHA Enterprise (Google Cloud › Fraud Defense), para Firebase App Check.
//    App Check impide que otras webs usen tu cuota gratuita de Gemini.
export const RECAPTCHA_SITE_KEY = "PEGA_AQUI_TU_CLAVE_DE_SITIO_RECAPTCHA";

// 3) Modelo de Gemini que lee los tickets. Este no necesita facturación.
//    Si algún día deja de funcionar, mira la lista de modelos en
//    https://firebase.google.com/docs/ai-logic/models y cámbialo aquí.
export const MODELO_GEMINI = "gemini-3.8-flash";

// 4) Categorías de producto. Puedes añadir, quitar o renombrar.
export const CATEGORIAS = [
  "Fruta y verdura",
  "Carne y pescado",
  "Lácteos y huevos",
  "Panadería y bollería",
  "Despensa",
  "Bebidas",
  "Congelados",
  "Limpieza y hogar",
  "Higiene y cuidado personal",
  "Farmacia y salud",
  "Mascotas",
  "Otros",
];
