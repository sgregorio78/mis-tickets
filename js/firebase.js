// =========================================================
// CONEXIÓN CON FIREBASE
// Aquí "arrancamos" Firebase una sola vez y exportamos las piezas
// que usan los demás archivos: auth (login), db (base de datos)
// y modelo (Gemini).
//
// Cargamos Firebase directamente desde internet (CDN de Google),
// así no hace falta instalar nada en tu ordenador.
// =========================================================

// Versión de Firebase. Si algún día quieres actualizarla, cambia
// el número en las 5 líneas de abajo (todas con el mismo número).
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-ai.js";

import { firebaseConfig, RECAPTCHA_SITE_KEY, MODELO_GEMINI } from "./config.js";

// Si config.js todavía tiene los valores de ejemplo, avisamos bien claro
if (firebaseConfig.apiKey.startsWith("PEGA_AQUI")) {
  document.body.prepend(Object.assign(document.createElement("p"), {
    className: "error",
    style: "padding:1rem;text-align:center",
    textContent: "⚠️ Falta tu configuración de Firebase: js/config.js tiene los valores de ejemplo.",
  }));
}

// Arranca la app de Firebase con tus datos
export const app = initializeApp(firebaseConfig);

// Si abres la app en tu ordenador (localhost) activamos el "modo depuración"
// de App Check. La primera vez saldrá un código en la consola del navegador
// (F12) que tendrás que registrar en Firebase. Lo explica la guía.
if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}

// App Check: demuestra a Firebase que las peticiones a Gemini salen
// de TU web y no de otra. Sin esto, Gemini rechaza las peticiones.
// Usamos reCAPTCHA Enterprise (dentro de "Google Cloud Fraud Defense"),
// que es el que ofrece Firebase ahora; el reCAPTCHA v3 clásico está obsoleto.
initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

// Login
export const auth = getAuth(app);

// Base de datos
export const db = getFirestore(app);

// Gemini a través de Firebase (capa gratuita de la "Gemini Developer API").
// La clave de Gemini NO está en el código: la guarda Firebase en sus servidores.
const ai = getAI(app, { backend: new GoogleAIBackend() });

// Crea el "modelo" de Gemini. Le pasamos el esquema (la forma exacta
// que deben tener los datos de respuesta) desde escaner.js.
// nombreModelo es opcional: si no se indica, se usa el de config.js.
export function crearModelo(esquemaRespuesta, nombreModelo = MODELO_GEMINI) {
  return getGenerativeModel(ai, {
    model: nombreModelo,
    generationConfig: {
      temperature: 0,                          // 0 = lo más exacto posible, sin "creatividad"
      responseMimeType: "application/json",    // que conteste con datos (JSON), no con texto libre
      responseJsonSchema: esquemaRespuesta,    // y con esta forma exacta
    },
  });
}
