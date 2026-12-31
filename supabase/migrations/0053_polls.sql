-- Votaciones (specs/026-votaciones.md). La primera es «JAPAWards 2026».
--
--   polls            una votación, con su estado: borrador, abierta o cerrada.
--   poll_categories  sus categorías; las edita un admin.
--   poll_votes       un voto por persona por categoría.
--
-- EL VOTO ES SECRETO, también en la API: la única policy de SELECT de poll_votes deja leer el voto
-- PROPIO, y no hay una para el admin. Los totales salen de tres funciones security definer que
-- validan is_admin adentro y nunca devuelven a quién votó cada persona.
--
-- Se revierte con (pierde los votos):
--   drop function public.poll_results(uuid), public.poll_comments(uuid), public.poll_participation(uuid);
--   drop table public.poll_votes, public.poll_categories, public.polls;
--   drop function private.poll_is_visible(uuid), private.poll_category_is_open(uuid);

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 80),
  description text check (char_length(description) between 1 and 500),
  -- draft: solo la ve un admin. open: se vota. closed: no se vota más.
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.poll_categories (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  emoji text check (char_length(emoji) between 1 and 16),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  description text check (char_length(description) between 1 and 500),
  -- Si tiene texto, junto con la persona se puede escribir algo, y esto es lo que se pide
  -- (por ejemplo «¿Cuál fue la excusa?»). null: la categoría solo pide elegir a una persona.
  comment_label text check (char_length(comment_label) between 1 and 80),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index poll_categories_poll_idx on public.poll_categories (poll_id, position);

create table public.poll_votes (
  category_id uuid not null references public.poll_categories (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  nominee_id uuid not null references public.profiles (id) on delete cascade,
  comment text check (comment = btrim(comment) and char_length(comment) between 1 and 200),
  updated_at timestamptz not null default now(),
  primary key (category_id, voter_id)
);

create index poll_votes_voter_idx on public.poll_votes (voter_id);
create index poll_votes_nominee_idx on public.poll_votes (nominee_id);

-- ===================== ayudantes de las policies =====================
create or replace function private.poll_is_visible(p_poll uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.polls p
    where p.id = p_poll and (p.status <> 'draft' or public.is_admin(auth.uid()))
  );
$$;

create or replace function private.poll_category_is_open(p_category uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.poll_categories c
    join public.polls p on p.id = c.poll_id
    where c.id = p_category and p.status = 'open'
  );
$$;

revoke all on function private.poll_is_visible(uuid), private.poll_category_is_open(uuid) from public, anon;
grant execute on function private.poll_is_visible(uuid), private.poll_category_is_open(uuid) to authenticated;

-- ===================== permisos =====================
alter table public.polls enable row level security;
alter table public.poll_categories enable row level security;
alter table public.poll_votes enable row level security;

revoke all on public.polls, public.poll_categories, public.poll_votes from anon, authenticated;
grant select, insert, update, delete on public.polls, public.poll_categories, public.poll_votes to authenticated;

create policy "Los borradores solo los ve un admin"
  on public.polls for select to authenticated
  using (status <> 'draft' or public.is_admin(auth.uid()));
create policy "Un admin crea votaciones"
  on public.polls for insert to authenticated
  with check (public.is_admin(auth.uid()) and created_by = auth.uid());
create policy "Un admin edita votaciones"
  on public.polls for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy "Un admin borra votaciones"
  on public.polls for delete to authenticated
  using (public.is_admin(auth.uid()));

create policy "Las categorias se ven si se ve la votacion"
  on public.poll_categories for select to authenticated
  using (private.poll_is_visible(poll_id));
create policy "Un admin crea categorias"
  on public.poll_categories for insert to authenticated
  with check (public.is_admin(auth.uid()));
create policy "Un admin edita categorias"
  on public.poll_categories for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy "Un admin borra categorias"
  on public.poll_categories for delete to authenticated
  using (public.is_admin(auth.uid()));

-- Cada uno ve, pone, cambia y saca solo su voto, y solo con la votación abierta.
create policy "Cada uno ve solo su voto"
  on public.poll_votes for select to authenticated
  using (voter_id = auth.uid());
create policy "Cada uno vota por si mismo con la votacion abierta"
  on public.poll_votes for insert to authenticated
  with check (voter_id = auth.uid() and private.poll_category_is_open(category_id));
create policy "Cada uno cambia su voto con la votacion abierta"
  on public.poll_votes for update to authenticated
  using (voter_id = auth.uid() and private.poll_category_is_open(category_id))
  with check (voter_id = auth.uid() and private.poll_category_is_open(category_id));
create policy "Cada uno saca su voto con la votacion abierta"
  on public.poll_votes for delete to authenticated
  using (voter_id = auth.uid() and private.poll_category_is_open(category_id));

-- ===================== lo que ve el admin =====================
-- Las tres devuelven 0 filas a quien no es admin.

-- Votos por persona en cada categoría.
create or replace function public.poll_results(p_poll uuid)
returns table (category_id uuid, nominee_id uuid, votes integer)
language sql stable security definer set search_path = '' as $$
  select v.category_id, v.nominee_id, count(*)::integer
  from public.poll_votes v
  join public.poll_categories c on c.id = v.category_id
  where c.poll_id = p_poll and public.is_admin(auth.uid())
  group by v.category_id, v.nominee_id;
$$;

-- Textos escritos (las excusas), sin decir quién escribió cada uno. Van en orden alfabético para
-- que el orden no delate a quien votó último.
create or replace function public.poll_comments(p_poll uuid)
returns table (category_id uuid, nominee_id uuid, comment text)
language sql stable security definer set search_path = '' as $$
  select v.category_id, v.nominee_id, v.comment
  from public.poll_votes v
  join public.poll_categories c on c.id = v.category_id
  where c.poll_id = p_poll and c.comment_label is not null and v.comment is not null
    and public.is_admin(auth.uid())
  order by v.category_id, v.nominee_id, v.comment;
$$;

-- Quiénes votaron y en cuántas categorías (no en cuáles ni a quién).
create or replace function public.poll_participation(p_poll uuid)
returns table (voter_id uuid, votes integer)
language sql stable security definer set search_path = '' as $$
  select v.voter_id, count(*)::integer
  from public.poll_votes v
  join public.poll_categories c on c.id = v.category_id
  where c.poll_id = p_poll and public.is_admin(auth.uid())
  group by v.voter_id;
$$;

revoke all on function public.poll_results(uuid), public.poll_comments(uuid), public.poll_participation(uuid)
  from public, anon;
grant execute on function public.poll_results(uuid), public.poll_comments(uuid), public.poll_participation(uuid)
  to authenticated;

-- ===================== JAPAWards 2026 (en borrador: la abre un admin) =====================
with awards as (
  insert into public.polls (title, description)
  values ('JAPAWards 2026', 'Los premios del año. Elegí a quién le va cada medalla.')
  returning id
)
insert into public.poll_categories (poll_id, position, emoji, name, description, comment_label)
select awards.id, c.position, c.emoji, c.name, c.description, c.comment_label
from awards, (values
  (1, '🥩', 'Mano de Hierro', 'Para el parrillero del año, el que más veces agarró la pinza. Medalla de oro indiscutida.', null),
  (2, '🧊', 'Sommelier del Hielo', 'Para el más confiable con las bebidas: nunca falta el hielo, el fernet está bien cargado y la cerveza llega fría.', null),
  (3, '🕐', 'Llegó con la Carne', 'Para el que siempre cae justo cuando se sirve. Lo que no se sabe es si es timing perfecto o talento.', null),
  (4, '🧽', 'Premio Houdini', 'Para el que desaparece a la hora de lavar. Nadie lo vio irse.', null),
  (5, '🗣️', 'Opinólogo de Parrilla', 'Para el que comenta el fuego, el punto y la leña sin tocar nunca la pinza: «yo le hubiera puesto más brasa».', null),
  (6, '🦴', 'Lesionado del Año', 'Para el de la rodilla, la espalda o la contractura de pádel. Es el homenaje a los 40.', null),
  (7, '🌙', 'Sobremesa Infinita', 'Para el último en irse. Sigue charlando a las 4 AM con el carbón apagado.', null),
  (8, '💸', 'Vaquita Pendiente', 'Para el que «después te transfiero».', null),
  (9, '💰', 'Tesorero de Hierro', 'Para el que cobra a todos.', null),
  (10, '📝', 'Excusa del Año', 'Para la mejor excusa para faltar. La ganadora se graba en la medalla.', '¿Cuál fue la excusa?'),
  (11, '🪑', 'Ave Fénix', 'Para el que se durmió en la reposera y volvió a la mesa como si nada.', null)
) as c (position, emoji, name, description, comment_label);
