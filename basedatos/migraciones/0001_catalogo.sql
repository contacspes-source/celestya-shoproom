-- =============================================================
-- 0001 · Catálogo
--
-- Base de datos: Cloudflare D1 (SQLite).
-- Cómo aplicarla: Cloudflare → Storage & databases → D1 →
-- celestya → Console → pega TODO este archivo → Execute.
--
-- Categorías, marcas, productos y sus variantes (talla, color,
-- modelo…). Reglas que cumple la base aunque el código falle:
--
--   · El costo vive en su propia tabla (variante_costo). El sitio
--     público solo lee la vista catalogo_publico, que no tiene
--     costos ni nada oculto.
--   · Ningún precio puede quedar por debajo del costo.
--   · Dar de baja un producto no lo borra: publicado = 0.
--
-- Dinero en CENTAVOS de peso mexicano (enteros): $499.90 = 49990.
-- Así no hay errores de redondeo. El costo en dólares, el tipo de
-- cambio y los envíos llegan en la fase de importación.
--
-- Esta migración ya aplicada NUNCA se edita: se corrige con otra.
-- =============================================================

-- Una clave es lo que va en la dirección: "tenis-nike-air-max".
-- Solo minúsculas, números y guiones sueltos en medio.

create table categoria (
  id         integer primary key,
  clave      text not null unique check (
               length(clave) between 1 and 60
               and clave not glob '*[^a-z0-9-]*'
               and clave not like '-%' and clave not like '%-' and clave not like '%--%'),
  nombre     text not null check (length(trim(nombre)) between 1 and 80),
  orden      integer not null default 0,
  publicado  integer not null default 1 check (publicado in (0, 1))
) strict;

create table marca (
  id         integer primary key,
  nombre     text not null unique collate nocase check (length(trim(nombre)) between 1 and 80),
  creado_en  text not null default (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) strict;

create table producto (
  id             integer primary key,
  categoria_id   integer not null references categoria (id),
  marca_id       integer references marca (id),
  nombre         text not null check (length(trim(nombre)) between 1 and 120),
  clave          text not null unique check (
                   length(clave) between 1 and 140
                   and clave not glob '*[^a-z0-9-]*'
                   and clave not like '-%' and clave not like '%-' and clave not like '%--%'),
  descripcion    text check (length(descripcion) <= 2000),
  -- 'existencia' = disponible ya; 'encargo' = se pide con anticipo
  modo           text not null default 'encargo' check (modo in ('existencia', 'encargo')),
  -- nombre del archivo de la foto (sin carpetas ni "../"): "tenis-1.webp"
  foto           text check (
                   length(foto) between 6 and 180
                   and foto not glob '*[^a-z0-9._-]*'
                   and foto not like '.%'
                   and (foto like '%.webp' or foto like '%.jpg' or foto like '%.jpeg' or foto like '%.png')),
  peso_gramos    integer check (peso_gramos > 0),
  -- baja lógica: 0 = oculto del sitio, conserva su historial
  publicado      integer not null default 0 check (publicado in (0, 1)),
  creado_en      text not null default (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  actualizado_en text not null default (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) strict;

create table variante (
  id               integer primary key,
  producto_id      integer not null references producto (id) on delete cascade,
  nombre           text not null check (length(trim(nombre)) between 1 and 80),  -- "Talla M · Negro", "Único"…
  sku              text unique check (length(sku) between 1 and 60),
  upc              text check (length(upc) between 8 and 14 and upc not glob '*[^0-9]*'),
  precio_centavos  integer not null check (precio_centavos > 0),
  disponible       integer not null default 1 check (disponible in (0, 1)),
  orden            integer not null default 0,
  creado_en        text not null default (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  actualizado_en   text not null default (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  unique (producto_id, nombre)
) strict;

-- Lo que cuesta cada variante y dónde se compra. Ninguna ruta
-- pública del Worker lee esta tabla.
create table variante_costo (
  variante_id     integer primary key references variante (id) on delete cascade,
  costo_centavos  integer not null check (costo_centavos >= 0),
  enlace_origen   text check (length(enlace_origen) <= 1000 and enlace_origen like 'https://%'),
  actualizado_en  text not null default (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) strict;

create index producto_categoria_idx on producto (categoria_id) where publicado = 1;
create index producto_marca_idx     on producto (marca_id);
create index variante_producto_idx  on variante (producto_id);


-- -------------------------------------------------------------
-- Marca de tiempo automática al modificar
-- -------------------------------------------------------------
create trigger producto_actualizado after update on producto
begin
  update producto set actualizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') where id = new.id;
end;

create trigger variante_actualizada after update on variante
begin
  update variante set actualizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') where id = new.id;
end;

create trigger variante_costo_actualizado after update on variante_costo
begin
  update variante_costo set actualizado_en = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') where variante_id = new.variante_id;
end;


-- -------------------------------------------------------------
-- Regla: ningún precio por debajo del costo
-- Para bajar costo y precio juntos: primero el costo, luego el precio.
-- -------------------------------------------------------------
create trigger precio_no_menor_al_costo_insertar before insert on variante_costo
when new.costo_centavos > (select precio_centavos from variante where id = new.variante_id)
begin
  select raise(abort, 'El costo no puede ser mayor que el precio de venta');
end;

create trigger precio_no_menor_al_costo_costo before update of costo_centavos on variante_costo
when new.costo_centavos > (select precio_centavos from variante where id = new.variante_id)
begin
  select raise(abort, 'El costo no puede ser mayor que el precio de venta');
end;

create trigger precio_no_menor_al_costo_precio before update of precio_centavos on variante
when new.precio_centavos < (select costo_centavos from variante_costo where variante_id = new.id)
begin
  select raise(abort, 'El precio de venta no puede ser menor que el costo');
end;


-- -------------------------------------------------------------
-- Lo único que ve el público: productos publicados, de categorías
-- publicadas, con sus variantes. Sin costos ni enlaces de compra.
-- -------------------------------------------------------------
create view catalogo_publico as
select
  p.id              as producto_id,
  p.clave           as producto_clave,
  p.nombre          as producto,
  p.descripcion     as descripcion,
  p.modo            as modo,
  p.foto            as foto,
  c.clave           as categoria_clave,
  c.nombre          as categoria,
  m.nombre          as marca,
  v.id              as variante_id,
  v.nombre          as variante,
  v.precio_centavos as precio_centavos,
  v.disponible      as disponible
from producto p
join categoria c on c.id = p.categoria_id and c.publicado = 1
left join marca m on m.id = p.marca_id
join variante v on v.producto_id = p.id
where p.publicado = 1
order by c.orden, p.nombre, v.orden, v.id;
