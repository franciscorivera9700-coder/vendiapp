// Chatbot de VendiAPP: preguntas y respuestas programadas (sin IA).
// 1) Intenciones con datos en vivo (se calculan con las tablas de Supabase).
// 2) Preguntas frecuentes guardadas en la tabla vendi_faq.

export const SUGERENCIAS = [
  '¿Cuánto vendí hoy?',
  '¿Qué productos debo reponer?',
  '¿Quién me debe?',
  '¿Qué es lo más vendido?',
  '¿Cuánto gané hoy?',
  '¿Cómo calculo el precio de venta?',
  '¿Cómo vendo a crédito?',
];

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[¿?¡!.,;:()]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['como', 'cual', 'cuales', 'para', 'donde', 'tengo', 'tiene', 'esta', 'este', 'esto', 'una', 'uno', 'los', 'las', 'del', 'que', 'por', 'con', 'mis', 'hay']);
const raiz = (w) => w.slice(0, 5);
const tokens = (s) => norm(s).split(' ').filter((w) => w.length >= 4 && !STOP.has(w)).map(raiz);

const INTENCIONES = [
  {
    claves: ['cuanto vendi', 'ventas de hoy', 'ventas hoy', 'vendi hoy', 'cuanto llevo', 'como van las ventas', 'como voy'],
    resp: (d, m, $) => `Hoy llevas ${$(m.ventasHoy)} en ${m.hoy.length} ventas.\n• Efectivo: ${$(m.porMetodo.efectivo)}\n• Transferencia: ${$(m.porMetodo.transferencia)}\n• Tarjeta: ${$(m.porMetodo.tarjeta)}\n• Crédito: ${$(m.porMetodo.credito)}`,
  },
  {
    claves: ['cuanto gane', 'ganancia', 'utilidad', 'gane hoy', 'beneficio'],
    resp: (d, m, $) => `Tu ganancia estimada de hoy es ${$(m.gananciaHoy)}: el margen de lo vendido menos ${$(m.gastosHoy)} de gastos. Es una estimación, no un estado contable.`,
  },
  {
    claves: ['reponer', 'que falta', 'se acaba', 'stock bajo', 'agotado', 'que debo pedir', 'pedir al proveedor'],
    resp: (d, m) => (m.bajos.length
      ? `Debes reponer ${m.bajos.length} productos:\n${m.bajos.map((p) => `• ${p.nombre}: quedan ${p.stock} (mínimo ${p.stock_minimo})`).join('\n')}`
      : 'Todo tu stock está sobre el mínimo. No necesitas reponer por ahora.'),
  },
  {
    claves: ['mas vendido', 'que se vende', 'mejor producto', 'top', 'producto estrella'],
    resp: (d, m) => (m.top.length
      ? `Lo más vendido en los últimos 7 días:\n${m.top.map((x, i) => `${i + 1}. ${x.p.nombre}: ${x.cant} unidades`).join('\n')}`
      : 'Aún no hay ventas para comparar.'),
  },
  {
    claves: ['quien me debe', 'me deben', 'por cobrar', 'deudas', 'deudores', 'cuanto me deben'],
    resp: (d, m, $) => (m.deudores.length
      ? `Te deben ${$(m.porCobrar)} en total:\n${m.deudores.map((c) => `• ${c.nombre}: ${$(c.por_cobrar)}`).join('\n')}`
      : 'Nadie te debe. ¡Todo al día!'),
  },
  {
    claves: ['cuanto gaste', 'gastos de hoy', 'gaste hoy', 'mis gastos', 'egresos de hoy'],
    resp: (d, m, $) => `Hoy registraste ${$(m.gastosHoy)} en gastos. Tu saldo del día (cobrado menos gastos) es ${$(m.saldoHoy)}.`,
  },
  {
    claves: ['cuanto vale mi inventario', 'valor del inventario', 'valor inventario', 'cuanto tengo en stock'],
    resp: (d, m, $) => `Tu inventario vale ${$(d.productos.reduce((s, p) => s + p.costo * p.stock, 0))} a costo y ${$(d.productos.reduce((s, p) => s + p.precio * p.stock, 0))} a precio de venta.`,
  },
  { claves: ['hola', 'buenas', 'buenos dias', 'buenas tardes', 'buenas noches'], resp: () => 'Hola, ¿en qué te ayudo? Puedes preguntarme por tus ventas, el stock, quién te debe o cómo usar la app.', saludo: true },
  { claves: ['gracias', 'muchas gracias', 'chevere', 'excelente'], resp: () => 'Con gusto. Aquí estoy si necesitas algo más.', saludo: true },
];

export function responder(texto, data, m, money) {
  const q = ` ${norm(texto)} `;
  const qt = new Set(tokens(texto));

  let mejor = null; let puntaje = 0;
  for (const it of INTENCIONES) {
    let p = it.claves.reduce((s, k) => s + (q.includes(` ${norm(k)}`) ? norm(k).length * 2 : 0), 0);
    if (p > 0 && !it.saludo) p += 10; // los datos en vivo tienen prioridad
    if (p > puntaje) { puntaje = p; mejor = { tipo: 'dato', it }; }
  }
  for (const f of data.faq || []) {
    let p = (f.palabras_clave || []).reduce((s, k) => s + (q.includes(` ${norm(k)}`) ? norm(k).length * 2 : 0), 0);
    const ft = new Set(tokens(`${f.pregunta} ${(f.palabras_clave || []).join(' ')}`));
    qt.forEach((w) => { if (ft.has(w)) p += 3; });
    if (p > puntaje) { puntaje = p; mejor = { tipo: 'faq', f }; }
  }

  if (!mejor || puntaje < 5) {
    return {
      texto: 'Todavía no tengo esa respuesta programada. Prueba con una de las preguntas sugeridas, por ejemplo «¿Cuánto vendí hoy?» o «¿Qué productos debo reponer?».',
      fuente: 'Sin coincidencia',
    };
  }
  if (mejor.tipo === 'dato') {
    return { texto: mejor.it.resp(data, m, money), fuente: mejor.it.saludo ? '' : 'Respuesta programada · calculada con tus datos' };
  }
  return { texto: mejor.f.respuesta, fuente: 'Respuesta programada · pregunta frecuente' };
}
