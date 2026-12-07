-- Tareas: nueva tarea «Cocción» (quién cocinó), con varias personas como «Lavado de platos» y
-- «Orden de la sede».
--
-- Desde la 0012 cada fila de event_tasks es UNA asignación (una persona en una tarea), así que
-- «Lavado de platos», «Orden de la sede» y ahora «Cocción» admiten varias personas sin tocar la
-- estructura: no hay datos que migrar. Lo único que cambia es la lista de tipos permitidos.
-- «Cocción» no lleva insumo (la 0013 lo exige solo en «compra_insumos») ni cantidad (la 0051
-- la permite solo ahí). La duplicación de la misma persona en la misma tarea la evita la server
-- action (addTaskAssignee), igual que en las otras tareas sin insumo (ver 0014).
--
-- Ver specs/013-invitados-tareas-y-stats.md. Se revierte con
--   delete from public.event_tasks where task_type = 'coccion';  -- pierde quién cocinó
--   alter table public.event_tasks drop constraint event_tasks_task_type_check;
--   alter table public.event_tasks add constraint event_tasks_task_type_check
--     check (task_type in ('compra_insumos', 'lavado_platos', 'orden_sede', 'reserva_cancha'));

alter table public.event_tasks drop constraint event_tasks_task_type_check;
alter table public.event_tasks add constraint event_tasks_task_type_check
  check (task_type in ('compra_insumos', 'coccion', 'lavado_platos', 'orden_sede', 'reserva_cancha'));
