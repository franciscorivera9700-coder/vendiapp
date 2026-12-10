-- VendiAPP · funciones de inventario: crear/editar producto, reponer stock y eliminar producto.

create or replace function public.vendi_guardar_producto(p_id bigint, p_nombre text, p_categoria text, p_costo numeric, p_precio numeric, p_stock int, p_stock_minimo int)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if coalesce(length(trim(p_nombre)), 0) = 0 or length(p_nombre) > 60 then raise exception 'Escribe un nombre de hasta 60 caracteres'; end if;
  if length(coalesce(p_categoria, '')) > 30 then raise exception 'La categoría es demasiado larga'; end if;
  if p_costo is null or p_costo < 0 or p_costo > 10000 then raise exception 'Costo no válido'; end if;
  if p_precio is null or p_precio < 0 or p_precio > 10000 then raise exception 'Precio no válido'; end if;
  if p_stock is null or p_stock < 0 or p_stock > 100000 then raise exception 'Stock no válido'; end if;
  if p_stock_minimo is null or p_stock_minimo < 0 or p_stock_minimo > 100000 then raise exception 'Stock mínimo no válido'; end if;
  if p_id is null then
    if (select count(*) from public.vendi_productos) >= 300 then raise exception 'La demo admite hasta 300 productos'; end if;
    insert into public.vendi_productos (nombre, categoria, costo, precio, stock, stock_minimo)
    values (trim(p_nombre), coalesce(nullif(trim(p_categoria), ''), 'General'), round(p_costo, 2), round(p_precio, 2), p_stock, p_stock_minimo)
    returning id into v_id;
  else
    update public.vendi_productos
       set nombre = trim(p_nombre), categoria = coalesce(nullif(trim(p_categoria), ''), 'General'),
           costo = round(p_costo, 2), precio = round(p_precio, 2), stock = p_stock, stock_minimo = p_stock_minimo
     where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Producto no encontrado'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.vendi_reponer_stock(p_producto_id bigint, p_cantidad int, p_registrar_gasto boolean default true)
returns int language plpgsql security definer set search_path = '' as $$
declare v_p public.vendi_productos%rowtype;
begin
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > 10000 then raise exception 'Cantidad no válida'; end if;
  update public.vendi_productos set stock = stock + p_cantidad where id = p_producto_id returning * into v_p;
  if not found then raise exception 'Producto no encontrado'; end if;
  if p_registrar_gasto and v_p.costo * p_cantidad > 0 then
    insert into public.vendi_gastos (concepto, categoria, monto)
    values (left('Compra: ' || v_p.nombre, 80), 'Proveedores', round(v_p.costo * p_cantidad, 2));
  end if;
  return v_p.stock;
end $$;

create or replace function public.vendi_eliminar_producto(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.vendi_productos where id = p_id;
  if not found then raise exception 'Producto no encontrado'; end if;
end $$;

revoke all on function public.vendi_guardar_producto(bigint, text, text, numeric, numeric, int, int) from public;
revoke all on function public.vendi_reponer_stock(bigint, int, boolean) from public;
revoke all on function public.vendi_eliminar_producto(bigint) from public;
grant execute on function public.vendi_guardar_producto(bigint, text, text, numeric, numeric, int, int) to anon, authenticated;
grant execute on function public.vendi_reponer_stock(bigint, int, boolean) to anon, authenticated;
grant execute on function public.vendi_eliminar_producto(bigint) to anon, authenticated;
