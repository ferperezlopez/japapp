-- Verificación de la migración 0053 (votaciones) contra una base que YA la tiene aplicada. Pegar
-- entero en el SQL editor de Supabase y ejecutar.
--
-- No deja nada: es un solo bloque DO que termina SIEMPRE con un `raise exception` cuyo mensaje es el
-- informe. El error «=== N verificaciones, 0 con FALLA ===» es lo esperado, y por él se deshace todo.
-- Usa a un admin y a dos miembros comunes cualesquiera de la base.
do $verify$
declare
  v_admin uuid := (select id from public.profiles where is_admin order by created_at limit 1);
  v_a uuid := (select id from public.profiles where not is_admin order by created_at, id limit 1);
  v_b uuid := (select id from public.profiles where not is_admin order by created_at, id offset 1 limit 1);
  p_draft uuid; p_open uuid; p_closed uuid;
  c_draft uuid; c_open uuid; c_closed uuid;
  v_rep text[] := '{}';
  v_vote constant text := 'insert into public.poll_votes (category_id, voter_id, nominee_id) values (%L, %L, %L)';
begin
  create function pg_temp.line(p_name text, p_got text, p_exp text) returns text language sql as $f$
    select case when p_got like p_exp then 'OK    ' else 'FALLA ' end || p_name || ' -> ' || coalesce(p_got, 'null')
      || case when p_got like p_exp then '' else '   (esperaba ' || p_exp || ')' end;
  $f$;
  -- Ejecuta como `authenticated` con el JWT de p_uid y SIEMPRE deshace. 'ok:<filas>' o 'err:<sqlstate>'.
  create function pg_temp.attempt(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare v_n bigint;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    execute p_sql;
    get diagnostics v_n = row_count;
    raise exception using errcode = 'P0001', message = 'ATTEMPT_DONE:' || v_n;
  exception when others then
    if sqlerrm like 'ATTEMPT_DONE:%' then return 'ok:' || split_part(sqlerrm, ':', 2); end if;
    return 'err:' || sqlstate;
  end $f$;

  insert into public.polls (title, status) values ('T borrador', 'draft') returning id into p_draft;
  insert into public.polls (title, status) values ('T abierta', 'open') returning id into p_open;
  insert into public.polls (title, status) values ('T cerrada', 'closed') returning id into p_closed;
  insert into public.poll_categories (poll_id, name) values (p_draft, 'T') returning id into c_draft;
  insert into public.poll_categories (poll_id, name, comment_label) values (p_open, 'T', '¿Cuál?') returning id into c_open;
  insert into public.poll_categories (poll_id, name) values (p_closed, 'T') returning id into c_closed;
  insert into public.poll_votes (category_id, voter_id, nominee_id, comment) values (c_open, v_a, v_b, 'x'), (c_closed, v_a, v_b, null);

  -- Quién ve qué
  v_rep := v_rep || pg_temp.line('un miembro no ve el borrador', pg_temp.attempt(v_a, format('select 1 from public.polls where id = %L', p_draft)), 'ok:0');
  v_rep := v_rep || pg_temp.line('…ni sus categorías', pg_temp.attempt(v_a, format('select 1 from public.poll_categories where id = %L', c_draft)), 'ok:0');
  v_rep := v_rep || pg_temp.line('…y el admin sí', pg_temp.attempt(v_admin, format('select 1 from public.polls p join public.poll_categories c on c.poll_id = p.id where p.id = %L', p_draft)), 'ok:1');
  v_rep := v_rep || pg_temp.line('un miembro ve la abierta y la cerrada', pg_temp.attempt(v_b, format('select 1 from public.poll_categories where id in (%L, %L)', c_open, c_closed)), 'ok:2');

  -- El voto es secreto
  v_rep := v_rep || pg_temp.line('cada uno ve su voto', pg_temp.attempt(v_a, format('select 1 from public.poll_votes where category_id = %L', c_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('otro miembro no lo ve', pg_temp.attempt(v_b, format('select 1 from public.poll_votes where category_id = %L', c_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('el admin tampoco', pg_temp.attempt(v_admin, format('select 1 from public.poll_votes where category_id = %L', c_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('el admin ve los totales', pg_temp.attempt(v_admin, format('select 1 from public.poll_results(%L) where votes = 1', p_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('…los textos', pg_temp.attempt(v_admin, format('select 1 from public.poll_comments(%L)', p_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('…y quiénes votaron', pg_temp.attempt(v_admin, format('select 1 from public.poll_participation(%L)', p_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('un miembro no ve nada de eso', pg_temp.attempt(v_a, format('select 1 from public.poll_results(%1$L) union all select 1 from public.poll_comments(%1$L) union all select 1 from public.poll_participation(%1$L)', p_open)), 'ok:0');

  -- Votar
  v_rep := v_rep || pg_temp.line('votar en la abierta', pg_temp.attempt(v_b, format(v_vote, c_open, v_b, v_a)), 'ok:1');
  v_rep := v_rep || pg_temp.line('votarse a uno mismo', pg_temp.attempt(v_b, format(v_vote, c_open, v_b, v_b)), 'ok:1');
  v_rep := v_rep || pg_temp.line('no se puede votar por otro', pg_temp.attempt(v_b, format(v_vote, c_open, v_admin, v_a)), 'err:42501');
  v_rep := v_rep || pg_temp.line('…ni siendo admin', pg_temp.attempt(v_admin, format(v_vote, c_open, v_b, v_a)), 'err:42501');
  v_rep := v_rep || pg_temp.line('no hay dos votos en una categoría', pg_temp.attempt(v_a, format(v_vote, c_open, v_a, v_a)), 'err:23505');
  v_rep := v_rep || pg_temp.line('cambiar el voto propio', pg_temp.attempt(v_a, format('update public.poll_votes set nominee_id = %L where category_id = %L', v_a, c_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('no se puede cambiar el de otro', pg_temp.attempt(v_b, format('update public.poll_votes set nominee_id = %L where category_id = %L', v_b, c_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('no se puede mudar el voto a una que no está abierta', pg_temp.attempt(v_a, format('update public.poll_votes set category_id = %L where category_id = %L', c_draft, c_open)), 'err:42501');
  v_rep := v_rep || pg_temp.line('quitar el voto propio', pg_temp.attempt(v_a, format('delete from public.poll_votes where category_id = %L', c_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('en borrador no se vota, ni el admin', pg_temp.attempt(v_admin, format(v_vote, c_draft, v_admin, v_a)), 'err:42501');
  v_rep := v_rep || pg_temp.line('cerrada: no se vota', pg_temp.attempt(v_b, format(v_vote, c_closed, v_b, v_a)), 'err:42501');
  v_rep := v_rep || pg_temp.line('cerrada: no se cambia', pg_temp.attempt(v_a, format('update public.poll_votes set nominee_id = %L where category_id = %L', v_a, c_closed)), 'ok:0');
  v_rep := v_rep || pg_temp.line('cerrada: no se quita', pg_temp.attempt(v_a, format('delete from public.poll_votes where category_id = %L', c_closed)), 'ok:0');

  -- Administrar
  v_rep := v_rep || pg_temp.line('un miembro no crea votaciones', pg_temp.attempt(v_a, format('insert into public.polls (title, created_by) values (%L, %L)', 'T', v_a)), 'err:42501');
  v_rep := v_rep || pg_temp.line('…ni las abre o cierra', pg_temp.attempt(v_a, format('update public.polls set status = %L where id = %L', 'closed', p_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('…ni agrega categorías', pg_temp.attempt(v_a, format('insert into public.poll_categories (poll_id, name) values (%L, %L)', p_open, 'T')), 'err:42501');
  v_rep := v_rep || pg_temp.line('…ni las edita', pg_temp.attempt(v_a, format('update public.poll_categories set name = %L where id = %L', 'T2', c_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('…ni las borra', pg_temp.attempt(v_a, format('delete from public.poll_categories where id = %L', c_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('el admin edita una categoría', pg_temp.attempt(v_admin, format('update public.poll_categories set name = %L where id = %L', 'T2', c_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('el admin borra una categoría con votos', pg_temp.attempt(v_admin, format('delete from public.poll_categories where id = %L', c_open)), 'ok:1');
  v_rep := v_rep || pg_temp.line('anon no puede leer nada',
    (has_table_privilege('anon', 'public.polls', 'select') or has_table_privilege('anon', 'public.poll_categories', 'select')
      or has_table_privilege('anon', 'public.poll_votes', 'select') or has_function_privilege('anon', 'public.poll_results(uuid)', 'execute'))::text, 'false');

  raise exception E'\n%\n\n=== % verificaciones, % con FALLA ===', array_to_string(v_rep, E'\n'), array_length(v_rep, 1),
    (select count(*) from unnest(v_rep) l where l not like 'OK%');
end
$verify$;
