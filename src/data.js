// Capa de datos de VendiAPP.
// Usa Supabase si hay configuración (config.js) y las tablas vendi_* responden.
// Si no, trabaja en "modo demo local" con los mismos datos de ejemplo que la migración SQL.

const num = (x) => Number(x) || 0;
const r2 = (x) => Math.round(x * 100) / 100;

export async function crearStore() {
  const cfg = window.VENDI_CONFIG || {};
  if (cfg.supabaseUrl && cfg.supabaseKey) {
    try {
      const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
      const sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: false } });
      const store = new StoreSupabase(sb);
      await conTiempo(store.recargar(), 8000);
      return store;
    } catch (e) {
      console.warn('[VendiAPP] Supabase no disponible, uso modo demo local:', e?.message || e);
    }
  }
  const local = new StoreLocal();
  local.reiniciar();
  return local;
}

function conTiempo(promesa, ms) {
  return Promise.race([promesa, new Promise((_, no) => setTimeout(() => no(new Error('Tiempo de espera agotado')), ms))]);
}

function normalizar(d) {
  return {
    productos: d.productos.map((p) => ({ ...p, costo: num(p.costo), precio: num(p.precio), stock: num(p.stock), stock_minimo: num(p.stock_minimo) })),
    clientes: d.clientes.map((c) => ({ ...c, por_cobrar: num(c.por_cobrar) })),
    ventas: d.ventas.map((v) => ({ ...v, total: num(v.total) })),
    items: d.items.map((i) => ({ ...i, cantidad: num(i.cantidad), precio_unit: num(i.precio_unit), costo_unit: num(i.costo_unit) })),
    gastos: d.gastos.map((g) => ({ ...g, monto: num(g.monto) })),
    faq: d.faq || [],
  };
}

class StoreSupabase {
  constructor(sb) { this.sb = sb; this.modo = 'nube'; this.data = null; }
  async recargar() {
    const desde = new Date(Date.now() - 8 * 864e5).toISOString();
    const q = await Promise.all([
      this.sb.from('vendi_productos').select('*').order('nombre'),
      this.sb.from('vendi_clientes').select('*').order('nombre'),
      this.sb.from('vendi_ventas').select('*').gte('creado_en', desde).order('creado_en', { ascending: false }),
      this.sb.from('vendi_venta_items').select('*').order('id', { ascending: false }).limit(3000),
      this.sb.from('vendi_gastos').select('*').gte('creado_en', desde).order('creado_en', { ascending: false }),
      this.sb.from('vendi_faq').select('*').order('orden'),
    ]);
    const err = q.find((x) => x.error);
    if (err) throw new Error(err.error.message);
    const [p, c, v, i, g, f] = q.map((x) => x.data);
    this.data = normalizar({ productos: p, clientes: c, ventas: v, items: i, gastos: g, faq: f });
    return this.data;
  }
  async rpc(fn, args) {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    await this.recargar();
    return data;
  }
  registrarVenta(items, metodo, clienteId) {
    return this.rpc('vendi_registrar_venta', { p_items: items, p_metodo: metodo, p_cliente_id: clienteId || null });
  }
  registrarGasto(concepto, categoria, monto) {
    return this.rpc('vendi_registrar_gasto', { p_concepto: concepto, p_categoria: categoria, p_monto: monto });
  }
  registrarAbono(clienteId, monto) {
    return this.rpc('vendi_registrar_abono', { p_cliente_id: clienteId, p_monto: monto });
  }
  reiniciar() { return this.rpc('vendi_reiniciar_demo', {}); }
}

class StoreLocal {
  constructor() { this.modo = 'local'; this.data = null; this.seq = 1; }
  id() { return this.seq++; }
  async recargar() { return this.data; }
  async registrarVenta(items, metodo, clienteId) {
    const d = this.data;
    if (!items.length) throw new Error('El carrito está vacío');
    if (metodo === 'credito' && !clienteId) throw new Error('Elige un cliente para vender a crédito');
    for (const it of items) {
      const p = d.productos.find((x) => x.id === it.producto_id);
      if (!p) throw new Error('Producto no encontrado');
      if (p.stock < it.cantidad) throw new Error(`No hay stock suficiente de ${p.nombre}`);
    }
    const venta = { id: this.id(), creado_en: new Date().toISOString(), total: 0, metodo, cliente_id: clienteId || null };
    for (const it of items) {
      const p = d.productos.find((x) => x.id === it.producto_id);
      p.stock -= it.cantidad;
      d.items.unshift({ id: this.id(), venta_id: venta.id, producto_id: p.id, cantidad: it.cantidad, precio_unit: p.precio, costo_unit: p.costo });
      venta.total = r2(venta.total + p.precio * it.cantidad);
    }
    d.ventas.unshift(venta);
    if (metodo === 'credito') {
      const c = d.clientes.find((x) => x.id === clienteId);
      c.por_cobrar = r2(c.por_cobrar + venta.total);
    }
    return venta.id;
  }
  async registrarGasto(concepto, categoria, monto) {
    if (!(monto > 0)) throw new Error('Monto no válido');
    this.data.gastos.unshift({ id: this.id(), creado_en: new Date().toISOString(), concepto, categoria: categoria || 'Otros', monto: r2(monto) });
  }
  async registrarAbono(clienteId, monto) {
    const c = this.data.clientes.find((x) => x.id === clienteId);
    if (!c) throw new Error('Cliente no encontrado');
    c.por_cobrar = Math.max(r2(c.por_cobrar - monto), 0);
    return c.por_cobrar;
  }
  // Mismo algoritmo que public.vendi_reiniciar_demo() en la migración SQL.
  reiniciar() {
    this.seq = 1;
    const prod = [
      ['Arroz 1 kg', 'Abarrotes', 0.95, 1.2, 48, 10], ['Azúcar 1 kg', 'Abarrotes', 0.88, 1.1, 30, 10],
      ['Aceite 1 L', 'Abarrotes', 2.2, 2.75, 6, 8], ['Fideo 400 g', 'Abarrotes', 0.62, 0.85, 40, 10],
      ['Atún en lata', 'Abarrotes', 1.2, 1.6, 22, 8], ['Café molido 200 g', 'Abarrotes', 2.9, 3.8, 4, 5],
      ['Leche 1 L', 'Lácteos', 0.85, 1.05, 18, 12], ['Huevos (cubeta 30)', 'Lácteos', 3.6, 4.5, 3, 4],
      ['Pan (unidad)', 'Panadería', 0.1, 0.15, 120, 40], ['Galletas paquete', 'Snacks', 0.22, 0.35, 60, 15],
      ['Gaseosa 1.35 L', 'Bebidas', 0.9, 1.25, 26, 10], ['Agua 625 ml', 'Bebidas', 0.3, 0.5, 50, 12],
      ['Jabón de baño', 'Limpieza', 0.65, 0.9, 15, 6], ['Papel higiénico x4', 'Limpieza', 1.85, 2.4, 9, 6],
    ].map(([nombre, categoria, costo, precio, stock, stock_minimo], i) => ({ id: i + 1, nombre, categoria, costo, precio, stock, stock_minimo }));
    const clientes = ['Rosa M. (demo)', 'Carlos Z. (demo)', 'Lucía C. (demo)', 'Jorge P. (demo)']
      .map((nombre, i) => ({ id: i + 1, nombre, telefono: `000-000-000${i + 1}`, por_cobrar: 0 }));
    const metodos = ['efectivo', 'efectivo', 'transferencia', 'efectivo', 'tarjeta', 'credito'];
    const ventas = []; const items = [];
    let vid = 1; let iid = 1;
    const ahora = new Date();
    const inicioHoy = new Date(ahora); inicioHoy.setHours(0, 0, 0, 0);
    for (let d = 0; d <= 6; d++) {
      const n = 7 + ((d * 5) % 6);
      for (let k = 1; k <= n; k++) {
        let ts = new Date(inicioHoy.getTime() - d * 864e5 + ((8 + (k % 11)) * 60 + ((k * 7 + d * 3) % 60)) * 6e4);
        if (ts > ahora) ts = new Date(ahora.getTime() - (4 * k + 2) * 6e4);
        const metodo = metodos[(k + d) % 6];
        const cliente_id = metodo === 'credito' ? ((k + d) % 4) + 1 : null;
        const v = { id: vid++, creado_en: ts.toISOString(), total: 0, metodo, cliente_id };
        for (let j = 1; j <= 1 + ((k + d) % 3); j++) {
          const p = prod[(k * 3 + j * 5 + d) % prod.length];
          const q = 1 + ((k + j) % 3);
          items.push({ id: iid++, venta_id: v.id, producto_id: p.id, cantidad: q, precio_unit: p.precio, costo_unit: p.costo });
          v.total = r2(v.total + p.precio * q);
        }
        ventas.push(v);
      }
    }
    for (const c of clientes) c.por_cobrar = r2(ventas.filter((v) => v.cliente_id === c.id).reduce((s, v) => s + v.total, 0));
    const h = (x) => new Date(Date.now() - x * 36e5).toISOString();
    const gastos = [
      [2, 'Pago a proveedor de bebidas', 'Proveedores', 18.4], [1, 'Bolsas plásticas', 'Insumos', 3.5],
      [24, 'Transporte de mercadería', 'Transporte', 6], [48, 'Pago a proveedor de abarrotes', 'Proveedores', 42.75],
      [72, 'Luz eléctrica', 'Servicios', 21.3], [96, 'Recarga de internet', 'Servicios', 10],
      [120, 'Pago a proveedor de lácteos', 'Proveedores', 25.2], [144, 'Limpieza del local', 'Otros', 5],
    ].map(([hrs, concepto, categoria, monto], i) => ({ id: i + 1, creado_en: h(hrs), concepto, categoria, monto }));
    ventas.sort((a, b) => b.creado_en.localeCompare(a.creado_en));
    this.seq = 10000;
    this.data = { productos: prod, clientes, ventas, items, gastos, faq: FAQ_LOCAL };
    return Promise.resolve(this.data);
  }
}

// Copia de las preguntas programadas (la versión en la nube vive en la tabla vendi_faq).
export const FAQ_LOCAL = [
  { orden: 1, pregunta: '¿Qué es VendiAPP?', palabras_clave: ['que es', 'vendiapp', 'para que sirve', 'app'], respuesta: 'VendiAPP ayuda a tiendas y microempresas a registrar ventas, controlar el inventario, saber cuánto les deben y calcular precios. Todo queda guardado en la nube con Supabase.' },
  { orden: 2, pregunta: '¿Cómo registro una venta?', palabras_clave: ['registrar venta', 'vender', 'cobrar', 'nueva venta', 'como vendo'], respuesta: 'Ve a la pestaña Vender, toca los productos para sumarlos al carrito, elige cómo te pagaron y presiona Cobrar. El stock se descuenta solo.' },
  { orden: 3, pregunta: '¿Cómo vendo a crédito?', palabras_clave: ['credito', 'a credito', 'fiar', 'prestar', 'me paga despues'], respuesta: 'En Vender elige el método Crédito y luego el cliente. El valor se suma a lo que ese cliente te debe, y lo ves en la pestaña Clientes.' },
  { orden: 4, pregunta: '¿Cómo registro un abono de un cliente?', palabras_clave: ['abono', 'abonar', 'me pagaron', 'pago cliente', 'cobrar deuda'], respuesta: 'En Clientes toca al cliente y escribe cuánto te pagó. Su saldo por cobrar baja al instante.' },
  { orden: 5, pregunta: '¿Cómo calculo el precio de venta?', palabras_clave: ['precio', 'calcular precio', 'cuanto cobrar', 'margen', 'precio de venta'], respuesta: 'En la pestaña Precios escribe el costo y el margen que quieres ganar. La fórmula es: precio = costo ÷ (1 − margen). Con costo $1 y margen 25 %, el precio es $1,33.' },
  { orden: 6, pregunta: '¿Qué diferencia hay entre margen y recargo?', palabras_clave: ['diferencia', 'recargo', 'markup', 'margen y recargo'], respuesta: 'El margen se calcula sobre el precio de venta; el recargo, sobre el costo. Un recargo de 25 % sobre $1 da $1,25, pero eso es solo un 20 % de margen.' },
  { orden: 7, pregunta: '¿Qué es el stock mínimo?', palabras_clave: ['stock minimo', 'minimo', 'reponer', 'alerta', 'inventario bajo'], respuesta: 'Es la cantidad por debajo de la cual VendiAPP te avisa que debes reponer. Lo ves marcado en Inventario y en el Inicio.' },
  { orden: 8, pregunta: '¿Cómo registro un gasto?', palabras_clave: ['gasto', 'registrar gasto', 'pague', 'egreso', 'proveedor'], respuesta: 'En el Inicio presiona Registrar gasto, escribe el concepto y el monto. Se resta en el saldo del día.' },
  { orden: 9, pregunta: '¿Mis datos están seguros?', palabras_clave: ['seguro', 'seguridad', 'datos', 'privacidad', 'quien ve'], respuesta: 'En esta demo todos los datos son ficticios. Las tablas tienen Row Level Security y solo se escribe mediante funciones validadas en Supabase.' },
  { orden: 10, pregunta: '¿Cómo reinicio la demo?', palabras_clave: ['reiniciar', 'reset', 'borrar', 'empezar de nuevo', 'restaurar'], respuesta: 'En el Inicio, al final, toca Reiniciar demo. Vuelven los datos de ejemplo.' },
];
