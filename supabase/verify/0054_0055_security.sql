-- Verificación de las migraciones 0054 y 0055 (seguridad) contra una base que YA las tiene
-- aplicadas. Pegar entero en el SQL editor de Supabase y ejecutar. Con solo la 0054 aplicada, las
-- líneas que empiezan con «0055» dan FALLA: es lo esperado.
--
-- No deja nada: es un solo bloque DO que termina SIEMPRE con un `raise exception` cuyo mensaje es el
-- informe. El error «=== N verificaciones, 0 con FALLA ===» es lo esperado, y por él se deshace todo.
-- No borra archivos: las policies de Storage se prueban leyendo su condición con filas de mentira.
do $verify$
declare
  v_a uuid := (select id from public.profiles where not is_admin order by created_at, id limit 1);
  v_b uuid := (select id from public.profiles where not is_admin order by created_at, id offset 1 limit 1);
  v_mine uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_rep text[] := '{}';
  v_fn text;
  v_del text := 'select 1 from (values (%L, null::uuid)) as objects(name, owner) where %s';
  v_cond text := (select replace(qual, '(bucket_id = ''event-photos''::text)', 'true') from pg_policies
    where schemaname = 'storage' and policyname = 'Uploader o creador del evento borra la foto en storage');
begin
  create function pg_temp.line(p_name text, p_got text, p_exp text) returns text language sql as $f$
    select case when p_got like p_exp then 'OK    ' else 'FALLA ' end || p_name || ' -> ' || coalesce(p_got, 'null')
      || case when p_got like p_exp then '' else '   (esperaba ' || p_exp || ')' end;
  $f$;
  -- Ejecuta con el rol y el JWT dados y SIEMPRE deshace. 'ok:<filas>' o 'err:<sqlstate>'.
  create function pg_temp.attempt(p_role text, p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare v_n bigint;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', p_role)::text, true);
    perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
    perform set_config('role', p_role, true);
    execute p_sql;
    get diagnostics v_n = row_count;
    raise exception using errcode = 'P0001', message = 'ATTEMPT_DONE:' || v_n;
  exception when others then
    if sqlerrm like 'ATTEMPT_DONE:%' then return 'ok:' || split_part(sqlerrm, ':', 2); end if;
    return 'err:' || sqlstate;
  end $f$;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (v_b, 'https://verify.test/1', 'p', 'a');
  insert into public.events (id, name, event_date, created_by) values
    (v_mine, v_mine || '/x', now() + interval '1 day', v_a),
    (v_other, 'T ajeno', now() + interval '1 day', v_b);

  foreach v_fn in array array['public.get_push_subscriptions_for_users(uuid[])', 'public.prune_push_subscription(text)',
      'public.get_push_subscriber_ids()', 'public.is_admin(uuid)'] loop
    v_rep := v_rep || pg_temp.line('sin sesión no se ejecuta ' || v_fn, has_function_privilege('anon', v_fn, 'execute')::text, 'false');
  end loop;
  v_rep := v_rep || pg_temp.line('el alta sigue avisando por nombres parecidos', pg_temp.attempt('anon', null, $q$select * from public.find_similar_profile_names('zzzz')$q$), 'ok:%');
  v_rep := v_rep || pg_temp.line('sin sesión no se listan avatares', pg_temp.attempt('anon', null, $q$select 1 from storage.objects where bucket_id = 'avatars'$q$), 'ok:0');
  v_rep := v_rep || pg_temp.line('un miembro sigue usando is_admin (policies)', pg_temp.attempt('authenticated', v_a, format('select public.is_admin(%L)', v_a)), 'ok:1');

  v_rep := v_rep || pg_temp.line('el creador borra las fotos de su evento', pg_temp.attempt('authenticated', v_a, format(v_del, v_mine || '/f.jpg', v_cond)), 'ok:1');
  v_rep := v_rep || pg_temp.line('…pero no las de otro, aunque el nombre del evento sea «<id>/x»', pg_temp.attempt('authenticated', v_a, format(v_del, v_other || '/f.jpg', v_cond)), 'ok:0');

  v_rep := v_rep || pg_temp.line('0055: un miembro no lee suscripciones ajenas', pg_temp.attempt('authenticated', v_a, format('select * from public.get_push_subscriptions_for_users(array[%L]::uuid[])', v_b)), 'err:42501');
  v_rep := v_rep || pg_temp.line('0055: …ni las borra', pg_temp.attempt('authenticated', v_a, $q$select public.prune_push_subscription('https://verify.test/1')$q$), 'err:42501');
  v_rep := v_rep || pg_temp.line('0055: …ni crea avisos', pg_temp.attempt('authenticated', v_a, $q$insert into public.notification_sends (kind, title, body, url) values ('evento_nuevo', 'T', 'T', '/')$q$), 'err:42501');
  v_rep := v_rep || pg_temp.line('el servidor sí lee suscripciones', pg_temp.attempt('service_role', null, format('select * from public.get_push_subscriptions_for_users(array[%L]::uuid[]) where endpoint = %L', v_b, 'https://verify.test/1')), 'ok:1');
  v_rep := v_rep || pg_temp.line('…y crea avisos', pg_temp.attempt('service_role', null, $q$insert into public.notification_sends (kind, title, body, url) values ('evento_nuevo', 'T', 'T', '/')$q$), 'ok:1');

  raise exception E'\n%\n\n=== % verificaciones, % con FALLA ===', array_to_string(v_rep, E'\n'), array_length(v_rep, 1),
    (select count(*) from unnest(v_rep) l where l not like 'OK%');
end
$verify$;
