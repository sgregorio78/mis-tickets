// =========================================================
// ESCÁNER DE TICKETS
// 1) Reduce el tamaño de la foto (las del móvil pesan mucho).
// 2) Se la manda a Gemini junto con unas instrucciones.
// 3) Devuelve los datos del ticket ya ordenados.
// =========================================================
import { crearModelo } from "./firebase.js";

// ---------------------------------------------------------
// ESQUEMA: la "plantilla" que Gemini debe rellenar.
// Así siempre recibimos los mismos campos con el mismo tipo.
// ---------------------------------------------------------
// Es una función porque la lista de categorías la puedes cambiar tú.
const esquemaTicket = (categorias) => ({
  type: "object",
  properties: {
    tienda: { type: "string", description: "Nombre comercial de la tienda, p. ej. Mercadona, Lidl, Farmacia García" },
    fecha: { type: "string", description: "Fecha de la compra en formato AAAA-MM-DD" },
    total: { type: "number", description: "Total pagado en euros" },
    lineas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          texto_ticket: { type: "string", description: "Texto del producto tal cual aparece en el ticket" },
          nombre: { type: "string", description: "Nombre claro y normalizado del producto" },
          categoria: { type: "string", enum: categorias },
          cantidad: { type: "number", description: "Unidades, o kilos/litros si se vende a peso" },
          unidad: { type: "string", enum: ["ud", "kg", "l"] },
          precio_unitario: { type: "number", description: "Precio por unidad, por kg o por litro, ya con descuentos" },
          importe: { type: "number", description: "Lo pagado por esta línea, ya con descuentos" },
        },
        required: ["texto_ticket", "nombre", "categoria", "cantidad", "unidad", "precio_unitario", "importe"],
      },
    },
  },
  required: ["tienda", "fecha", "total", "lineas"],
});

// Modelo de reserva, más ligero: se usa solo si el principal está saturado.
const MODELO_RESERVA = "gemini-3.5-flash-lite";

// Segundos a esperar antes de cada reintento si Gemini está saturado
const ESPERAS = [5, 15, 30, 60];

// ¿Es un error de "saturado / demasiadas peticiones"? Esos merece la pena reintentarlos.
function esErrorTemporal(error) {
  return /\b(429|500|503)\b|overloaded|unavailable|resource.?exhausted/i.test(error?.message || "");
}

const dormir = (segundos) => new Promise((resolve) => setTimeout(resolve, segundos * 1000));

// ---------------------------------------------------------
// INSTRUCCIONES para Gemini.
// nombresConocidos = productos que ya tienes guardados, para que
// Gemini use el mismo nombre y así se pueda seguir su precio.
// ---------------------------------------------------------
function crearInstrucciones(nombresConocidos) {
  return `Eres un asistente que lee tickets de compra españoles (supermercados, farmacias, droguerías).
Extrae los datos del ticket (foto o PDF) siguiendo el esquema JSON.\nSi el PDF tiene varias páginas, son el mismo ticket: júntalas.

Reglas:
- Una línea por producto comprado. Ignora líneas de IVA, subtotales, forma de pago, tarjeta, cambio y publicidad.
- Si un producto aparece con "2 x 1,50", cantidad = 2, precio_unitario = 1.50, importe = 3.00.
- Productos a peso (fruta, carne, pescado…): unidad = "kg", cantidad = kilos, precio_unitario = €/kg.
- Si hay un descuento o promoción ligado a un producto, réstalo de su importe y recalcula precio_unitario. No crees una línea aparte para el descuento.
- Las bolsas de plástico van como producto de la categoría "Otros".
- "nombre": nombre claro en español, con la primera letra en mayúscula, incluyendo formato o tamaño si aparece (p. ej. "Leche semidesnatada 1 L", "Ibuprofeno 600 mg 40 comprimidos"). Sin la marca blanca de la tienda salvo que sea importante.
- Si el producto coincide con uno de esta lista de productos ya conocidos, usa EXACTAMENTE ese nombre:
${nombresConocidos.length ? nombresConocidos.map((n) => "  · " + n).join("\n") : "  (todavía no hay productos guardados)"}
- Los precios usan punto decimal en el JSON (1.25, no 1,25).
- Si no se lee la fecha, usa la de hoy: ${new Date().toISOString().slice(0, 10)}.`;
}

// ---------------------------------------------------------
// Reduce la imagen a un máximo de 1600 px de lado y la convierte
// a JPEG. Devuelve el texto en "base64", que es como se envía.
// ---------------------------------------------------------
async function prepararImagen(archivo) {
  // createImageBitmap lee la foto y respeta la orientación del móvil
  const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const LADO_MAX = 1600;
  const escala = Math.min(1, LADO_MAX / Math.max(imagen.width, imagen.height));

  // Dibujamos la foto, más pequeña, en un "lienzo" invisible
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);

  // toDataURL devuelve "data:image/jpeg;base64,XXXX". Nos quedamos con XXXX.
  const dataUrl = lienzo.toDataURL("image/jpeg", 0.85);
  return dataUrl.split(",")[1];
}

// ---------------------------------------------------------
// Prepara un PDF: no hace falta reducirlo, Gemini lo lee tal cual.
// Solo lo pasamos a base64. Límite de seguridad: 15 MB.
// ---------------------------------------------------------
async function prepararPdf(archivo) {
  if (archivo.size > 15 * 1024 * 1024) throw new Error("El PDF pesa más de 15 MB.");
  const dataUrl = await new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result);
    lector.onerror = () => reject(lector.error);
    lector.readAsDataURL(archivo);
  });
  return dataUrl.split(",")[1];
}

// ¿Es un PDF? Miramos el tipo y, por si acaso, la extensión
export const esPdf = (archivo) =>
  archivo.type === "application/pdf" || archivo.name.toLowerCase().endsWith(".pdf");

// ---------------------------------------------------------
// Función principal: recibe el archivo (foto o PDF) y devuelve
// { tienda, fecha, total, lineas: [...] }
// ---------------------------------------------------------
// alEsperar(segundos, intento) es opcional: sirve para avisar en pantalla
// de que estamos esperando para reintentar.
// categorias: tu lista de categorías actual (Gemini solo puede elegir entre ellas).
export async function leerTicket(archivo, nombresConocidos, categorias, alEsperar = () => {}) {
  // Creamos los modelos con el esquema de tus categorías actuales
  const modelo = crearModelo(esquemaTicket(categorias));
  const modeloReserva = crearModelo(esquemaTicket(categorias), MODELO_RESERVA);

  // Según el tipo de archivo, lo preparamos de una forma u otra
  const pdf = esPdf(archivo);
  const base64 = pdf ? await prepararPdf(archivo) : await prepararImagen(archivo);
  const mimeType = pdf ? "application/pdf" : "image/jpeg";

  const peticion = [
    crearInstrucciones(nombresConocidos),
    { inlineData: { mimeType, data: base64 } },
  ];

  // Intentamos varias veces. A partir del tercer intento usamos el modelo de reserva.
  let resultado;
  for (let intento = 0; ; intento++) {
    try {
      const modeloAUsar = intento < 2 ? modelo : modeloReserva;
      resultado = await modeloAUsar.generateContent(peticion);
      break;                                   // ha ido bien: salimos del bucle
    } catch (error) {
      if (!esErrorTemporal(error)) throw error;           // error "de verdad": no reintentamos
      if (intento >= ESPERAS.length) {
        throw new Error("Gemini está saturado. Prueba de nuevo en unos minutos con «Reintentar».");
      }
      alEsperar(ESPERAS[intento], intento + 1);
      await dormir(ESPERAS[intento]);
    }
  }

  // La respuesta llega como texto JSON: la convertimos a objeto JavaScript
  const datos = JSON.parse(resultado.response.text());

  // Redondeamos a céntimos para evitar cosas como 1.2300000001
  const redondear = (n) => Math.round((Number(n) || 0) * 100) / 100;
  datos.total = redondear(datos.total);
  datos.lineas = (datos.lineas || []).map((l) => ({
    ...l,
    cantidad: Math.round((Number(l.cantidad) || 1) * 1000) / 1000,
    precio_unitario: redondear(l.precio_unitario),
    importe: redondear(l.importe),
  }));
  return datos;
}
