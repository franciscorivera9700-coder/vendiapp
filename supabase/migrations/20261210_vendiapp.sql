-- VendiAPP · esquema, seguridad (RLS), funciones y datos de ejemplo
-- Todas las tablas usan el prefijo vendi_ para convivir con otros proyectos.

create table if not exists public.vendi_productos (
  id bigint generated always as identity primary key,
  nombre text not null,
  categoria text not null default 'General',
  costo numeric(10,2) not null check (costo >= 0),
  precio numeric(10,2) not null check (precio >= 0),
  stock int not null default 0 check (stock >= 0),
  stock_minimo int not null default 5,
  creado_en timestamptz not null default now()
);

create table if not exists public.vendi_clientes (
  id bigint generated always as identity primary key,
  nombre text not null,
  telefono text,
  por_cobrar numeric(10,2) not null default 0 check (por_cobrar >= 0),
  creado_en timestamptz not null default now()
);

create table if not exists public.vendi_ventas (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  total numeric(10,2) not null default 0,
  metodo text not null check (metodo in ('efectivo','transferencia','tarjeta','credito')),
  cliente_id bigint references public.vendi_clientes(id) on delete set null
);

create table if not exists public.vendi_venta_items (
  id bigint generated always as identity primary key,
  venta_id bigint not null references public.vendi_ventas(id) on delete cascade,
  producto_id bigint references public.vendi_productos(id) on delete set null,
  cantidad int not null check (cantidad > 0),
  precio_unit numeric(10,2) not null,
  costo_unit numeric(10,2) not null
);

create table if not exists public.vendi_gastos (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  concepto text not null,
  categoria text not null default 'Otros',
  monto numeric(10,2) not null check (monto > 0)
);

create table if not exists public.vendi_faq (
  id bigint generated always as identity primary key,
  orden int not null default 0,
  pregunta text not null,
  palabras_clave text[] not null default '{}',
  respuesta text not null
);

create index if not exists vendi_ventas_creado_idx on public.vendi_ventas (creado_en);
create index if not exists vendi_items_venta_idx on public.vendi_venta_items (venta_id);
create index if not exists vendi_items_producto_idx on public.vendi_venta_items (producto_id);
create index if not exists vendi_ventas_cliente_idx on public.vendi_ventas (cliente_id);

-- Seguridad: lectura pública (es una demo con datos ficticios).
-- Las escrituras solo pasan por funciones validadas (RPC), nunca directo a las tablas.
alter table public.vendi_productos   enable row level security;
alter table public.vendi_clientes    enable row level security;
alter table public.vendi_ventas      enable row level security;
alter table public.vendi_venta_items enable row level security;
alter table public.vendi_gastos      enable row level security;
alter table public.vendi_faq         enable row level security;

do $$
declare t text;
begin
  foreach t in array array['vendi_productos','vendi_clientes','vendi_ventas','vendi_venta_items','vendi_gastos','vendi_faq'] loop
    execute format('drop policy if exists "demo lectura" on public.%I', t);
    execute format('create policy "demo lectura" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Registrar una venta: valida stock, descuenta inventario y suma al saldo por cobrar si es a crédito.
create or replace function public.vendi_registrar_venta(p_items jsonb, p_metodo text, p_cliente_id bigint default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_total numeric := 0;
  v_it jsonb;
  v_cant int;
  v_p public.vendi_productos%rowtype;
begin
  if p_metodo not in ('efectivo','transferencia','tarjeta','credito') then
    raise exception 'Método de pago no válido';
  end if;
  if p_metodo = 'credito' and p_cliente_id is null then
    raise exception 'Elige un cliente para vender a crédito';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 40 then
    raise exception 'El carrito está vacío o es demasiado grande';
  end if;

  insert into public.vendi_ventas (total, metodo, cliente_id) values (0, p_metodo, p_cliente_id) returning id into v_id;

  for v_it in select * from jsonb_array_elements(p_items) loop
    v_cant := (v_it->>'cantidad')::int;
    if v_cant is null or v_cant < 1 or v_cant > 100 then
      raise exception 'Cantidad no válida';
    end if;
    select * into v_p from public.vendi_productos where id = (v_it->>'producto_id')::bigint for update;
    if not found then raise exception 'Producto no encontrado'; end if;
    if v_p.stock < v_cant then raise exception 'No hay stock suficiente de %', v_p.nombre; end if;

    insert into public.vendi_venta_items (venta_id, producto_id, cantidad, precio_unit, costo_unit)
    values (v_id, v_p.id, v_cant, v_p.precio, v_p.costo);
    update public.vendi_productos set stock = stock - v_cant where id = v_p.id;
    v_total := v_total + v_p.precio * v_cant;
  end loop;

  update public.vendi_ventas set total = v_total where id = v_id;
  if p_metodo = 'credito' then
    update public.vendi_clientes set por_cobrar = por_cobrar + v_total where id = p_cliente_id;
  end if;
  return v_id;
end $$;

create or replace function public.vendi_registrar_gasto(p_concepto text, p_categoria text, p_monto numeric)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare v_id bigint;
begin
  if p_monto is null or p_monto <= 0 or p_monto > 10000 then raise exception 'Monto no válido'; end if;
  if coalesce(length(trim(p_concepto)), 0) = 0 or length(p_concepto) > 80 then raise exception 'Escribe un concepto corto'; end if;
  insert into public.vendi_gastos (concepto, categoria, monto)
  values (trim(p_concepto), coalesce(nullif(trim(p_categoria), ''), 'Otros'), round(p_monto, 2))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.vendi_registrar_abono(p_cliente_id bigint, p_monto numeric)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare v_saldo numeric;
begin
  if p_monto is null or p_monto <= 0 then raise exception 'Monto no válido'; end if;
  update public.vendi_clientes
     set por_cobrar = greatest(por_cobrar - round(p_monto, 2), 0)
   where id = p_cliente_id
  returning por_cobrar into v_saldo;
  if not found then raise exception 'Cliente no encontrado'; end if;
  return v_saldo;
end $$;

-- Datos de ejemplo (ficticios). También sirve para reiniciar la demo.
create or replace function public.vendi_reiniciar_demo()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d int; k int; j int; n int; q int;
  v_ts timestamptz; v_met text; v_cli bigint; v_vid bigint; v_tot numeric;
  v_p public.vendi_productos%rowtype;
  v_cnt int;
  v_metodos text[] := array['efectivo','efectivo','transferencia','efectivo','tarjeta','credito'];
begin
  truncate public.vendi_venta_items, public.vendi_ventas, public.vendi_gastos,
           public.vendi_productos, public.vendi_clientes, public.vendi_faq restart identity cascade;

  insert into public.vendi_productos (nombre, categoria, costo, precio, stock, stock_minimo) values
    ('Arroz 1 kg','Abarrotes',0.95,1.20,48,10),
    ('Azúcar 1 kg','Abarrotes',0.88,1.10,30,10),
    ('Aceite 1 L','Abarrotes',2.20,2.75,6,8),
    ('Fideo 400 g','Abarrotes',0.62,0.85,40,10),
    ('Atún en lata','Abarrotes',1.20,1.60,22,8),
    ('Café molido 200 g','Abarrotes',2.90,3.80,4,5),
    ('Leche 1 L','Lácteos',0.85,1.05,18,12),
    ('Huevos (cubeta 30)','Lácteos',3.60,4.50,3,4),
    ('Pan (unidad)','Panadería',0.10,0.15,120,40),
    ('Galletas paquete','Snacks',0.22,0.35,60,15),
    ('Gaseosa 1.35 L','Bebidas',0.90,1.25,26,10),
    ('Agua 625 ml','Bebidas',0.30,0.50,50,12),
    ('Jabón de baño','Limpieza',0.65,0.90,15,6),
    ('Papel higiénico x4','Limpieza',1.85,2.40,9,6);

  insert into public.vendi_clientes (nombre, telefono) values
    ('Rosa M. (demo)', '000-000-0001'),
    ('Carlos Z. (demo)', '000-000-0002'),
    ('Lucía C. (demo)', '000-000-0003'),
    ('Jorge P. (demo)', '000-000-0004');

  select count(*) into v_cnt from public.vendi_productos;

  for d in 0..6 loop
    n := 7 + ((d * 5) % 6);
    for k in 1..n loop
      v_ts := date_trunc('day', now()) - make_interval(days => d)
              + make_interval(hours => 8 + (k % 11), mins => (k * 7 + d * 3) % 60);
      if v_ts > now() then
        v_ts := now() - make_interval(mins => 4 * k + 2);
      end if;
      v_met := v_metodos[1 + ((k + d) % 6)];
      v_cli := null;
      if v_met = 'credito' then
        select id into v_cli from public.vendi_clientes order by id offset ((k + d) % 4) limit 1;
      end if;
      insert into public.vendi_ventas (creado_en, total, metodo, cliente_id)
      values (v_ts, 0, v_met, v_cli) returning id into v_vid;
      v_tot := 0;
      for j in 1..(1 + ((k + d) % 3)) loop
        select * into v_p from public.vendi_productos order by id offset ((k * 3 + j * 5 + d) % v_cnt) limit 1;
        q := 1 + ((k + j) % 3);
        insert into public.vendi_venta_items (venta_id, producto_id, cantidad, precio_unit, costo_unit)
        values (v_vid, v_p.id, q, v_p.precio, v_p.costo);
        v_tot := v_tot + v_p.precio * q;
      end loop;
      update public.vendi_ventas set total = v_tot where id = v_vid;
    end loop;
  end loop;

  update public.vendi_clientes c
     set por_cobrar = coalesce((select sum(v.total) from public.vendi_ventas v
                                 where v.cliente_id = c.id and v.metodo = 'credito'), 0);

  insert into public.vendi_gastos (creado_en, concepto, categoria, monto) values
    (now() - interval '2 hours', 'Pago a proveedor de bebidas', 'Proveedores', 18.40),
    (now() - interval '1 hour', 'Bolsas plásticas', 'Insumos', 3.50),
    (now() - interval '1 day', 'Transporte de mercadería', 'Transporte', 6.00),
    (now() - interval '2 days', 'Pago a proveedor de abarrotes', 'Proveedores', 42.75),
    (now() - interval '3 days', 'Luz eléctrica', 'Servicios', 21.30),
    (now() - interval '4 days', 'Recarga de internet', 'Servicios', 10.00),
    (now() - interval '5 days', 'Pago a proveedor de lácteos', 'Proveedores', 25.20),
    (now() - interval '6 days', 'Limpieza del local', 'Otros', 5.00);

  insert into public.vendi_faq (orden, pregunta, palabras_clave, respuesta) values
    (1, '¿Qué es VendiAPP?', '{que es,vendiapp,para que sirve,app}',
     'VendiAPP ayuda a tiendas y microempresas a registrar ventas, controlar el inventario, saber cuánto les deben y calcular precios. Todo queda guardado en la nube con Supabase.'),
    (2, '¿Cómo registro una venta?', '{registrar venta,vender,cobrar,nueva venta,como vendo}',
     'Ve a la pestaña Vender, toca los productos para sumarlos al carrito, elige cómo te pagaron y presiona Cobrar. El stock se descuenta solo.'),
    (3, '¿Cómo vendo a crédito?', '{credito,a credito,fiar,prestar,me paga despues}',
     'En Vender elige el método Crédito y luego el cliente. El valor se suma a lo que ese cliente te debe, y lo ves en la pestaña Clientes.'),
    (4, '¿Cómo registro un abono de un cliente?', '{abono,abonar,me pagaron,pago cliente,cobrar deuda}',
     'En Clientes toca al cliente y escribe cuánto te pagó. Su saldo por cobrar baja al instante.'),
    (5, '¿Cómo calculo el precio de venta?', '{precio,calcular precio,cuanto cobrar,margen,precio de venta}',
     'En la pestaña Precios escribe el costo y el margen que quieres ganar. La fórmula es: precio = costo ÷ (1 − margen). Con costo $1 y margen 25 %, el precio es $1,33.'),
    (6, '¿Qué diferencia hay entre margen y recargo?', '{diferencia,recargo,markup,margen y recargo}',
     'El margen se calcula sobre el precio de venta; el recargo, sobre el costo. Un recargo de 25 % sobre $1 da $1,25, pero eso es solo un 20 % de margen.'),
    (7, '¿Qué es el stock mínimo?', '{stock minimo,minimo,reponer,alerta,inventario bajo}',
     'Es la cantidad por debajo de la cual VendiAPP te avisa que debes reponer. Lo ves marcado en Inventario y en el Inicio.'),
    (8, '¿Cómo registro un gasto?', '{gasto,registrar gasto,pague,egreso,proveedor}',
     'En el Inicio presiona Registrar gasto, escribe el concepto y el monto. Se resta en el saldo del día.'),
    (9, '¿Mis datos están seguros?', '{seguro,seguridad,datos,privacidad,quien ve}',
     'En esta demo todos los datos son ficticios. Las tablas tienen Row Level Security y solo se escribe mediante funciones validadas en Supabase.'),
    (10, '¿Cómo reinicio la demo?', '{reiniciar,reset,borrar,empezar de nuevo,restaurar}',
     'En el Inicio, al final, toca Reiniciar demo. Vuelven los datos de ejemplo.');
end $$;

revoke all on function public.vendi_registrar_venta(jsonb, text, bigint) from public;
revoke all on function public.vendi_registrar_gasto(text, text, numeric) from public;
revoke all on function public.vendi_registrar_abono(bigint, numeric) from public;
revoke all on function public.vendi_reiniciar_demo() from public;
grant execute on function public.vendi_registrar_venta(jsonb, text, bigint) to anon, authenticated;
grant execute on function public.vendi_registrar_gasto(text, text, numeric) to anon, authenticated;
grant execute on function public.vendi_registrar_abono(bigint, numeric) to anon, authenticated;
grant execute on function public.vendi_reiniciar_demo() to anon, authenticated;

select public.vendi_reiniciar_demo();
