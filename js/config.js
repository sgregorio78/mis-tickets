// =========================================================
// CONFIGURACIÓN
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
  apiKey: "AIzaSyBuI4oOXNYsYMNY0FSXM22C2ILMP4We6bs",
  authDomain: "mis-tickets-30950.firebaseapp.com",
  projectId: "mis-tickets-30950",
  storageBucket: "mis-tickets-30950.firebasestorage.app",
  messagingSenderId: "2315284826",
  appId: "1:2315284826:web:7fbb132fb1d391b9f90363"
};

// 2) Clave de sitio de reCAPTCHA v3 (para Firebase App Check).
//    App Check impide que otras webs usen tu cuota gratuita de Gemini.
export const RECAPTCHA_SITE_KEY = "6LeBrUsuAAAAAKIrgxSt-HhjralO2j_wgbSikiJX";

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
