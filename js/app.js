// =========================================================
// APP PRINCIPAL
// Conecta la pantalla (index.html) con el login, el escáner,
// la base de datos y los cálculos.
// =========================================================
import { auth } from "./firebase.js";
import {
  signInWithEmailAndPassword, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { leerTicket, esPdf } from "./escaner.js";
import {
  escucharTickets, guardarTicket, borrarTicket,
  actualizarLineasDeTickets, escucharCategorias, guardarCategorias,
} from "./datos.js";
import { CATEGORIAS } from "./config.js";
import {
  euros, fechaBonita, mesBonito, productosDesdeTickets, gastoPorMes, gastoAgrupado,
  claveProducto, listaTiendas, productosPorTienda,
} from "./calculos.js";

// Atajo para buscar elementos por id: $("login-email")
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------
// crear(): fabrica elementos HTML de forma segura.
// Usamos textContent (nunca innerHTML con datos), así si un ticket
// trae texto raro no se puede "colar" código en la página.
//   crear("li", { className: "x" }, "hola", otroElemento)
// ---------------------------------------------------------
function crear(etiqueta, propiedades = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(propiedades)) {
    if (clave.startsWith("on")) el.addEventListener(clave.slice(2), valor);   // onclick -> evento click
    else if (clave in el && clave !== "list") el[clave] = valor;   // "list" solo se puede poner como atributo
    else el.setAttribute(clave, valor);
  }
  for (const h of hijos.flat()) {
    if (h == null) continue;
    el.append(h instanceof Node ? h : document.createTextNode(String(h)));
  }
  return el;
}

// Estado de la app: los datos que tenemos cargados en memoria
const estado = {
  usuario: null,        // el usuario con sesión iniciada
  tickets: [],          // todos sus tickets
  productos: [],        // calculados a partir de los tickets
  categorias: [...CATEGORIAS],  // tu lista de categorías (al principio, la de config.js)
  dejarDeEscuchar: [],  // funciones para cortar las escuchas al salir
};

// Tus categorías + cualquier categoría que aparezca en algún ticket y ya
// no esté en la lista (así nunca "desaparece" nada de los desplegables).
function todasLasCategorias() {
  const usadas = estado.tickets.flatMap((t) => (t.lineas || []).map((l) => l.categoria));
  return [...new Set([...estado.categorias, ...usadas.filter(Boolean)])];
}

// =========================================================
// 1. LOGIN
// =========================================================
$("form-login").addEventListener("submit", async (evento) => {
  evento.preventDefault();   // evita que el formulario recargue la página
  $("login-error").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("login-email").value.trim(), $("login-password").value);
  } catch (error) {
    console.error(error);
    $("login-error").textContent = mensajeErrorLogin(error.code);
  }
});

// Traduce el código de error de Firebase a un mensaje que se entienda.
// Si el email o la contraseña fallan, el mensaje es genérico a propósito:
// así no damos pistas a nadie de si un email existe.
function mensajeErrorLogin(codigo) {
  const mensajes = {
    "auth/invalid-credential": "Email o contraseña incorrectos.",
    "auth/wrong-password": "Email o contraseña incorrectos.",
    "auth/user-not-found": "Email o contraseña incorrectos.",
    "auth/invalid-email": "El email no tiene un formato válido.",
    "auth/too-many-requests": "Demasiados intentos fallidos. Espera unos minutos y vuelve a probar.",
    "auth/network-request-failed": "Sin conexión a internet.",
    "auth/user-disabled": "Este usuario está desactivado en Firebase.",
    "auth/unauthorized-domain": "Este dominio no está autorizado en Firebase (Authentication › Configuración › Dominios autorizados).",
    "auth/api-key-not-valid": "La configuración de Firebase no es válida: revisa js/config.js.",
    "auth/invalid-api-key": "La configuración de Firebase no es válida: revisa js/config.js.",
  };
  return mensajes[codigo] || `No se pudo iniciar sesión (${codigo || "error desconocido"}).`;
}

$("boton-salir").addEventListener("click", () => signOut(auth));

// Firebase nos avisa cada vez que se inicia o se cierra sesión
onAuthStateChanged(auth, (usuario) => {
  $("pantalla-carga").classList.add("oculto");
  estado.usuario = usuario;

  if (usuario) {
    $("pantalla-login").classList.add("oculto");
    $("pantalla-app").classList.remove("oculto");
    // Empezamos a escuchar sus tickets y sus categorías
    estado.dejarDeEscuchar = [
      escucharTickets(
        usuario.uid,
        (tickets) => {
          estado.tickets = tickets;
          estado.productos = productosDesdeTickets(tickets);
          pintarTodo();
        },
        (error) => alert("No se pudieron cargar los datos: " + error.message),
      ),
      escucharCategorias(usuario.uid, (lista) => {
        estado.categorias = lista || [...CATEGORIAS];
        pintarTodo();
      }),
    ];
  } else {
    // Sin sesión: borramos todo lo que hubiera en memoria y en pantalla
    estado.dejarDeEscuchar.forEach((dejar) => dejar());
    estado.dejarDeEscuchar = [];
    estado.tickets = [];
    estado.productos = [];
    $("form-login").reset();
    $("pantalla-app").classList.add("oculto");
    $("pantalla-login").classList.remove("oculto");
  }
});

// =========================================================
// 2. PESTAÑAS
// =========================================================
document.querySelectorAll(".pestanas button").forEach((boton) => {
  boton.addEventListener("click", () => {
    document.querySelectorAll(".pestanas button").forEach((b) => b.classList.remove("activa"));
    document.querySelectorAll(".vista").forEach((v) => v.classList.add("oculto"));
    boton.classList.add("activa");
    $(boton.dataset.vista).classList.remove("oculto");
  });
});

// =========================================================
// 3. ESCANEAR UN TICKET
// =========================================================
$("input-camara").addEventListener("change", (e) => anadirArchivos(e.target));
$("input-galeria").addEventListener("change", (e) => anadirArchivos(e.target));

// ---------------------------------------------------------
// Varios archivos a la vez: funciona como una "cola".
//  - pendientes: archivos que aún no ha leído Gemini
//  - leidos: tickets ya leídos, esperando a que los revises
//  - actual: el ticket que tienes en pantalla revisando
// Gemini lee los archivos de uno en uno (para no pasarnos del
// límite gratuito) y, en cuanto el primero está listo, ya puedes
// revisarlo mientras se leen los demás.
// ---------------------------------------------------------
const lote = {
  pendientes: [],
  leidos: [],
  actual: null,
  leyendo: false,
  enCurso: null,         // archivo que está leyendo Gemini ahora mismo
  esperando: "",         // mensaje mientras esperamos para reintentar
  total: 0, guardados: 0, descartados: 0, fallidos: [],
};

function anadirArchivos(input) {
  const archivos = [...input.files];
  input.value = "";             // permite volver a elegir los mismos archivos
  if (!archivos.length) return;

  // Si no había nada en marcha, empezamos un lote nuevo con contadores a cero
  if (!lote.actual && !lote.leyendo && !lote.leidos.length) {
    Object.assign(lote, { total: 0, guardados: 0, descartados: 0, fallidos: [] });
  }
  lote.pendientes.push(...archivos);
  lote.total += archivos.length;
  pintarEstadoLote();
  if (!lote.leyendo) leerPendientes();
}

// Lee los archivos pendientes uno a uno
async function leerPendientes() {
  lote.leyendo = true;
  while (lote.pendientes.length) {
    const archivo = lote.pendientes.shift();
    lote.enCurso = archivo;
    pintarEstadoLote();
    try {
      const nombresConocidos = estado.productos.map((p) => p.nombre);
      const datos = await leerTicket(archivo, nombresConocidos, todasLasCategorias(), (segundos, intento) => {
        lote.esperando = `Gemini está saturado. Reintento ${intento} dentro de ${segundos} s…`;
        pintarEstadoLote();
      });
      lote.leidos.push({ archivo, datos });
    } catch (error) {
      console.error(error);
      lote.fallidos.push({ archivo, motivo: error.message });
    }
    lote.esperando = "";
    lote.enCurso = null;
    siguienteTicket();          // si no estabas revisando nada, te enseña este
    // Pequeña pausa entre archivos para no saturar la capa gratuita de Gemini
    if (lote.pendientes.length) await new Promise((r) => setTimeout(r, 2000));
  }
  lote.leyendo = false;
  pintarEstadoLote();
  siguienteTicket();
}

// Reintentar: vuelve a poner en la cola los archivos que fallaron
$("boton-reintentar").addEventListener("click", () => {
  const archivos = lote.fallidos.map((f) => f.archivo);
  lote.fallidos = [];
  lote.pendientes.push(...archivos);
  pintarEstadoLote();
  if (!lote.leyendo) leerPendientes();
});

// Pone en pantalla el siguiente ticket leído, si no hay otro abierto
function siguienteTicket() {
  if (lote.actual) return;
  lote.actual = lote.leidos.shift() || null;
  if (lote.actual) {
    mostrarRevision(lote.actual.datos, lote.actual.archivo);
  } else {
    ocultarRevision();
  }
  pintarEstadoLote();
}

// Texto de progreso: "Leyendo 3 de 5… · Guardados: 1 · ..."
function pintarEstadoLote() {
  const partes = [];
  const yaProcesados = lote.total - lote.pendientes.length - (lote.enCurso ? 1 : 0);
  if (lote.enCurso) partes.push(`⏳ Leyendo ${yaProcesados + 1} de ${lote.total} con Gemini…`);
  if (lote.esperando) partes.push(lote.esperando);
  if (lote.guardados) partes.push(`💾 Guardados: ${lote.guardados}`);
  if (lote.descartados) partes.push(`🗑️ Descartados: ${lote.descartados}`);
  if (lote.leidos.length) partes.push(`📋 Esperando revisión: ${lote.leidos.length}`);
  $("estado-escaneo").textContent = partes.join(" · ");
  $("estado-fallidos").replaceChildren(...lote.fallidos.map((f) =>
    crear("li", {}, `❌ No se pudo leer: ${f.archivo.name} (${f.motivo})`)));
  // Botón para volver a intentar los que fallaron (solo si hay alguno y no estamos leyendo)
  $("boton-reintentar").classList.toggle("oculto", !lote.fallidos.length || lote.leyendo);

  // Título del formulario: "Ticket 2 de 5 · ticket-lidl.pdf"
  if (lote.actual) {
    const numero = lote.guardados + lote.descartados + lote.fallidos.length + 1;
    $("rev-titulo").textContent = `Revisa antes de guardar · ticket ${numero} de ${lote.total}`;
    $("rev-archivo").textContent = lote.actual.archivo.name;
  }
}

// ---------- Formulario de revisión ----------
function mostrarRevision(datos, archivo) {
  // Vista previa de la foto (de los PDF no hay vista previa)
  const vistaPrevia = $("vista-previa");
  if (vistaPrevia.src) URL.revokeObjectURL(vistaPrevia.src);   // libera la memoria de la foto anterior
  if (esPdf(archivo)) {
    vistaPrevia.removeAttribute("src");
    vistaPrevia.classList.add("oculto");
  } else {
    vistaPrevia.src = URL.createObjectURL(archivo);
    vistaPrevia.classList.remove("oculto");
  }

  // ¿Ya tienes guardado un ticket con la misma fecha y el mismo total?
  const repetido = estado.tickets.find((t) => t.fecha === datos.fecha && Math.abs((t.total || 0) - (datos.total || 0)) < 0.01);
  $("rev-aviso-duplicado").textContent = repetido
    ? `⚠️ Ya tienes un ticket de ${repetido.tienda} del ${fechaBonita(repetido.fecha)} por ${euros(repetido.total)}. ¿Es el mismo? Si es así, descártalo.`
    : "";

  $("rev-tienda").value = datos.tienda || "";
  $("rev-fecha").value = datos.fecha || new Date().toISOString().slice(0, 10);
  $("rev-total").value = datos.total ?? "";
  // Si el producto ya lo tienes guardado, usamos la categoría que tú le diste
  // (puede que la hayas corregido antes y Gemini no lo sepa).
  lote.cambiosCategoria = new Map();
  const lineas = datos.lineas.map((l) => {
    const conocido = buscarProducto(l.nombre);
    return conocido ? { ...l, categoria: conocido.categoria } : l;
  });
  $("rev-lineas").replaceChildren(...lineas.map(crearFilaLinea));
  actualizarDatalistProductos();
  comprobarTotal();
  $("form-revision").classList.remove("oculto");
  $("form-revision").scrollIntoView({ behavior: "smooth" });
}

function ocultarRevision() {
  $("form-revision").classList.add("oculto");
  $("rev-lineas").replaceChildren();
  $("vista-previa").classList.add("oculto");
}

// Busca un producto ya guardado por su nombre (sin importar mayúsculas ni tildes)
function buscarProducto(nombre) {
  const clave = claveProducto(nombre);
  return estado.productos.find((p) => p.clave === clave);
}

// Cuántos tickets (sin contar el que estás revisando) tienen este producto
// con una categoría distinta de "categoria"
function ticketsConOtraCategoria(nombre, categoria) {
  const clave = claveProducto(nombre);
  return estado.tickets.filter((t) =>
    (t.lineas || []).some((l) => claveProducto(l.nombre) === clave && l.categoria !== categoria));
}

// Cambia la categoría de un producto en todos los tickets donde aparece
async function cambiarCategoriaProducto(nombre, nuevaCategoria) {
  const clave = claveProducto(nombre);
  const cambios = ticketsConOtraCategoria(nombre, nuevaCategoria).map((t) => ({
    id: t.id,
    lineas: t.lineas.map((l) => (claveProducto(l.nombre) === clave ? { ...l, categoria: nuevaCategoria } : l)),
  }));
  await actualizarLineasDeTickets(estado.usuario.uid, cambios);
  return cambios.length;
}

// Lista de sugerencias para el campo "Producto" (los que ya conoces)
function actualizarDatalistProductos() {
  let lista = $("productos-conocidos");
  if (!lista) {
    lista = crear("datalist", { id: "productos-conocidos" });
    document.body.append(lista);
  }
  lista.replaceChildren(...estado.productos.map((p) => crear("option", { value: p.nombre })));
}

// Crea una fila editable de la tabla para una línea del ticket
function crearFilaLinea(linea = {}) {
  const num = (clase, valor, paso) =>
    crear("input", { type: "number", step: paso, min: "0", className: clase, value: valor ?? "" });

  const nombre = crear("input", { type: "text", value: linea.nombre || "", required: true, list: "productos-conocidos" });
  const categoria = selectorCategorias(linea.categoria);

  // Al cambiar la categoría: si el producto está en otros tickets con otra
  // categoría, preguntamos si quieres cambiarla también allí.
  // El cambio se aplica al pulsar "Guardar ticket" (si descartas, no se hace nada).
  categoria.addEventListener("change", () => {
    const otros = ticketsConOtraCategoria(nombre.value, categoria.value);
    const clave = claveProducto(nombre.value);
    if (!otros.length) return;
    const pregunta = `"${nombre.value}" aparece en ${otros.length} ticket(s) más con otra categoría. ` +
      `¿Quieres cambiarla también allí a "${categoria.value}"?\n\n(Se aplicará al guardar este ticket.)`;
    if (confirm(pregunta)) lote.cambiosCategoria.set(clave, { nombre: nombre.value, categoria: categoria.value });
    else lote.cambiosCategoria.delete(clave);
  });
  const cantidad = num("cantidad", linea.cantidad ?? 1, "0.001");
  const unidad = crear("select", { className: "unidad" },
    ["ud", "kg", "l"].map((u) => crear("option", { value: u, selected: u === (linea.unidad || "ud") }, u)));
  const precio = num("precio", linea.precio_unitario, "0.01");
  const importe = num("importe", linea.importe, "0.01");

  // Si cambias cantidad o precio, recalculamos el importe (y al revés)
  const redondear = (n) => Math.round(n * 100) / 100;
  cantidad.addEventListener("input", () => { importe.value = redondear(cantidad.value * precio.value); comprobarTotal(); });
  precio.addEventListener("input", () => { importe.value = redondear(cantidad.value * precio.value); comprobarTotal(); });
  importe.addEventListener("input", () => {
    if (Number(cantidad.value) > 0) precio.value = redondear(importe.value / cantidad.value);
    comprobarTotal();
  });

  const fila = crear("tr", {},
    crear("td", { className: "col-producto" }, nombre,
      linea.texto_ticket ? crear("span", { className: "texto-original" }, "Ticket: " + linea.texto_ticket) : null),
    crear("td", { className: "col-categoria" }, categoria),
    crear("td", { className: "col-num" }, cantidad),
    crear("td", { className: "col-unidad" }, unidad),
    crear("td", { className: "col-num" }, precio),
    crear("td", { className: "col-num" }, importe),
    crear("td", {}, crear("button", {
      type: "button", className: "boton-borrar", title: "Quitar línea",
      onclick: () => { fila.remove(); comprobarTotal(); },
    }, "✕")),
  );
  // Guardamos el texto original del ticket en la propia fila
  fila.dataset.textoTicket = linea.texto_ticket || "";
  return fila;
}

// Desplegable con todas las categorías, con "elegida" ya seleccionada
function selectorCategorias(elegida) {
  const opciones = todasLasCategorias();
  if (elegida && !opciones.includes(elegida)) opciones.push(elegida);
  return crear("select", {}, opciones.map((c) => crear("option", { value: c, selected: c === elegida }, c)));
}

$("boton-anadir-linea").addEventListener("click", () => {
  $("rev-lineas").append(crearFilaLinea({ categoria: "Otros" }));
});

// Descartar: pasa al siguiente ticket sin guardar este
$("boton-descartar").addEventListener("click", () => {
  lote.descartados++;
  lote.actual = null;
  siguienteTicket();
});
$("rev-total").addEventListener("input", comprobarTotal);

// Lee las filas de la tabla y las convierte en datos
function leerLineasFormulario() {
  return [...$("rev-lineas").querySelectorAll("tr")].map((fila) => {
    const [nombre, categoria, cantidad, unidad, precio, importe] = fila.querySelectorAll("input, select");
    return {
      nombre: nombre.value.trim(),
      categoria: categoria.value,
      cantidad: Number(cantidad.value) || 0,
      unidad: unidad.value,
      precio_unitario: Number(precio.value) || 0,
      importe: Number(importe.value) || 0,
      texto_ticket: fila.dataset.textoTicket || "",
    };
  });
}

// Avisa si la suma de líneas no cuadra con el total del ticket
function comprobarTotal() {
  const suma = leerLineasFormulario().reduce((s, l) => s + l.importe, 0);
  const total = Number($("rev-total").value) || 0;
  const diferencia = Math.round((total - suma) * 100) / 100;
  $("rev-aviso-total").textContent = Math.abs(diferencia) > 0.02
    ? `⚠️ La suma de las líneas (${euros(suma)}) no cuadra con el total (${euros(total)}). Diferencia: ${euros(diferencia)}.`
    : "";
}

// Guardar
$("form-revision").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const boton = evento.submitter;
  boton.disabled = true;
  try {
    const lineas = leerLineasFormulario().filter((l) => l.nombre);
    if (!lineas.length) throw new Error("El ticket no tiene ninguna línea.");
    await guardarTicket(estado.usuario.uid, {
      tienda: $("rev-tienda").value.trim(),
      fecha: $("rev-fecha").value,
      total: Number($("rev-total").value) || 0,
      lineas,
    });
    // Cambios de categoría en otros tickets que aceptaste durante la revisión
    for (const { nombre, categoria } of lote.cambiosCategoria?.values() || []) {
      await cambiarCategoriaProducto(nombre, categoria);
    }
    // Guardado: pasamos al siguiente ticket de la cola (si lo hay)
    lote.guardados++;
    lote.actual = null;
    siguienteTicket();
  } catch (error) {
    alert("No se pudo guardar: " + error.message);
  } finally {
    boton.disabled = false;
  }
});

// =========================================================
// 4. PINTAR LISTAS Y RESUMEN
// =========================================================
function pintarTodo() {
  pintarTickets();
  pintarProductos();
  pintarResumen();
}

// ---------- Tickets ----------
function pintarTickets() {
  const lista = $("lista-tickets");
  if (!estado.tickets.length) {
    lista.replaceChildren(crear("li", {}, "Todavía no hay tickets. Escanea el primero en la pestaña 📷."));
    return;
  }
  lista.replaceChildren(...estado.tickets.map((t) =>
    crear("li", { onclick: () => abrirTicket(t) },
      crear("span", {}, t.tienda, crear("span", { className: "secundario" },
        `${fechaBonita(t.fecha)} · ${t.lineas.length} productos`)),
      crear("span", { className: "importe" }, euros(t.total)),
    ),
  ));
}

function abrirTicket(t) {
  const tabla = crear("table", {},
    crear("thead", {}, crear("tr", {},
      crear("th", {}, "Producto"), crear("th", { className: "numero" }, "Cant."),
      crear("th", { className: "numero" }, "€/ud"), crear("th", { className: "numero" }, "Importe"))),
    crear("tbody", {}, t.lineas.map((l) => crear("tr", {},
      crear("td", {}, l.nombre),
      crear("td", { className: "numero" }, `${l.cantidad} ${l.unidad}`),
      crear("td", { className: "numero" }, euros(l.precio_unitario)),
      crear("td", { className: "numero" }, euros(l.importe))))),
  );
  const botonBorrar = crear("button", {
    className: "boton-secundario",
    onclick: async () => {
      if (!confirm("¿Seguro que quieres borrar este ticket?")) return;
      await borrarTicket(estado.usuario.uid, t.id);
      $("dialogo").close();
    },
  }, "🗑️ Borrar ticket");

  abrirDialogo(
    crear("h2", {}, `${t.tienda} · ${fechaBonita(t.fecha)}`),
    crear("p", {}, crear("strong", {}, "Total: " + euros(t.total))),
    crear("div", { className: "tabla-scroll" }, tabla),
    crear("div", { className: "fila-botones" }, botonBorrar),
  );
}

// ---------- Productos ----------
$("buscar-producto").addEventListener("input", pintarProductos);
$("orden-productos").addEventListener("change", pintarProductos);
$("boton-categorias").addEventListener("click", abrirGestorCategorias);

function pintarProductos() {
  const texto = claveProducto($("buscar-producto").value);
  const orden = $("orden-productos").value;
  const filtrados = estado.productos.filter((p) => p.clave.includes(texto));
  if (!filtrados.length) {
    $("lista-productos").replaceChildren(crear("li", {}, "No hay productos."));
    return;
  }
  const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, "es");

  // Una fila de producto. precio/fecha se pueden indicar (al agrupar por tienda,
  // se enseña el último precio EN ESA tienda).
  // (En ese caso no enseñamos la flecha de subida/bajada, que es del precio general.)
  const filaProducto = (p, precio = p.ultimoPrecio, detalle = null, conFlecha = true) =>
    crear("li", { onclick: () => abrirProducto(p) },
      crear("span", {}, p.nombre, crear("span", { className: "secundario" },
        detalle ?? `${p.categoria} · ${p.compras.length} compras · último en ${p.ultimaTienda}`)),
      crear("span", { className: "importe" },
        `${euros(precio)}/${p.unidad} `, conFlecha ? flechaVariacion(p.variacion) : null));

  // Cabecera de un grupo: nombre y número de productos
  const cabecera = (titulo, n, total) =>
    crear("li", { className: "grupo" },
      crear("span", {}, titulo),
      crear("span", { className: "secundario" }, `${n} productos · ${euros(total)}`));

  let filas = [];
  if (orden === "categoria") {
    // Agrupamos por categoría, en el orden de tu lista de categorías
    const ordenCategorias = todasLasCategorias();
    const grupos = new Map();
    for (const p of filtrados) {
      if (!grupos.has(p.categoria)) grupos.set(p.categoria, []);
      grupos.get(p.categoria).push(p);
    }
    for (const cat of [...grupos.keys()].sort((x, y) => ordenCategorias.indexOf(x) - ordenCategorias.indexOf(y))) {
      const productos = grupos.get(cat).sort(porNombre);
      filas.push(cabecera(cat, productos.length, productos.reduce((s, p) => s + p.gastoTotal, 0)));
      filas.push(...productos.map((p) => filaProducto(p, p.ultimoPrecio,
        `${p.compras.length} compras · último en ${p.ultimaTienda}`)));
    }
  } else if (orden === "tienda") {
    // Agrupamos por tienda: un producto sale en cada tienda donde lo has comprado
    for (const grupo of productosPorTienda(filtrados)) {
      const items = grupo.productos.sort((a, b) => porNombre(a.producto, b.producto));
      const total = items.reduce((s, i) => s + i.producto.compras
        .filter((c) => claveProducto(c.tienda) === claveProducto(grupo.tienda))
        .reduce((t, c) => t + c.importe, 0), 0);
      filas.push(cabecera(grupo.tienda, items.length, total));
      filas.push(...items.map((i) => filaProducto(i.producto, i.ultimoPrecio,
        `${i.producto.categoria} · último aquí el ${fechaBonita(i.ultimaFecha)}`, false)));
    }
  } else {
    filas = [...filtrados].sort(porNombre).map((p) => filaProducto(p));
  }
  $("lista-productos").replaceChildren(...filas);
}

// Pequeña etiqueta con la subida o bajada de precio
function flechaVariacion(variacion) {
  if (Math.abs(variacion) < 0.5) return null;
  const sube = variacion > 0;
  return crear("span", { className: sube ? "sube" : "baja" },
    `${sube ? "▲" : "▼"} ${Math.abs(variacion).toFixed(0)}%`);
}

function abrirProducto(p) {
  // Cambiar la categoría del producto en todos sus tickets
  const selector = selectorCategorias(p.categoria);
  const botonCambiar = crear("button", {
    type: "button",
    className: "boton-principal",
    onclick: async () => {
      const nueva = selector.value;
      const n = ticketsConOtraCategoria(p.nombre, nueva).length;
      if (!n) return alert(`"${p.nombre}" ya está en "${nueva}" en todos sus tickets.`);
      if (!confirm(`Se cambiará "${p.nombre}" a "${nueva}" en ${n} ticket(s). ¿Seguro?`)) return;
      botonCambiar.disabled = true;
      try {
        await cambiarCategoriaProducto(p.nombre, nueva);
        $("dialogo").close();
      } catch (error) {
        alert("No se pudo cambiar: " + error.message);
        botonCambiar.disabled = false;
      }
    },
  }, "Cambiar en todos los tickets");

  abrirDialogo(
    crear("h2", {}, p.nombre),
    crear("div", { className: "fila-categoria" },
      crear("label", {}, "Categoría", selector), botonCambiar),
    crear("p", {},
      `Último: ${euros(p.ultimoPrecio)}/${p.unidad} (${p.ultimaTienda}, ${fechaBonita(p.ultimaFecha)})`, crear("br"),
      `Más barato: ${euros(p.minimo)}/${p.unidad} en ${p.tiendaMasBarata} · Más caro: ${euros(p.maximo)}/${p.unidad}`, crear("br"),
      `Gastado en total: ${euros(p.gastoTotal)} en ${p.compras.length} compras`),
    graficoPrecios(p.compras),
    crear("div", { className: "tabla-scroll" }, crear("table", {},
      crear("thead", {}, crear("tr", {},
        crear("th", {}, "Fecha"), crear("th", {}, "Tienda"),
        crear("th", { className: "numero" }, "Cant."), crear("th", { className: "numero" }, "Precio"))),
      crear("tbody", {}, [...p.compras].reverse().map((c) => crear("tr", {},
        crear("td", {}, fechaBonita(c.fecha)), crear("td", {}, c.tienda),
        crear("td", { className: "numero" }, `${c.cantidad} ${c.unidad}`),
        crear("td", { className: "numero" }, euros(c.precio))))),
    )),
  );
}

// Gráfico de línea sencillo en SVG con la evolución del precio
function graficoPrecios(compras) {
  if (compras.length < 2) return crear("p", { className: "ayuda" }, "Con dos compras o más verás aquí cómo evoluciona el precio.");
  const NS = "http://www.w3.org/2000/svg";
  const svg = (etiqueta, attrs = {}) => {
    const el = document.createElementNS(NS, etiqueta);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const ancho = 560, alto = 240, margen = { izq: 84, der: 14, arr: 16, aba: 34 };
  const precios = compras.map((c) => c.precio);
  let min = Math.min(...precios), max = Math.max(...precios);
  if (min === max) { min -= 0.5; max += 0.5; }                 // evita dividir entre 0
  const x = (i) => margen.izq + (i / (compras.length - 1)) * (ancho - margen.izq - margen.der);
  const y = (v) => margen.arr + (1 - (v - min) / (max - min)) * (alto - margen.arr - margen.aba);

  const grafico = svg("svg", { viewBox: `0 0 ${ancho} ${alto}`, class: "grafico", role: "img", "aria-label": "Evolución del precio" });
  grafico.append(svg("line", { x1: margen.izq, x2: ancho - margen.der, y1: alto - margen.aba, y2: alto - margen.aba, class: "eje" }));
  for (const v of [min, max]) {
    const etiqueta = svg("text", { x: margen.izq - 6, y: y(v) + 6, "text-anchor": "end" });
    etiqueta.textContent = euros(v);
    grafico.append(etiqueta);
  }
  grafico.append(svg("polyline", { class: "linea", points: compras.map((c, i) => `${x(i)},${y(c.precio)}`).join(" ") }));
  compras.forEach((c, i) => {
    const punto = svg("circle", { cx: x(i), cy: y(c.precio), r: 6, class: "punto" });
    const tooltip = svg("title");
    tooltip.textContent = `${fechaBonita(c.fecha)} · ${c.tienda} · ${euros(c.precio)}`;
    punto.append(tooltip);
    grafico.append(punto);
  });
  for (const [i, alineacion] of [[0, "start"], [compras.length - 1, "end"]]) {
    const etiqueta = svg("text", { x: x(i), y: alto - 6, "text-anchor": alineacion });
    etiqueta.textContent = fechaBonita(compras[i].fecha);
    grafico.append(etiqueta);
  }
  return grafico;
}

// ---------- Resumen ----------
$("resumen-selector-mes").addEventListener("change", pintarResumenMes);
$("resumen-filtro-meses").addEventListener("change", pintarGastoPorMes);

// "Gasto por mes" con filtro opcional por tienda o categoría
function pintarGastoPorMes() {
  const selector = $("resumen-filtro-meses");
  const elegido = selector.value;
  // Rellenamos el desplegable: Todo / Tiendas / Categorías
  const grupo = (titulo, tipo, valores) =>
    crear("optgroup", { label: titulo }, valores.map((v) =>
      crear("option", { value: `${tipo}:${v}`, selected: `${tipo}:${v}` === elegido }, v)));
  const usadas = todasLasCategorias().filter((c) => estado.tickets.some((t) => t.lineas?.some((l) => l.categoria === c)));
  selector.replaceChildren(
    crear("option", { value: "" }, "Todo"),
    grupo("Tiendas", "tienda", listaTiendas(estado.tickets)),
    grupo("Categorías", "categoria", usadas));
  if ([...selector.options].some((o) => o.value === elegido)) selector.value = elegido;

  // "tienda:Mercadona" -> { tipo: "tienda", valor: "Mercadona" }
  const [tipo, ...resto] = selector.value.split(":");
  const filtro = selector.value ? { tipo, valor: resto.join(":") } : null;
  const meses = gastoPorMes(estado.tickets, filtro);
  $("resumen-meses").replaceChildren(...barras(meses.map(([m, v]) => [mesBonito(m), v])));
}

function pintarResumen() {
  pintarGastoPorMes();
  const meses = gastoPorMes(estado.tickets);

  // Rellenamos el selector de mes, conservando el que estaba elegido
  const selector = $("resumen-selector-mes");
  // Si no habías elegido ninguno, o era el más reciente, se muestra el más reciente
  const elegido = selector.value && selector.value !== selector.options[0]?.value ? selector.value : meses[0]?.[0];
  selector.replaceChildren(...meses.map(([m]) => crear("option", { value: m, selected: m === elegido }, mesBonito(m))));
  pintarResumenMes();

  // Productos con más subida (al menos 2 compras)
  const subidas = estado.productos
    .filter((p) => p.compras.length >= 2 && p.variacion > 0.5)
    .sort((a, b) => b.variacion - a.variacion)
    .slice(0, 10);
  $("resumen-subidas").replaceChildren(...(subidas.length
    ? subidas.map((p) => crear("div", { className: "barra-fila" },
        crear("span", {}, p.nombre),
        crear("span", { className: "ayuda" }, `${euros(p.compras[0].precio)} → ${euros(p.ultimoPrecio)}`),
        crear("span", { className: "valor sube" }, `+${p.variacion.toFixed(1)}%`)))
    : [crear("p", { className: "ayuda" }, "Aún no hay subidas que mostrar.")]));
}

function pintarResumenMes() {
  const mes = $("resumen-selector-mes").value;
  if (!mes) return;
  $("resumen-categorias").replaceChildren(...barras(gastoAgrupado(estado.tickets, mes, "categoria")));
  $("resumen-tiendas").replaceChildren(...barras(gastoAgrupado(estado.tickets, mes, "tienda")));
}

// Dibuja barras horizontales: [ [etiqueta, valor], ... ]
function barras(filas) {
  if (!filas.length) return [crear("p", { className: "ayuda" }, "Sin datos todavía.")];
  const maximo = Math.max(...filas.map(([, v]) => v)) || 1;
  return filas.map(([etiqueta, valor]) =>
    crear("div", { className: "barra-fila" },
      crear("span", {}, etiqueta),
      crear("div", { className: "barra-fondo" }, crear("div", { className: "barra", style: `width:${(valor / maximo) * 100}%` })),
      crear("span", { className: "valor" }, euros(valor))));
}

// ---------- Gestor de categorías ----------
// Añadir, renombrar y borrar categorías. Los cambios se guardan en Firebase
// y, al renombrar o borrar, se actualizan todos los tickets afectados.
function abrirGestorCategorias() {
  const uid = estado.usuario.uid;
  const lista = todasLasCategorias();

  // Cuántas líneas de ticket usan cada categoría
  const usos = {};
  for (const t of estado.tickets) for (const l of t.lineas || []) usos[l.categoria] = (usos[l.categoria] || 0) + 1;

  // Cambia "vieja" por "nueva" en todas las líneas de todos los tickets
  async function moverLineas(vieja, nueva) {
    const cambios = estado.tickets
      .filter((t) => (t.lineas || []).some((l) => l.categoria === vieja))
      .map((t) => ({ id: t.id, lineas: t.lineas.map((l) => (l.categoria === vieja ? { ...l, categoria: nueva } : l)) }));
    await actualizarLineasDeTickets(uid, cambios);
  }

  async function guardar(nuevaLista, accion) {
    try {
      await accion?.();
      await guardarCategorias(uid, nuevaLista);
      estado.categorias = nuevaLista;
      abrirGestorCategorias();      // repintamos la ventana con los datos nuevos
    } catch (error) {
      alert("No se pudo guardar: " + error.message);
    }
  }

  const filas = lista.map((cat) => {
    const entrada = crear("input", { type: "text", value: cat });
    // Renombrar: al salir del campo o pulsar Enter
    entrada.addEventListener("change", () => {
      const nueva = entrada.value.trim();
      if (!nueva || nueva === cat) { entrada.value = cat; return; }
      if (lista.includes(nueva)) {
        if (!confirm(`"${nueva}" ya existe. ¿Juntar "${cat}" dentro de "${nueva}"?`)) { entrada.value = cat; return; }
        return guardar(lista.filter((c) => c !== cat), () => moverLineas(cat, nueva));
      }
      guardar(lista.map((c) => (c === cat ? nueva : c)), () => moverLineas(cat, nueva));
    });

    const fila = crear("li", { className: "fila-gestor" },
      entrada,
      crear("span", { className: "secundario" }, `${usos[cat] || 0} líneas`),
      crear("button", {
        type: "button", className: "boton-borrar", title: "Borrar categoría",
        onclick: () => {
          if (!usos[cat]) {
            if (confirm(`¿Borrar la categoría "${cat}"?`)) guardar(lista.filter((c) => c !== cat));
            return;
          }
          // Si se usa, hay que decir a qué categoría pasan sus productos
          const destino = crear("select", {}, lista.filter((c) => c !== cat).map((c) => crear("option", { value: c }, c)));
          fila.replaceChildren(
            crear("span", {}, `Pasar sus ${usos[cat]} líneas a:`), destino,
            crear("button", {
              type: "button", className: "boton-principal",
              onclick: () => guardar(lista.filter((c) => c !== cat), () => moverLineas(cat, destino.value)),
            }, "Borrar"),
            crear("button", { type: "button", className: "boton-secundario", onclick: abrirGestorCategorias }, "Cancelar"));
        },
      }, "🗑️"));
    return fila;
  });

  const nueva = crear("input", { type: "text", placeholder: "Nueva categoría…" });
  const anadir = () => {
    const nombre = nueva.value.trim();
    if (!nombre) return;
    if (lista.includes(nombre)) return alert(`"${nombre}" ya existe.`);
    guardar([...lista, nombre]);
  };
  nueva.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); anadir(); } });

  abrirDialogo(
    crear("h2", {}, "🏷️ Categorías"),
    crear("p", { className: "ayuda" }, "Cambia un nombre y pulsa Enter para renombrarla (se actualizan todos los tickets)."),
    crear("ul", { className: "lista-gestor" }, filas),
    crear("div", { className: "fila-categoria" }, nueva,
      crear("button", { type: "button", className: "boton-principal", onclick: anadir }, "+ Añadir")),
  );
}

// ---------- Ventana emergente ----------
function abrirDialogo(...contenido) {
  $("dialogo-contenido").replaceChildren(...contenido);
  $("dialogo").showModal();
}
