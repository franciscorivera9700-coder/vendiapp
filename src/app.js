import { crearStore } from './data.js';
import { responder, SUGERENCIAS } from './chatbot.js';

const $ = (s) => document.querySelector(s);
const fmt = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });
const money = (n) => fmt.format(n || 0);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mismoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const esHoy = (iso) => mismoDia(new Date(iso), new Date());
const hora = (iso) => new Date(iso).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
const METODOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta', credito: 'Crédito' };

const ICONS = {
  inicio: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  vender: '<path d="M4 5h2l2 11h10l2-8H7"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  inventario: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  precios: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
  asistente: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1.2-4A8 8 0 1 1 20 12z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/>',
};
const TABS = [['inicio', 'Inicio'], ['vender', 'Vender'], ['inventario', 'Inventario'], ['clientes', 'Clientes'], ['precios', 'Precios'], ['asistente', 'Asistente']];

const S = {
  store: null, tab: 'inicio', cart: new Map(), metodo: 'efectivo', clienteId: '', q: '', invFiltro: 'todos',
  calc: { costo: '1.00', margen: '25' }, chat: [], ocupado: false,
};

// ---------- métricas ----------
export function metricas(d) {
  const hoy = d.ventas.filter((v) => esHoy(v.creado_en));
  const idsHoy = new Set(hoy.map((v) => v.id));
  const itemsHoy = d.items.filter((i) => idsHoy.has(i.venta_id));
  const porMetodo = { efectivo: 0, transferencia: 0, tarjeta: 0, credito: 0 };
  hoy.forEach((v) => { porMetodo[v.metodo] += v.total; });
  const ventasHoy = hoy.reduce((s, v) => s + v.total, 0);
  const gastosHoy = d.gastos.filter((g) => esHoy(g.creado_en)).reduce((s, g) => s + g.monto, 0);
  const cobrado = ventasHoy - porMetodo.credito;
  const margenHoy = itemsHoy.reduce((s, i) => s + (i.precio_unit - i.costo_unit) * i.cantidad, 0);
  const dias = [];
  for (let k = 6; k >= 0; k--) {
    const dia = new Date(); dia.setHours(0, 0, 0, 0); dia.setDate(dia.getDate() - k);
    const total = d.ventas.filter((v) => mismoDia(new Date(v.creado_en), dia)).reduce((s, v) => s + v.total, 0);
    dias.push({ label: k === 0 ? 'Hoy' : dia.toLocaleDateString('es-EC', { weekday: 'short' }).replace('.', ''), total, hoy: k === 0 });
  }
  const vendidos = new Map();
  d.items.forEach((i) => vendidos.set(i.producto_id, (vendidos.get(i.producto_id) || 0) + i.cantidad));
  const top = [...vendidos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([id, cant]) => ({ p: d.productos.find((p) => p.id === id), cant })).filter((x) => x.p);
  const bajos = d.productos.filter((p) => p.stock <= p.stock_minimo).sort((a, b) => a.stock / (a.stock_minimo || 1) - b.stock / (b.stock_minimo || 1));
  const porCobrar = d.clientes.reduce((s, c) => s + c.por_cobrar, 0);
  const deudores = d.clientes.filter((c) => c.por_cobrar > 0).sort((a, b) => b.por_cobrar - a.por_cobrar);
  return { hoy, ventasHoy, porMetodo, gastosHoy, cobrado, saldoHoy: cobrado - gastosHoy, gananciaHoy: margenHoy - gastosHoy, dias, top, bajos, porCobrar, deudores };
}

// ---------- vistas ----------
function vInicio(d) {
  const m = metricas(d);
  const max = Math.max(...m.dias.map((x) => x.total), 1);
  const movs = [
    ...m.hoy.map((v) => ({ t: v.creado_en, label: `Venta · ${METODOS[v.metodo]}`, amt: v.total, in: true })),
    ...d.gastos.filter((g) => esHoy(g.creado_en)).map((g) => ({ t: g.creado_en, label: g.concepto, amt: -g.monto, in: false })),
  ].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 6);
  return `
  <h1>Así va tu día</h1>
  <p class="sub">${new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
  <section class="card hero" style="margin-top:16px" aria-label="Ventas de hoy">
    <div class="lbl">Ventas de hoy</div>
    <div class="big">${money(m.ventasHoy)}</div>
    <div class="lbl">${m.hoy.length} ventas registradas</div>
    <div class="row">
      <div>Efectivo<strong>${money(m.porMetodo.efectivo)}</strong></div>
      <div>Transf. y tarjeta<strong>${money(m.porMetodo.transferencia + m.porMetodo.tarjeta)}</strong></div>
      <div>A crédito<strong>${money(m.porMetodo.credito)}</strong></div>
    </div>
  </section>
  <div class="grid2">
    <div class="card kpi"><div class="lbl">Gastos de hoy</div><div class="val">${money(m.gastosHoy)}</div></div>
    <div class="card kpi"><div class="lbl">Saldo del día</div><div class="val ${m.saldoHoy >= 0 ? 'pos' : 'neg'}">${money(m.saldoHoy)}</div><div class="hint">Cobrado − gastos</div></div>
    <div class="card kpi"><div class="lbl">Ganancia estimada</div><div class="val ${m.gananciaHoy >= 0 ? 'pos' : 'neg'}">${money(m.gananciaHoy)}</div><div class="hint">Margen − gastos</div></div>
    <button class="card kpi" data-go="clientes" style="text-align:left"><div class="lbl">Te deben</div><div class="val">${money(m.porCobrar)}</div><div class="hint">${m.deudores.length} clientes ›</div></button>
  </div>
  <div class="row-btns"><button class="btn dark" data-act="gasto">− Registrar gasto</button><button class="btn primary" data-go="vender">+ Nueva venta</button></div>

  <h2>Ventas de los últimos 7 días</h2>
  <div class="card"><div class="bars" role="img" aria-label="Ventas por día: ${m.dias.map((x) => `${x.label} ${money(x.total)}`).join(', ')}">
    ${m.dias.map((x) => `<div class="bar ${x.hoy ? 'hoy' : ''}" title="${esc(x.label)}: ${money(x.total)}"><i style="height:${Math.max(4, (x.total / max) * 100)}%"></i><span>${esc(x.label)}</span></div>`).join('')}
  </div></div>

  <h2>Para reponer</h2>
  <div class="card">${m.bajos.length ? `<ul class="list">${m.bajos.slice(0, 4).map((p) => `
    <li><span class="ico">${esc(p.nombre.slice(0, 2).toUpperCase())}</span><span class="grow"><span class="name">${esc(p.nombre)}</span><br><span class="meta">Mínimo ${p.stock_minimo}</span></span><span class="tag low">Quedan ${p.stock}</span></li>`).join('')}</ul>
    <button class="link" data-go="inventario" data-filtro="bajos">Ver todo el inventario ›</button>` : '<p class="empty">Todo tu stock está sobre el mínimo.</p>'}</div>

  <h2>Movimientos de hoy</h2>
  <div class="card">${movs.length ? `<ul class="list">${movs.map((x) => `
    <li><span class="ico ${x.in ? 'in' : ''}">${x.in ? '+' : '−'}</span><span class="grow"><span class="name">${esc(x.label)}</span><br><span class="meta">${hora(x.t)}</span></span><span class="amt ${x.in ? '' : 'neg'}">${x.in ? '' : '−'}${money(Math.abs(x.amt))}</span></li>`).join('')}</ul>` : '<p class="empty">Aún no hay movimientos hoy.</p>'}</div>

  <p class="foot">Datos de ejemplo · ${S.store.modo === 'nube' ? 'guardados en Supabase' : 'modo demo local (sin conexión a Supabase)'}<br><button class="link" data-act="reiniciar">Reiniciar demo</button></p>`;
}

function vVender(d) {
  const q = S.q.trim().toLowerCase();
  const lista = d.productos.filter((p) => !q || p.nombre.toLowerCase().includes(q) || p.categoria.toLowerCase().includes(q));
  return `
  <h1>Nueva venta</h1><p class="sub">Toca un producto para sumarlo</p>
  <label class="field" style="margin-top:14px"><span class="sr" style="position:absolute;left:-9999px">Buscar producto</span>
    <input class="search" type="search" placeholder="Buscar producto o categoría" value="${esc(S.q)}" data-input="q" autocomplete="off"></label>
  <div class="products">${lista.map((p) => {
    const enCarro = S.cart.get(p.id) || 0;
    return `<button class="prod ${enCarro ? 'in' : ''}" data-add="${p.id}" ${p.stock - enCarro <= 0 ? 'disabled' : ''} aria-label="${esc(p.nombre)}, ${money(p.precio)}, quedan ${p.stock}">
      ${enCarro ? `<span class="qty">${enCarro}</span>` : ''}
      <span class="name" style="white-space:normal;padding-right:${enCarro ? 28 : 0}px">${esc(p.nombre)}</span>
      <span style="display:flex;justify-content:space-between;align-items:center;gap:6px"><span class="price">${money(p.precio)}</span>
      <span class="tag ${p.stock <= p.stock_minimo ? 'low' : 'ok'}">${p.stock}</span></span></button>`;
  }).join('') || '<p class="empty" style="grid-column:1/-1">No hay productos con ese nombre.</p>'}</div>
  <div style="height:${S.cart.size ? 300 : 0}px"></div>`;
}

function vCart(d) {
  if (S.tab !== 'vender' || !S.cart.size) return '';
  const lineas = [...S.cart.entries()].map(([id, cant]) => ({ p: d.productos.find((x) => x.id === id), cant })).filter((x) => x.p);
  const total = lineas.reduce((s, l) => s + l.p.precio * l.cant, 0);
  const necesitaCliente = S.metodo === 'credito' && !S.clienteId;
  return `<div class="cartbar"><div class="card">
    <ul class="cartlines">${lineas.map((l) => `<li><span class="grow">${esc(l.p.nombre)}</span>
      <button class="step" data-dec="${l.p.id}" aria-label="Quitar uno">−</button><strong style="min-width:18px;text-align:center">${l.cant}</strong>
      <button class="step" data-add="${l.p.id}" aria-label="Agregar uno" ${l.cant >= l.p.stock ? 'disabled' : ''}>+</button>
      <span class="amt" style="min-width:64px;text-align:right">${money(l.p.precio * l.cant)}</span></li>`).join('')}</ul>
    <div class="seg" role="group" aria-label="Método de pago" style="margin:0 0 8px">${Object.entries(METODOS).map(([k, v]) => `<button data-metodo="${k}" aria-pressed="${S.metodo === k}">${v}</button>`).join('')}</div>
    ${S.metodo === 'credito' ? `<select class="search" data-input="clienteId" aria-label="Cliente" style="margin-bottom:8px">
      <option value="">Elige el cliente…</option>${d.clientes.map((c) => `<option value="${c.id}" ${String(c.id) === String(S.clienteId) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>` : ''}
    <div class="total"><span>Total</span><span>${money(total)}</span></div>
    <button class="btn primary block" data-act="cobrar" ${S.ocupado || necesitaCliente ? 'disabled' : ''}>${S.ocupado ? 'Guardando…' : necesitaCliente ? 'Elige un cliente' : `Cobrar ${money(total)}`}</button>
  </div></div>`;
}

function vInventario(d) {
  const lista = S.invFiltro === 'bajos' ? d.productos.filter((p) => p.stock <= p.stock_minimo) : d.productos;
  const valorCosto = d.productos.reduce((s, p) => s + p.costo * p.stock, 0);
  const valorVenta = d.productos.reduce((s, p) => s + p.precio * p.stock, 0);
  return `
  <h1>Inventario</h1><p class="sub">${d.productos.length} productos</p>
  <div class="grid2" style="margin-top:14px">
    <div class="card kpi"><div class="lbl">Valor a costo</div><div class="val">${money(valorCosto)}</div></div>
    <div class="card kpi"><div class="lbl">Valor a precio de venta</div><div class="val">${money(valorVenta)}</div></div>
  </div>
  <button class="btn primary block" data-act="nuevo-prod" style="margin-top:12px">+ Nuevo producto</button>
  <div class="seg" role="group" aria-label="Filtro"><button data-filtro="todos" aria-pressed="${S.invFiltro === 'todos'}">Todos</button><button data-filtro="bajos" aria-pressed="${S.invFiltro === 'bajos'}">Por reponer</button></div>
  <div class="card"><ul class="list">${lista.map((p) => {
    const margen = p.precio > 0 ? ((p.precio - p.costo) / p.precio) * 100 : 0;
    const bajo = p.stock <= p.stock_minimo;
    return `<li><button data-editar="${p.id}" aria-label="Editar ${esc(p.nombre)}" style="flex:1;min-width:0;display:flex;align-items:center;gap:12px;padding:0;border:0;background:none;text-align:left">
      <span class="ico">${esc(p.nombre.slice(0, 2).toUpperCase())}</span>
      <span class="grow"><span class="name">${esc(p.nombre)}</span><br><span class="meta">${esc(p.categoria)} · costo ${money(p.costo)} · venta ${money(p.precio)} · margen ${margen.toFixed(0)} %</span><br>
      <span class="tag ${bajo ? 'low' : 'ok'}">${bajo ? 'Reponer · ' : 'Stock '}${p.stock}</span></span></button>
      <button class="btn sm" data-reponer="${p.id}">+ Stock</button></li>`;
  }).join('') || '<li class="empty">Nada por reponer.</li>'}</ul></div>
  <p class="meta" style="margin:10px 4px 0">Toca un producto para editarlo o eliminarlo. «+ Stock» suma unidades y puede registrar la compra como gasto.</p>`;
}

function vClientes(d) {
  const m = metricas(d);
  return `
  <h1>Clientes</h1><p class="sub">Ventas a crédito y abonos</p>
  <section class="card hero" style="margin-top:16px"><div class="lbl">Te deben en total</div><div class="big">${money(m.porCobrar)}</div><div class="lbl">${m.deudores.length} clientes con saldo pendiente</div></section>
  <div class="card" style="margin-top:12px"><ul class="list">${d.clientes.map((c) => `
    <li><span class="ico">${esc(c.nombre.split(' ').map((x) => x[0]).slice(0, 2).join(''))}</span>
      <span class="grow"><span class="name">${esc(c.nombre)}</span><br><span class="meta">${c.por_cobrar > 0 ? `Debe ${money(c.por_cobrar)}` : 'Sin saldo pendiente'}</span></span>
      ${c.por_cobrar > 0 ? `<button class="btn sm" data-abono="${c.id}">Abono</button>` : '<span class="tag ok">Al día</span>'}</li>`).join('')}</ul></div>`;
}

function vPrecios(d) {
  const costo = parseFloat(S.calc.costo) || 0;
  const margen = Math.min(Math.max(parseFloat(S.calc.margen) || 0, 0), 95) / 100;
  const precio = margen < 1 ? costo / (1 - margen) : 0;
  const redondeado = Math.ceil(precio / 0.05 - 1e-9) * 0.05;
  const recargo = costo > 0 ? ((redondeado - costo) / costo) * 100 : 0;
  const bajos = d.productos.map((p) => ({ p, m: p.precio > 0 ? (p.precio - p.costo) / p.precio : 0 })).filter((x) => x.m < 0.2).sort((a, b) => a.m - b.m);
  return `
  <h1>Calcular precio</h1><p class="sub">Según tu costo y el margen que quieres ganar</p>
  <div class="card" style="margin-top:14px">
    <label class="field">Costo por unidad (USD)<input type="number" inputmode="decimal" min="0" step="0.01" value="${esc(S.calc.costo)}" data-calc="costo"></label>
    <label class="field">Margen deseado (%)<input type="number" inputmode="decimal" min="0" max="95" step="1" value="${esc(S.calc.margen)}" data-calc="margen"></label>
    <div class="result" aria-live="polite">
      <div class="meta">Precio sugerido (redondeado a 5 centavos)</div>
      <div class="big" id="calc-precio">${money(redondeado)}</div>
      <div class="meta" id="calc-detalle">Ganas ${money(redondeado - costo)} por unidad · recargo sobre costo ${recargo.toFixed(0)} %</div>
    </div>
    <p class="meta" style="margin:12px 0 0">Fórmula: precio = costo ÷ (1 − margen).</p>
  </div>
  <h2>Productos con margen bajo (menos de 20 %)</h2>
  <div class="card">${bajos.length ? `<ul class="list">${bajos.map(({ p, m }) => `<li><span class="grow"><span class="name">${esc(p.nombre)}</span><br><span class="meta">costo ${money(p.costo)} · venta ${money(p.precio)}</span></span><span class="tag low">${(m * 100).toFixed(0)} %</span></li>`).join('')}</ul>` : '<p class="empty">Todos tus productos tienen margen de 20 % o más.</p>'}</div>`;
}

function vAsistente() {
  if (!S.chat.length) S.chat.push({ de: 'bot', txt: 'Hola, soy el asistente de VendiAPP. Respondo preguntas programadas sobre la app y sobre los números de tu tienda. Elige una o escríbela.' });
  return `
  <h1>Asistente</h1><p class="sub">Chatbot de preguntas y respuestas programadas</p>
  <div class="chat" id="chat">${S.chat.map((m) => `<div class="msg ${m.de}">${esc(m.txt)}${m.src ? `<span class="src">${esc(m.src)}</span>` : ''}</div>`).join('')}
    <div class="chips">${SUGERENCIAS.map((s) => `<button data-preg="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>
  <div style="height:90px"></div>`;
}

function vChatbox() {
  if (S.tab !== 'asistente') return '';
  return `<div class="chatbox"><form id="chat-form" autocomplete="off"><input name="q" placeholder="Escribe tu pregunta…" aria-label="Pregunta" maxlength="200"><button class="btn primary">Enviar</button></form></div>`;
}

const VISTAS = { inicio: vInicio, vender: vVender, inventario: vInventario, clientes: vClientes, precios: vPrecios, asistente: vAsistente };

function render(focusSel) {
  const d = S.store.data;
  $('#view').innerHTML = VISTAS[S.tab](d);
  $('#overlay').innerHTML = vCart(d) + vChatbox();
  $('#tabs').innerHTML = TABS.map(([k, v]) => `<button data-go="${k}" ${S.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>${v}</button>`).join('');
  const modo = $('#modo');
  modo.className = `chip ${S.store.modo === 'nube' ? 'ok' : 'warn'}`;
  modo.innerHTML = `<span class="dot"></span>${S.store.modo === 'nube' ? 'Supabase en vivo' : 'Demo local'}`;
  if (focusSel) { const el = $(focusSel); if (el) { el.focus(); const v = el.value; el.value = ''; el.value = v; } }
  if (S.tab === 'asistente') { const c = $('#chat'); c?.lastElementChild?.previousElementSibling?.scrollIntoView({ block: 'end' }); }
}

function toast(txt, err = false) {
  const t = document.createElement('div');
  t.className = `toast ${err ? 'err' : ''}`; t.role = 'status'; t.textContent = txt;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
}

async function accion(fn, okTxt) {
  S.ocupado = true; render();
  try { await fn(); if (okTxt) toast(okTxt); } catch (e) { toast(e.message || 'Algo salió mal', true); }
  finally { S.ocupado = false; render(); }
}

function preguntar(txt) {
  const t = txt.trim(); if (!t) return;
  S.chat.push({ de: 'user', txt: t });
  const r = responder(t, S.store.data, metricas(S.store.data), money);
  S.chat.push({ de: 'bot', txt: r.texto, src: r.fuente });
  render();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const ds = b.dataset; const d = S.store?.data; if (!d) return;
  if (ds.go) { S.tab = ds.go; if (ds.filtro) S.invFiltro = ds.filtro; window.scrollTo(0, 0); render(); return; }
  if (ds.filtro) { S.invFiltro = ds.filtro; render(); return; }
  if (ds.add) { const id = Number(ds.add); const p = d.productos.find((x) => x.id === id); const c = S.cart.get(id) || 0; if (p && c < p.stock) S.cart.set(id, c + 1); render(); return; }
  if (ds.dec) { const id = Number(ds.dec); const c = (S.cart.get(id) || 0) - 1; c > 0 ? S.cart.set(id, c) : S.cart.delete(id); render(); return; }
  if (ds.metodo) { S.metodo = ds.metodo; render(); return; }
  if (ds.preg) { preguntar(ds.preg); return; }
  if (ds.abono) {
    const c = d.clientes.find((x) => x.id === Number(ds.abono));
    const f = $('#form-abono'); f.reset(); f.cliente.value = c.id; f.monto.max = c.por_cobrar;
    $('#abono-sub').textContent = `${c.nombre} debe ${money(c.por_cobrar)}.`;
    $('#dlg-abono').returnValue = ''; $('#dlg-abono').showModal(); return;
  }
  if (ds.act === 'nuevo-prod') { abrirProducto(null); return; }
  if (ds.editar) { abrirProducto(d.productos.find((x) => x.id === Number(ds.editar))); return; }
  if (ds.reponer) { abrirReponer(d.productos.find((x) => x.id === Number(ds.reponer))); return; }
  if (ds.act === 'gasto') { $('#form-gasto').reset(); $('#dlg-gasto').returnValue = ''; $('#dlg-gasto').showModal(); return; }
  if (ds.act === 'cobrar') {
    const items = [...S.cart.entries()].map(([producto_id, cantidad]) => ({ producto_id, cantidad }));
    const clienteId = S.metodo === 'credito' ? Number(S.clienteId) : null;
    accion(async () => { await S.store.registrarVenta(items, S.metodo, clienteId); S.cart.clear(); S.metodo = 'efectivo'; S.clienteId = ''; }, 'Venta registrada');
    return;
  }
  if (ds.act === 'reiniciar') { if (confirm('¿Reiniciar la demo? Se borran las ventas y gastos nuevos y vuelven los datos de ejemplo.')) accion(() => S.store.reiniciar(), 'Demo reiniciada'); }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.closest('#form-prod')) { pistaMargen(); return; }
  if (el.closest('#form-repo')) { totalReponer(); return; }
  if (el.dataset.input === 'q') { S.q = el.value; render('[data-input="q"]'); }
  if (el.dataset.input === 'clienteId') { S.clienteId = el.value; render(); }
  if (el.dataset.calc) {
    S.calc[el.dataset.calc] = el.value;
    const costo = parseFloat(S.calc.costo) || 0; const margen = Math.min(Math.max(parseFloat(S.calc.margen) || 0, 0), 95) / 100;
    const precio = Math.ceil((costo / (1 - margen)) / 0.05 - 1e-9) * 0.05;
    $('#calc-precio').textContent = money(precio);
    $('#calc-detalle').textContent = `Ganas ${money(precio - costo)} por unidad · recargo sobre costo ${costo > 0 ? (((precio - costo) / costo) * 100).toFixed(0) : 0} %`;
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'chat-form') { e.preventDefault(); const i = e.target.q; preguntar(i.value); const n = $('#chat-form input'); if (n) n.focus(); }
});

$('#dlg-gasto').addEventListener('close', () => {
  if ($('#dlg-gasto').returnValue !== 'ok') return;
  const f = $('#form-gasto');
  accion(() => S.store.registrarGasto(f.concepto.value.trim(), f.categoria.value, parseFloat(f.monto.value)), 'Gasto registrado');
});
$('#dlg-abono').addEventListener('close', () => {
  if ($('#dlg-abono').returnValue !== 'ok') return;
  const f = $('#form-abono');
  accion(() => S.store.registrarAbono(Number(f.cliente.value), parseFloat(f.monto.value)), 'Abono registrado');
});

// ---------- inventario: crear, editar, reponer y eliminar ----------
const r2 = (x) => Math.round(x * 100) / 100;
document.body.insertAdjacentHTML('beforeend', `
<style>dialog .grid2 .field{min-width:0}dialog .field input{width:100%;min-width:0}</style>
<dialog id="dlg-prod"><form method="dialog" id="form-prod">
  <h3 id="prod-titulo">Nuevo producto</h3><p class="sub">Se guarda en tu inventario.</p>
  <input type="hidden" name="id">
  <label class="field">Nombre<input name="nombre" maxlength="60" required placeholder="Ej.: Arroz 2 kg"></label>
  <label class="field">Categoría<input name="categoria" maxlength="30" list="vendi-cats" placeholder="Ej.: Abarrotes"></label>
  <datalist id="vendi-cats"></datalist>
  <div class="grid2" style="margin-top:0">
    <label class="field">Costo (USD)<input name="costo" type="number" inputmode="decimal" step="0.01" min="0" max="10000" required></label>
    <label class="field">Precio venta (USD)<input name="precio" type="number" inputmode="decimal" step="0.01" min="0" max="10000" required></label>
  </div>
  <p class="meta" id="prod-margen" style="margin:8px 0 0"></p>
  <div class="grid2" style="margin-top:0">
    <label class="field">Stock actual<input name="stock" type="number" inputmode="numeric" step="1" min="0" max="100000" required></label>
    <label class="field">Stock mínimo<input name="stock_minimo" type="number" inputmode="numeric" step="1" min="0" max="100000" required></label>
  </div>
  <div class="row-btns"><button class="btn" value="cancel" formnovalidate>Cancelar</button><button class="btn primary" value="ok">Guardar</button></div>
  <button class="link" id="prod-eliminar" value="eliminar" formnovalidate style="margin-top:16px;color:var(--red)">Eliminar producto</button>
</form></dialog>
<dialog id="dlg-repo"><form method="dialog" id="form-repo">
  <h3>Sumar stock</h3><p class="sub" id="repo-sub"></p>
  <input type="hidden" name="id">
  <label class="field">Unidades que entran<input name="cantidad" type="number" inputmode="numeric" step="1" min="1" max="10000" required></label>
  <label style="display:flex;gap:10px;align-items:center;margin-top:14px;font-size:14px;font-weight:600"><input type="checkbox" name="gasto" checked style="width:20px;height:20px;flex:none"><span>Registrar la compra como gasto <span id="repo-total" class="meta"></span></span></label>
  <div class="row-btns"><button class="btn" value="cancel" formnovalidate>Cancelar</button><button class="btn primary" value="ok">Sumar stock</button></div>
</form></dialog>`);

function abrirProducto(p) {
  const f = $('#form-prod'); f.reset();
  $('#vendi-cats').innerHTML = [...new Set(S.store.data.productos.map((x) => x.categoria))].map((c) => `<option value="${esc(c)}">`).join('');
  $('#prod-titulo').textContent = p ? 'Editar producto' : 'Nuevo producto';
  $('#prod-eliminar').hidden = !p;
  f.id.value = p ? p.id : '';
  f.nombre.value = p ? p.nombre : '';
  f.categoria.value = p ? p.categoria : '';
  f.costo.value = p ? p.costo.toFixed(2) : '';
  f.precio.value = p ? p.precio.toFixed(2) : '';
  f.stock.value = p ? p.stock : '0';
  f.stock_minimo.value = p ? p.stock_minimo : '5';
  pistaMargen();
  $('#dlg-prod').returnValue = ''; $('#dlg-prod').showModal();
}

function pistaMargen() {
  const f = $('#form-prod'); const c = parseFloat(f.costo.value); const pr = parseFloat(f.precio.value);
  $('#prod-margen').textContent = c >= 0 && pr > 0
    ? `Margen ${(((pr - c) / pr) * 100).toFixed(0)} % · ganas ${money(pr - c)} por unidad${pr < c ? ' · ¡vendes bajo el costo!' : ''}`
    : 'Escribe costo y precio para ver tu margen.';
}

function abrirReponer(p) {
  const f = $('#form-repo'); f.reset(); f.id.value = p.id; f.cantidad.value = '';
  $('#repo-sub').textContent = `${p.nombre} · hay ${p.stock}, mínimo ${p.stock_minimo}. Costo ${money(p.costo)} c/u.`;
  totalReponer();
  $('#dlg-repo').returnValue = ''; $('#dlg-repo').showModal();
}

function totalReponer() {
  const f = $('#form-repo'); const p = S.store.data.productos.find((x) => x.id === Number(f.id.value));
  const n = parseInt(f.cantidad.value, 10) || 0;
  $('#repo-total').textContent = p && n > 0 ? `(${money(p.costo * n)})` : '';
}

const inventario = {
  guardar(p) {
    if (S.store.modo === 'nube') {
      return S.store.rpc('vendi_guardar_producto', { p_id: p.id, p_nombre: p.nombre, p_categoria: p.categoria, p_costo: p.costo, p_precio: p.precio, p_stock: p.stock, p_stock_minimo: p.stock_minimo });
    }
    const d = S.store.data;
    const datos = { nombre: p.nombre, categoria: p.categoria || 'General', costo: r2(p.costo), precio: r2(p.precio), stock: p.stock, stock_minimo: p.stock_minimo };
    if (p.id) Object.assign(d.productos.find((x) => x.id === p.id), datos);
    else d.productos.push({ id: S.store.id(), ...datos });
    d.productos.sort((a, b) => a.nombre.localeCompare(b.nombre));
    return Promise.resolve();
  },
  async reponer(id, cantidad, gasto) {
    if (S.store.modo === 'nube') return S.store.rpc('vendi_reponer_stock', { p_producto_id: id, p_cantidad: cantidad, p_registrar_gasto: gasto });
    const p = S.store.data.productos.find((x) => x.id === id);
    p.stock += cantidad;
    if (gasto && p.costo * cantidad > 0) await S.store.registrarGasto(`Compra: ${p.nombre}`, 'Proveedores', r2(p.costo * cantidad));
  },
  eliminar(id) {
    S.cart.delete(id);
    if (S.store.modo === 'nube') return S.store.rpc('vendi_eliminar_producto', { p_id: id });
    S.store.data.productos = S.store.data.productos.filter((x) => x.id !== id);
    return Promise.resolve();
  },
};

$('#dlg-prod').addEventListener('close', () => {
  const rv = $('#dlg-prod').returnValue; const f = $('#form-prod');
  const id = f.id.value ? Number(f.id.value) : null;
  if (rv === 'eliminar' && id) {
    const p = S.store.data.productos.find((x) => x.id === id);
    if (confirm(`¿Eliminar «${p?.nombre}» del inventario? Las ventas pasadas se conservan.`)) accion(() => inventario.eliminar(id), 'Producto eliminado');
    return;
  }
  if (rv !== 'ok') return;
  accion(() => inventario.guardar({
    id, nombre: f.nombre.value.trim(), categoria: f.categoria.value.trim(),
    costo: parseFloat(f.costo.value), precio: parseFloat(f.precio.value),
    stock: parseInt(f.stock.value, 10), stock_minimo: parseInt(f.stock_minimo.value, 10),
  }), id ? 'Producto actualizado' : 'Producto agregado');
});
$('#dlg-repo').addEventListener('close', () => {
  if ($('#dlg-repo').returnValue !== 'ok') return;
  const f = $('#form-repo');
  accion(() => inventario.reponer(Number(f.id.value), parseInt(f.cantidad.value, 10), f.gasto.checked), 'Stock actualizado');
});

(async () => {
  S.store = await crearStore();
  render();
})();
