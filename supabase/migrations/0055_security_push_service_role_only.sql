-- Seguridad, parte 2. Aplicar recién cuando esté PUBLICADO el código que manda los
-- avisos con service role (src/lib/push/send.ts). Con el código anterior, los
-- avisos dejarían de salir y de registrarse.

-- Un usuario logueado podía leer las suscripciones push de los demás, o borrarlas.
revoke execute on function public.get_push_subscriptions_for_users(uuid[]) from authenticated;
revoke execute on function public.prune_push_subscription(text) from authenticated;

-- Y podía mandarle a cualquiera un aviso con el texto y el link que quisiera,
-- firmado con el id de otra persona (sent_by). Ahora solo los crea el servidor.
drop policy "Cualquier logueado puede registrar un envío" on public.notification_sends;
drop policy "Cualquier logueado puede registrar destinatarios" on public.notification_recipients;
