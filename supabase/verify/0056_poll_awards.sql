-- Verificación de la migración 0056 (premiación) contra una base que YA la tiene aplicada. Pegar entero
-- en el SQL editor de Supabase y ejecutar. No deja nada: termina SIEMPRE con un `raise exception` cuyo
-- mensaje es el informe; «=== N verificaciones, 0 con FALLA ===» es lo esperado.
do $verify$
declare
  v_admin uuid := (select id from public.profiles where is_admin order by created_at limit 1);
  v_a uuid := (select id from public.profiles where not is_admin order by created_at, id limit 1);
  v_b uuid := (select id from public.profiles where not is_admin order by created_at, id offset 1 limit 1);
  p_open uuid; p_closed uuid; p_awarded uuid;
  c_open uuid; c_closed uuid; c_awarded uuid;
  v_rep text[] := '{}';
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

  insert into public.polls (title, status) values ('T abierta', 'open') returning id into p_open;
  insert into public.polls (title, status) values ('T cerrada', 'closed') returning id into p_closed;
  insert into public.polls (title, status) values ('T premiada', 'awarded') returning id into p_awarded;
  insert into public.poll_categories (poll_id, name) values (p_open, 'T') returning id into c_open;
  insert into public.poll_categories (poll_id, name) values (p_closed, 'T') returning id into c_closed;
  insert into public.poll_categories (poll_id, name) values (p_awarded, 'T') returning id into c_awarded;
  -- En la cerrada gana v_b (2 a 1); en la premiada empatan v_a y v_b.
  insert into public.poll_votes (category_id, voter_id, nominee_id) values
    (c_open, v_a, v_b), (c_closed, v_a, v_b), (c_closed, v_b, v_b), (c_closed, v_admin, v_a),
    (c_awarded, v_a, v_b), (c_awarded, v_b, v_a);
  insert into public.poll_engravings (category_id, nominee_id, comment) values (c_awarded, v_b, 'x');

  v_rep := v_rep || pg_temp.line('abierta: un miembro no ve ganadores', pg_temp.attempt(v_a, format('select 1 from public.poll_winners(%L)', p_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('abierta: el admin tampoco', pg_temp.attempt(v_admin, format('select 1 from public.poll_winners(%L)', p_open)), 'ok:0');
  v_rep := v_rep || pg_temp.line('cerrada: un miembro no ve ganadores', pg_temp.attempt(v_a, format('select 1 from public.poll_winners(%L)', p_closed)), 'ok:0');
  v_rep := v_rep || pg_temp.line('cerrada: el admin ve la vista previa, con el más votado', pg_temp.attempt(v_admin, format('select 1 from public.poll_winners(%L) where nominee_id = %L', p_closed, v_b)), 'ok:1');
  v_rep := v_rep || pg_temp.line('…y nadie más que el más votado', pg_temp.attempt(v_admin, format('select 1 from public.poll_winners(%L)', p_closed)), 'ok:1');
  v_rep := v_rep || pg_temp.line('premiada: un miembro ve a los dos que empataron', pg_temp.attempt(v_a, format('select 1 from public.poll_winners(%L)', p_awarded)), 'ok:2');
  v_rep := v_rep || pg_temp.line('…con el texto elegido solo en la medalla de esa persona', pg_temp.attempt(v_a, format('select 1 from public.poll_winners(%L) where engraving is not null and nominee_id = %L', p_awarded, v_b)), 'ok:1');
  v_rep := v_rep || pg_temp.line('premiada: un miembro sigue sin ver los totales', pg_temp.attempt(v_a, format('select 1 from public.poll_results(%L)', p_awarded)), 'ok:0');
  v_rep := v_rep || pg_temp.line('premiada: no se vota', pg_temp.attempt(v_a, format('update public.poll_votes set nominee_id = voter_id where category_id = %L', c_awarded)), 'ok:0');
  v_rep := v_rep || pg_temp.line('un miembro no lee los textos elegidos', pg_temp.attempt(v_a, format('select 1 from public.poll_engravings where category_id = %L', c_awarded)), 'ok:0');
  v_rep := v_rep || pg_temp.line('…ni los elige', pg_temp.attempt(v_a, format('insert into public.poll_engravings values (%L, %L, %L)', c_closed, v_b, 'y')), 'err:42501');
  v_rep := v_rep || pg_temp.line('el admin los elige', pg_temp.attempt(v_admin, format('insert into public.poll_engravings values (%L, %L, %L)', c_closed, v_b, 'y')), 'ok:1');
  v_rep := v_rep || pg_temp.line('un miembro no publica los ganadores', pg_temp.attempt(v_a, format('update public.polls set status = %L where id = %L', 'awarded', p_closed)), 'ok:0');
  v_rep := v_rep || pg_temp.line('anon no puede leer nada',
    (has_table_privilege('anon', 'public.poll_engravings', 'select') or has_function_privilege('anon', 'public.poll_winners(uuid)', 'execute'))::text, 'false');

  raise exception E'\n%\n\n=== % verificaciones, % con FALLA ===', array_to_string(v_rep, E'\n'), array_length(v_rep, 1),
    (select count(*) from unnest(v_rep) l where l not like 'OK%');
end
$verify$;
