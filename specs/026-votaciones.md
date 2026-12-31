# 026 - Votaciones (JAPAWards 2026)

- **Estado:** In Progress
- **Rutas:** `/votaciones`, `/votaciones/[pollId]`, `/votaciones/[pollId]/admin`
- **Migraciones relacionadas:** `supabase/migrations/0053_polls.sql`
  (verificación: `supabase/verify/0053_polls.sql`)
- **Última actualización:** 2026-12-30

## 1. Resumen

Como integrante del grupo quiero votar los premios del año, eligiendo a un miembro por categoría,
para después tener una premiación. La primera votación es **JAPAWards 2026**, con 11 categorías.
La sección sirve para armar otras.

## 2. Alcance

### Incluye

- Lista de votaciones, en el menú ☰ y en la landing.
- Votar a cualquier miembro (también a uno mismo) en cada categoría; el voto se guarda al tocar a
  la persona y se puede cambiar o quitar mientras la votación esté abierta.
- Categorías que además piden un texto («Excusa del Año» pregunta «¿Cuál fue la excusa?»).
- Admin de cada votación: crearla, editarla, abrirla, cerrarla, reabrirla y borrarla; agregar,
  editar, ordenar y borrar categorías; ver los totales, los textos y quiénes votaron.

### No incluye (por ahora)

- Mostrar los ganadores al grupo dentro de la app (la premiación).
- Aviso automático al abrir una votación: se manda desde `/comunicaciones`.
- Opciones que no sean miembros, elegir a más de una persona y fecha de cierre automática.

## 3. Modelo de datos

> Ver `supabase/migrations/0053_polls.sql` para tablas, columnas y RLS.

- **El secreto lo garantiza la base.** De `poll_votes` cada uno lee solo sus filas, y el admin
  también. Los totales salen de `poll_results`, `poll_comments` y `poll_participation`, que validan
  `is_admin` y nunca dicen a quién votó cada persona. Quien tiene acceso directo a la base
  (Supabase) sí podría verlo.
- **Estados:** `draft` (solo la ve un admin, no se vota), `open`, `closed` (cada uno ve lo que votó).
- `comment_label` es a la vez la pregunta y el interruptor: sin él, la categoría no pide texto.
- La migración carga JAPAWards 2026 en borrador.

## 4. Diseño / flujo

1. Tocar «Votar» abre la grilla de miembros; elegir a uno llama a `castVote`, que hace un upsert
   por (categoría, votante). Cambiar de persona descarta el texto, que era sobre la anterior.
2. Si la votación se cerró con la pantalla abierta, RLS rechaza el voto y la acción lo explica.
3. Con «Actuar como» activo se guarda el voto del usuario real, y la pantalla lo avisa.

## 5. Criterios de aceptación

- [x] Un miembro no ve los borradores ni la pantalla de admin.
- [x] Un voto por persona y categoría; se puede cambiar y quitar solo con la votación abierta.
- [x] Nadie, tampoco un admin, puede leer por la API a quién votó otra persona.
- [x] Un miembro no ve totales, textos ajenos ni quiénes votaron.
- [x] Las categorías se pueden agregar, editar, ordenar y borrar; borrar avisa si se pierden votos.

## 6. Decisiones y tradeoffs

| Decisión | Alternativa descartada | Por qué |
|---|---|---|
| El admin ve totales, no votos individuales | Mostrarle quién votó a quién | El admin también es parte del grupo; alcanza con los totales para premiar. |
| Se puede votar a uno mismo | Excluirse de la lista | El pedido fue «cualquier miembro». |
| El admin ve quiénes votaron | Solo la cantidad | Sirve para insistirle a quien falta, sin decir a quién votó. |
| No se vota «actuando como» | Permitirlo como en el RSVP | Rompe el secreto del voto. |

## 7. Futuro / fuera de alcance

- La premiación: publicar los ganadores en la app, con sus medallas.

## 8. Changelog

- 2026-12-30: creada.
