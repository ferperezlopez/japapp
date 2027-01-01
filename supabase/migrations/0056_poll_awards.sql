-- Premiación de las votaciones (specs/026-votaciones.md).
--
--   · Estado nuevo «awarded»: la votación terminó y los ganadores están publicados para el grupo.
--   · poll_engravings: el texto elegido por un admin para la medalla de cada ganador (la excusa). Va en
--     una tabla aparte, y no en poll_categories, porque esa la lee todo el grupo antes de la premiación.
--   · poll_winners(): los ganadores de cada categoría. Al grupo le responde solo con la votación en
--     «awarded»; a un admin también con la votación cerrada, para la vista previa. Nunca devuelve
--     cuántos votos tuvo cada uno.
--
-- Se revierte con:
--   drop function public.poll_winners(uuid);
--   drop table public.poll_engravings;
--   update public.polls set status = 'closed' where status = 'awarded';
--   alter table public.polls drop constraint polls_status_check;
--   alter table public.polls add constraint polls_status_check check (status in ('draft', 'open', 'closed'));

alter table public.polls drop constraint polls_status_check;
alter table public.polls add constraint polls_status_check
  check (status in ('draft', 'open', 'closed', 'awarded'));

create table public.poll_engravings (
  category_id uuid not null references public.poll_categories (id) on delete cascade,
  -- El texto es sobre esta persona: si cambia quién gana, no se muestra en la medalla de otra.
  nominee_id uuid not null references public.profiles (id) on delete cascade,
  comment text not null check (comment = btrim(comment) and char_length(comment) between 1 and 200),
  primary key (category_id, nominee_id)
);

create index poll_engravings_nominee_idx on public.poll_engravings (nominee_id);

alter table public.poll_engravings enable row level security;
revoke all on public.poll_engravings from anon, authenticated;
grant select, insert, update, delete on public.poll_engravings to authenticated;

create policy "Solo un admin ve y elige los textos de las medallas"
  on public.poll_engravings for all to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

-- Con empate en el primer puesto devuelve una fila por ganador.
create or replace function public.poll_winners(p_poll uuid)
returns table (category_id uuid, nominee_id uuid, engraving text)
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select v.category_id, v.nominee_id,
      rank() over (partition by v.category_id order by count(*) desc) as pos
    from public.poll_votes v
    join public.poll_categories c on c.id = v.category_id
    join public.polls p on p.id = c.poll_id
    where p.id = p_poll
      and (p.status = 'awarded' or (p.status = 'closed' and public.is_admin(auth.uid())))
    group by v.category_id, v.nominee_id
  )
  select r.category_id, r.nominee_id, e.comment
  from ranked r
  left join public.poll_engravings e
    on e.category_id = r.category_id and e.nominee_id = r.nominee_id
  where r.pos = 1;
$$;

revoke all on function public.poll_winners(uuid) from public, anon;
grant execute on function public.poll_winners(uuid) to authenticated;
