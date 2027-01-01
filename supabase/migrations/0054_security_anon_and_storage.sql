-- Seguridad, parte 1. Se puede aplicar en cualquier momento: el código que ya
-- está publicado sigue funcionando igual. La parte 2 es la 0055.

-- 1) Sin iniciar sesión se podían ejecutar estas funciones por la API. Las dos
-- primeras no validan nada adentro: con el id de una persona devolvían las
-- direcciones y claves de sus suscripciones push, y con una dirección la
-- borraban. Postgres da EXECUTE a PUBLIC por defecto, por eso se revoca de los dos.
revoke execute on function public.get_push_subscriptions_for_users(uuid[]) from public, anon;
revoke execute on function public.prune_push_subscription(text) from public, anon;
revoke execute on function public.get_push_subscriber_ids() from public, anon;
revoke execute on function public.is_admin(uuid) from public, anon;
-- find_similar_profile_names queda abierta a propósito: la usa el alta de cuenta
-- (/login), que todavía no tiene sesión.

-- 2) La carpeta de cada avatar es el id de la persona, y cualquiera sin sesión
-- podía listarlas (de ahí salían los ids del punto 1). El bucket es público:
-- ver una foto por su URL no pasa por esta policy y sigue igual.
drop policy "Cualquiera ve avatares (bucket publico)" on storage.objects;
create policy "Cualquier logueado lista avatares"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars');

-- 3) Dentro del subselect, `name` sin calificar era events.name y no el del
-- archivo (mismo error que corrigió la 0034 en notification_sends). Entonces el
-- creador de un evento no podía borrar las fotos ajenas de su evento, y quien le
-- pusiera a su evento un nombre con el formato "<id del evento>/x" podía borrar
-- las fotos de TODOS los eventos.
drop policy "Uploader o creador del evento borra la foto en storage" on storage.objects;
create policy "Uploader o creador del evento borra la foto en storage"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'event-photos'
    and (
      owner = auth.uid()
      or exists (
        select 1 from public.events e
        where e.id::text = (storage.foldername(objects.name))[1]
          and e.created_by = auth.uid()
      )
    )
  );
