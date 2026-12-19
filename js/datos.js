// =========================================================
// BASE DE DATOS (Firestore)
//
// Cómo se guardan los datos:
//   usuarios/{tuId}/tickets/{idTicket}
//       tienda, fecha, total, creado,
//       lineas: [ { nombre, categoria, cantidad, unidad,
//                   precio_unitario, importe, texto_ticket } ]
//
// Solo guardamos tickets. Los productos, los históricos de precios
// y los resúmenes se calculan a partir de ellos (ver calculos.js).
// Así, si borras o corriges un ticket, todo lo demás se actualiza solo.
// =========================================================
import { db } from "./firebase.js";
import {
  collection, doc, addDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp,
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
