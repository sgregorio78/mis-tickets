// =========================================================
// BASE DE DATOS (Firestore)
//
// Cómo se guardan los datos:
//   usuarios/{tuId}/tickets/{idTicket}
//       tienda, fecha, total, creado,
//       lineas: [ { nombre, categoria, cantidad, unidad,
//                   precio_unitario, importe, texto_ticket } ]
//   usuarios/{tuId}/ajustes/categorias
//       lista: [ "Fruta y verdura", "Lácteos y huevos", ... ]
//
// Solo guardamos tickets. Los productos, los históricos de precios
// y los resúmenes se calculan a partir de ellos (ver calculos.js).
// Así, si borras o corriges un ticket, todo lo demás se actualiza solo.
// =========================================================
import { db } from "./firebase.js";
import {
  collection, doc, addDoc, deleteDoc, setDoc, onSnapshot, query, orderBy, serverTimestamp, writeBatch,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// Devuelve la "carpeta" de tickets de un usuario
function coleccionTickets(uid) {
  return collection(db, "usuarios", uid, "tickets");
}

// Se queda "escuchando" los tickets: cada vez que cambian (añades o
// borras uno), llama a alCambiar con la lista completa y actualizada.
export function escucharTickets(uid, alCambiar, alFallar) {
  const consulta = query(coleccionTickets(uid), orderBy("fecha", "desc"));
  return onSnapshot(
    consulta,
    (resultado) => alCambiar(resultado.docs.map((d) => ({ id: d.id, ...d.data() }))),
    alFallar,
  );
}

// Guarda un ticket nuevo
export function guardarTicket(uid, ticket) {
  return addDoc(coleccionTickets(uid), { ...ticket, creado: serverTimestamp() });
}

// Borra un ticket
export function borrarTicket(uid, idTicket) {
  return deleteDoc(doc(db, "usuarios", uid, "tickets", idTicket));
}

// Cambia las líneas de varios tickets a la vez.
// cambios = [ { id: "idTicket", lineas: [...] }, ... ]
// Usamos "lotes" (batch): o se guardan todos los cambios o ninguno.
// Firestore admite como mucho 500 operaciones por lote, así que los partimos.
export async function actualizarLineasDeTickets(uid, cambios) {
  for (let i = 0; i < cambios.length; i += 400) {
    const lote = writeBatch(db);
    for (const c of cambios.slice(i, i + 400)) {
      lote.update(doc(db, "usuarios", uid, "tickets", c.id), { lineas: c.lineas });
    }
    await lote.commit();
  }
}

// ---------- Categorías ----------
function docCategorias(uid) {
  return doc(db, "usuarios", uid, "ajustes", "categorias");
}

// Escucha tu lista de categorías. Si aún no la has guardado nunca,
// alCambiar recibe null (y la app usa la lista por defecto de config.js).
export function escucharCategorias(uid, alCambiar) {
  return onSnapshot(docCategorias(uid), (d) => alCambiar(d.exists() ? d.data().lista : null));
}

export function guardarCategorias(uid, lista) {
  return setDoc(docCategorias(uid), { lista });
}
