# Mis tickets: guía para ponerla en marcha

Tiempo aproximado: 30–40 minutos, una sola vez. Todo es gratis y no hace falta tarjeta.

Vas a hacer 4 cosas:

1. Crear un proyecto de Firebase (login, base de datos y Gemini).
2. Crear tu usuario y cerrar la puerta a cualquier otro.
3. Activar la protección de Gemini (App Check con reCAPTCHA).
4. Subir la app a GitHub Pages.

---

## 1. Crear el proyecto de Firebase

> Usa un proyecto **nuevo**, no el de la app de japonés. Así cada app tiene sus propios datos y sus propios límites gratuitos.

1. Entra en <https://console.firebase.google.com> y pulsa **Crear un proyecto**.
2. Nombre: `mis-tickets` (o el que quieras). Google Analytics: **desactivado**.
3. Cuando esté creado, en la página principal del proyecto pulsa el icono **`</>` (Web)** para registrar una app web.
   - Apodo: `mis-tickets-web`. **No** marques Firebase Hosting.
4. Te enseña un bloque `const firebaseConfig = { ... }`. Haz una copia de **`js/config.ejemplo.js`** llamada **`js/config.js`** y pega ahí esos valores, sustituyendo los de ejemplo.

> **Importante para las actualizaciones:** los zip de actualización nunca traen `js/config.js`, para no borrar tus datos. Sube todo lo demás y deja tu `config.js` como está.

## 2. Login y base de datos

### 2.1 Activar el login con email y contraseña
1. Menú izquierdo: **Compilación › Authentication › Comenzar**.
2. Pestaña **Método de acceso** › **Correo electrónico/contraseña** › Habilitar › Guardar.

### 2.2 Crear tu usuario
1. Pestaña **Usuarios** › **Agregar usuario**.
2. Pon tu email y una contraseña **larga** (mínimo 16 caracteres, por ejemplo cuatro palabras al azar con números: `Gato-Tren-Nube-Lápiz-47`). Guárdala en un gestor de contraseñas o en el llavero del móvil.
3. En la lista aparece tu usuario con un **UID de usuario** (una cadena tipo `aB3dE...`). Cópialo, lo necesitas en el paso 2.4.

### 2.3 Impedir que nadie más se registre
1. Pestaña **Configuración** › **Acciones del usuario**.
2. **Desmarca** "Habilitar la creación (registro)" y "Habilitar la eliminación". Guarda.

Así solo existe tu cuenta, la que has creado a mano.

### 2.4 Crear la base de datos con sus reglas
1. Menú: **Compilación › Firestore Database › Crear base de datos**.
2. Ubicación: `europe-southwest1 (Madrid)`. Modo: **producción**.
3. Cuando esté creada, pestaña **Reglas**. Borra lo que haya y pega el contenido del archivo **`firestore.rules`**.
4. Sustituye `TU_UID` por el UID que copiaste en 2.2 (entre comillas). Pulsa **Publicar**.

Con esto, aunque alguien tuviera la dirección de tu app, sin tu email y contraseña no puede ver ni tocar nada.

## 3. Gemini y su protección

### 3.1 Activar Gemini (Firebase AI Logic)
1. Menú: **IA › AI Logic** (puede aparecer como "Firebase AI Logic") › **Comenzar**.
2. Elige **Gemini Developer API** (la gratuita, no pide facturación) y sigue el asistente. Firebase crea y guarda la clave de Gemini por ti; no tienes que copiarla en ningún sitio.

### 3.2 Crear la clave de reCAPTCHA (Fraud Defense)
Firebase ya no usa el reCAPTCHA v3 clásico. Ahora se usa **reCAPTCHA Enterprise**, que está dentro de **Google Cloud Fraud Defense**.

1. En Firebase › **Seguridad › App Check** › **Apps** › tu app web › **reCAPTCHA Enterprise**. Desde ahí te lleva a la consola de Google Cloud (Fraud Defense) con tu proyecto ya elegido.
2. Crea una clave de tipo **Web**:
   - Dominio: `TU-USUARIO.github.io` (sin `https://` y sin `/mis-tickets`). **No** añadas `localhost`.
   - **No** marques "Usar desafío de casilla" (checkbox).
3. Copia el **ID de la clave** (una cadena tipo `6Lc...`) y pégalo en `js/config.js`, en `RECAPTCHA_SITE_KEY`.

### 3.3 Registrar la app en App Check
1. De vuelta en Firebase › **App Check** › **Apps** › tu app web › **reCAPTCHA Enterprise**: pega el mismo ID de clave y guarda. No hay clave secreta.
2. Pestaña **APIs**: comprueba que **Firebase AI Logic** está en **Aplicada** (enforced). Si no, pulsa "Aplicar".

Esto evita que otra web use tu cuota gratuita de Gemini.

## 4. Publicar en GitHub Pages

1. En GitHub, **New repository**: nombre `mis-tickets`, **Public** (GitHub Pages gratis lo necesita; el código se ve, tus datos no).
2. Sube todos los archivos de la carpeta respetando las carpetas `css/` y `js/` (igual que con la de japonés; desde VS Code o arrastrando en "Add file › Upload files").
3. **Settings › Pages** › Source: *Deploy from a branch* › Branch: `main` / `(root)` › Save.
4. Al minuto tendrás la app en `https://TU-USUARIO.github.io/mis-tickets/`.
5. Vuelve a Firebase: **Authentication › Configuración › Dominios autorizados** › **Agregar dominio** › `TU-USUARIO.github.io`.

### En el móvil
Abre la dirección en Chrome o Safari y usa **Añadir a pantalla de inicio**. Se abrirá como una app más.

---

## Si la pruebas en tu ordenador con Live Server (opcional)

App Check no se fía de `localhost`. La primera vez:

1. Abre la app con Live Server y pulsa **F12 › Consola**.
2. Verás un mensaje con un **debug token** (una cadena larga).
3. Firebase › App Check › Apps › tu app › menú ⋮ › **Administrar tokens de depuración** › añade ese token.

## Problemas típicos

| Lo que ves | Qué pasa | Solución |
|---|---|---|
| "Email o contraseña incorrectos" | Datos mal escritos, o el usuario no existe | Revisa en Authentication › Usuarios |
| "auth/unauthorized-domain" en la consola | Falta el dominio de GitHub | Paso 4.5 |
| "Missing or insufficient permissions" | Las reglas no tienen tu UID correcto | Paso 2.4 |
| "App Check token is invalid", "401" o "403" al leer un ticket | La clave de `config.js` no es la registrada en App Check, o falta el dominio en la clave | Pasos 3.2 y 3.3 |
| "quota" o "429" al leer un ticket | Has superado el límite gratuito del día | Espera a mañana |
| "model not found" | Google ha retirado ese modelo | Cambia `MODELO_GEMINI` en `js/config.js` por uno de <https://firebase.google.com/docs/ai-logic/models> |

## Qué conviene saber

- **Privacidad de Gemini:** en la capa gratuita, Google puede usar las imágenes enviadas para mejorar sus modelos. Un ticket de supermercado no suele llevar datos personales. Si alguno lleva tu nombre o DNI (algunas farmacias), tápalo antes de hacer la foto.
- **Tickets en PDF:** guarda el PDF del email en el móvil o en el ordenador y súbelo con **📎 Subir imágenes o PDF**. Puedes elegir varios archivos a la vez: Gemini los lee uno a uno y tú los vas revisando según están listos. Si uno coincide en fecha y total con otro ya guardado, la app te avisa para que no lo dupliques. Estos PDF a veces incluyen tu nombre o tu email; no se guardan en la app, pero sí se envían a Gemini.
- **Las fotos y los PDF no se guardan.** Solo se guardan los datos que revisas y confirmas.
- **Revisa siempre antes de guardar.** Gemini acierta mucho, pero puede confundir un 8 con un 3 en un ticket arrugado. Si la suma de líneas no cuadra con el total, la app te avisa en naranja.
- **Categorías:** en **Productos › 🏷️ Categorías** puedes añadir, renombrar (escribe y pulsa Enter) o borrar categorías. Se guardan en tu base de datos y los cambios se aplican a todos los tickets. La lista de `config.js` solo se usa la primera vez.
- **Corregir la categoría de un producto:** al revisar un ticket (te pregunta si quieres cambiarla también en los demás tickets) o en **Productos ›** el producto **› Cambiar en todos los tickets**. Cuando un producto ya existe, la app usa la categoría que tú le diste, no la que propone Gemini.
- **Nombres de producto:** la app le pasa a Gemini la lista de productos que ya tienes para que reutilice el mismo nombre. Si aun así sale distinto, escríbelo igual que el anterior (el campo te lo sugiere) y así se junta su historial de precios.
