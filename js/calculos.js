// =========================================================
// CÁLCULOS
// Funciones "puras": reciben la lista de tickets y devuelven
// números. No tocan la pantalla ni la base de datos.
// =========================================================

// Formatea un número como euros a la española: 1234.5 -> "1.234,50 €"
const formatoEuros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
export const euros = (n) => formatoEuros.format(n || 0);

// "2026-12-18" -> "18/12/2026"
export const fechaBonita = (f) => (f ? f.split("-").reverse().join("/") : "");

// "2026-12" -> "diciembre 2026"
export function mesBonito(mes) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
}

// Clave para agrupar productos: sin mayúsculas, sin tildes y sin espacios de más.
// Así "Leche Semidesnatada 1 L" y "leche semidesnatada 1 l" cuentan como el mismo.
export function claveProducto(nombre) {
  return (nombre || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")   // quita tildes
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------
// Convierte la lista de tickets en una lista de productos, cada
// uno con su historial de precios y algunas estadísticas.
// ---------------------------------------------------------
export function productosDesdeTickets(tickets) {
  const mapa = new Map();

  for (const t of tickets) {
    for (const l of t.lineas || []) {
      const clave = claveProducto(l.nombre);
      if (!clave) continue;
      if (!mapa.has(clave)) {
        mapa.set(clave, { clave, nombre: l.nombre, categoria: l.categoria, unidad: l.unidad, compras: [] });
      }
      mapa.get(clave).compras.push({
        fecha: t.fecha,
        tienda: t.tienda,
        cantidad: l.cantidad,
        unidad: l.unidad,
        precio: l.precio_unitario,
        importe: l.importe,
      });
    }
  }

  const productos = [...mapa.values()];
  for (const p of productos) {
    p.compras.sort((a, b) => a.fecha.localeCompare(b.fecha));   // de la más antigua a la más reciente
    const precios = p.compras.map((c) => c.precio);
    const primera = p.compras[0];
    const ultima = p.compras[p.compras.length - 1];
    p.ultimoPrecio = ultima.precio;
    p.ultimaFecha = ultima.fecha;
    p.ultimaTienda = ultima.tienda;
    p.unidad = ultima.unidad;
    p.minimo = Math.min(...precios);
    p.maximo = Math.max(...precios);
    p.tiendaMasBarata = p.compras.find((c) => c.precio === p.minimo).tienda;
    p.gastoTotal = p.compras.reduce((s, c) => s + c.importe, 0);
    // Variación en % del primer precio al último
    p.variacion = primera.precio > 0 ? ((ultima.precio - primera.precio) / primera.precio) * 100 : 0;
  }
  // Ordenamos por lo que más dinero te has gastado en total
  return productos.sort((a, b) => b.gastoTotal - a.gastoTotal);
}

// Total gastado por mes.
// filtro (opcional): { tipo: "tienda" | "categoria", valor: "Mercadona" }
//  - sin filtro o por tienda: suma el total de cada ticket
//  - por categoría: suma solo las líneas de esa categoría
// Devuelve [ ["2026-12", 245.3], ["2026-11", 310.1], ... ] (más reciente primero)
export function gastoPorMes(tickets, filtro = null) {
  const totales = {};
  for (const t of tickets) {
    const mes = (t.fecha || "").slice(0, 7);
    let importe = 0;
    if (!filtro) {
      importe = t.total || 0;
    } else if (filtro.tipo === "tienda") {
      if (claveProducto(t.tienda) !== claveProducto(filtro.valor)) continue;
      importe = t.total || 0;
    } else {
      importe = (t.lineas || [])
        .filter((l) => l.categoria === filtro.valor)
        .reduce((s, l) => s + (l.importe || 0), 0);
      if (!importe) continue;
    }
    totales[mes] = (totales[mes] || 0) + importe;
  }
  return Object.entries(totales).sort((a, b) => b[0].localeCompare(a[0]));
}

// Lista de tiendas distintas (sin repetir "Mercadona" y "MERCADONA"), en orden alfabético
export function listaTiendas(tickets) {
  const mapa = new Map();
  for (const t of tickets) {
    const clave = claveProducto(t.tienda);
    if (clave && !mapa.has(clave)) mapa.set(clave, t.tienda.trim());
  }
  return [...mapa.values()].sort((a, b) => a.localeCompare(b, "es"));
}

// Para cada tienda, los productos que has comprado allí con su último precio en esa tienda.
// Devuelve [ { tienda, productos: [ { producto, ultimoPrecio, ultimaFecha } ] } ]
export function productosPorTienda(productos) {
  const grupos = new Map();
  for (const p of productos) {
    // Última compra del producto en cada tienda (p.compras ya va de antigua a reciente)
    const ultimaPorTienda = new Map();
    for (const c of p.compras) ultimaPorTienda.set(claveProducto(c.tienda), c);
    for (const [clave, c] of ultimaPorTienda) {
      if (!grupos.has(clave)) grupos.set(clave, { tienda: c.tienda.trim(), productos: [] });
      grupos.get(clave).productos.push({ producto: p, ultimoPrecio: c.precio, ultimaFecha: c.fecha });
    }
  }
  return [...grupos.values()].sort((a, b) => a.tienda.localeCompare(b.tienda, "es"));
}

// Suma de importes de un mes agrupados por un campo ("categoria" o "tienda").
export function gastoAgrupado(tickets, mes, campo) {
  const totales = {};
  for (const t of tickets) {
    if (!(t.fecha || "").startsWith(mes)) continue;
    if (campo === "tienda") {
      totales[t.tienda] = (totales[t.tienda] || 0) + (t.total || 0);
    } else {
      for (const l of t.lineas || []) {
        totales[l[campo]] = (totales[l[campo]] || 0) + (l.importe || 0);
      }
    }
  }
  return Object.entries(totales).sort((a, b) => b[1] - a[1]);
}
