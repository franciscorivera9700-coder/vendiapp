# VendiAPP

Ventas, inventario, clientes y precios para tiendas de barrio y microempresas, con **Supabase** como backend.
Proyecto creado para el **Supabase Builder Day** (10 de diciembre de 2026).

## Qué hace

- **Inicio:** ventas del día por método de pago, gastos, saldo, ganancia estimada, lo que te deben, gráfico de 7 días, productos por reponer y movimientos de hoy.
- **Vender:** carrito con búsqueda; cobra en efectivo, transferencia, tarjeta o a crédito. El stock se descuenta en la base de datos.
- **Inventario:** valor a costo y a precio de venta, margen por producto y filtro de productos por reponer.
- **Clientes:** saldo por cobrar de cada cliente y registro de abonos.
- **Precios:** calculadora de precio según costo y margen (precio = costo ÷ (1 − margen)), redondeado a 5 centavos.
- **Asistente:** chatbot de **preguntas y respuestas programadas** (sin IA). Responde preguntas frecuentes guardadas en la tabla `vendi_faq` y preguntas sobre tus números (ventas de hoy, qué reponer, quién te debe, lo más vendido, gastos, ganancia) calculadas con los datos de Supabase.

Todos los datos son **ficticios** (productos de tienda, clientes “demo”).

## Stack

- HTML, CSS y JavaScript sin framework (sin dependencias que instalar).
- [supabase-js](https://github.com/supabase/supabase-js) cargado desde CDN.
- Supabase Postgres: tablas `vendi_*`, Row Level Security y funciones RPC con validación.
- Despliegue en Vercel.

## Seguridad

- Row Level Security activado en todas las tablas: el público solo puede **leer**.
- Toda escritura pasa por funciones `security definer` que validan los datos: `vendi_registrar_venta`, `vendi_registrar_gasto`, `vendi_registrar_abono` y `vendi_reiniciar_demo`.
- El repositorio no contiene URLs ni claves: `scripts/build.mjs` genera `config.js` a partir de variables de entorno.
- Si la app no puede conectarse a Supabase, funciona en **modo demo local** con los mismos datos de ejemplo.

## Cómo ejecutarlo

1. Crea un proyecto en Supabase y ejecuta `supabase/migrations/20261210_vendiapp.sql` en el SQL Editor. Esto crea las tablas, las políticas, las funciones y carga los datos de ejemplo.
2. Copia tu Project URL y tu publishable key (Project Settings → API Keys).
3. En local: copia `src/config.example.js` como `src/config.js`, complétalo y abre `src/index.html` con cualquier servidor estático (por ejemplo `npx serve src`).
4. En Vercel: importa el repositorio y define las variables `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`. La configuración de build ya está en `vercel.json`.

## Estructura

```
src/            app (index.html, styles.css, app.js, data.js, chatbot.js)
scripts/        build.mjs: copia src/ a dist/ y genera config.js desde el entorno
supabase/       migración SQL con esquema, RLS, funciones y datos de ejemplo
vercel.json     build y headers para Vercel
```

## Licencia

MIT
