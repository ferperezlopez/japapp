"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActingUser } from "@/lib/supabase/actingUser";
import { guardEdit } from "@/lib/eventos/lock";
import { capitalizeFirst, normalizeQuantity } from "@/lib/eventos/insumos";
import { DRINK_KEYS } from "@/lib/calculators/bebidas";
import { hasAnyAmount, parseDrinksForm } from "@/lib/eventos/drinks";
import { parseMenu } from "@/lib/eventos/menu";
import { applyVenueEdit } from "@/lib/eventos/venueEdit";
import { EDIT_VENUE_VALUE, NEW_VENUE_VALUE } from "@/lib/eventos/venueSelection";
import { resolveVenueCoordinates, type VenueLocationStatus } from "@/lib/eventos/venueLocation";
import { sendPushToUsers } from "@/lib/push/send";
import { maybeNotifyQuorum } from "@/lib/push/quorum";
import { syncEventMediaToGooglePhotos } from "@/lib/googlePhotos/sync";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const TASK_TYPE_LABELS: Record<string, string> = {
  compra_insumos: "Compra de insumos",
  coccion: "Cocción",
  lavado_platos: "Lavado de platos",
  orden_sede: "Orden de la sede",
  reserva_cancha: "Reserva de cancha",
};

// Compartido por addTaskAssignee y setReservaCanchaAssignee: notifica
// únicamente a quien recibe la tarea (nunca a quien se la asigna a sí
// mismo, eso ya se filtra en el caller).
async function notifyTaskAssigned(
  supabase: SupabaseClient<Database>,
  eventId: string,
  taskType: string,
  assignedTo: string,
  assignedBy: string,
) {
  const [{ data: event }, { data: assignerProfile }] = await Promise.all([
    supabase.from("events").select("name").eq("id", eventId).maybeSingle(),
    supabase.from("profiles").select("name, email").eq("id", assignedBy).maybeSingle(),
  ]);
  const eventName = event?.name ?? "el evento";
  const assignerName = assignerProfile?.name ?? assignerProfile?.email ?? "Alguien";
  const taskLabel = TASK_TYPE_LABELS[taskType] ?? taskType;

  await sendPushToUsers(
    supabase,
    [assignedTo],
    {
      title: "📋 Te tocó laburar",
      body: `${assignerName} te asignó: ${taskLabel} para ${eventName}.`,
      url: `/eventos/${eventId}#tarea-${taskType}`,
    },
    { kind: "tarea_asignada" },
  );
}

interface ResolvedVenue {
  /** El lugar con el que queda el evento (null: sin lugar). */
  location: string | null;
  /** Solo si se editó un lugar: si se pudo sacar su ubicación para el clima (spec 024). */
  venueLocation?: VenueLocationStatus;
  error?: string;
}

// "venue" viene del <select> de lugares predefinidos. "__new__" indica que se
// tipeó un lugar nuevo en newVenueName, que además se guarda en `venues` para
// que quede disponible como opción la próxima vez. "__edit__" (solo al editar
// un evento) indica que se corrigió el lugar elegido (editVenueName, ...): se
// guarda en `venues` y el evento sigue en él (ver applyVenueEdit).
// "newVenueHostUserId" es opcional: de quién es la casa (generalmente el
// lugar donde se hace la JAPA es la casa de alguien) — separado de
// created_by, que es solo quién tipeó el lugar por primera vez. Usado
// tanto por createEvent como por updateEvent.
async function resolveVenueLocation(
  supabase: SupabaseClient<Database>,
  formData: FormData,
  userId: string,
  { allowEdit = false }: { allowEdit?: boolean } = {},
): Promise<ResolvedVenue> {
  const venueSelection = String(formData.get("venue") ?? "");
  const newVenueName = String(formData.get("newVenueName") ?? "").trim();
  const newVenueHostUserId = String(formData.get("newVenueHostUserId") ?? "").trim();
  const newVenueAddress = String(formData.get("newVenueAddress") ?? "").trim();

  if (venueSelection === NEW_VENUE_VALUE) {
    if (!newVenueName) return { location: null };
    // La ubicación para el clima (spec 024) se saca del link al guardar el lugar. Si no se
    // pudo leer, el lugar se crea igual (el link sirve para «Cómo llegar») y se puede
    // completar después editándolo; sin ubicación no se mandan las columnas.
    const coordinates = await resolveVenueCoordinates(newVenueAddress);
    await supabase.from("venues").upsert(
      {
        name: newVenueName,
        created_by: userId,
        host_user_id: newVenueHostUserId || null,
        address: newVenueAddress || null,
        ...(coordinates ? { lat: coordinates.lat, lng: coordinates.lng } : {}),
      },
      { onConflict: "name", ignoreDuplicates: true },
    );
    return { location: newVenueName };
  }

  if (venueSelection === EDIT_VENUE_VALUE) {
    // Solo existe al editar un evento: en el alta no hay un lugar que corregir.
    if (!allowEdit) return { location: null };
    const edited = await applyVenueEdit(supabase, String(formData.get("editVenueId") ?? ""), {
      name: String(formData.get("editVenueName") ?? ""),
      address: String(formData.get("editVenueAddress") ?? ""),
      hostUserId: String(formData.get("editVenueHostUserId") ?? ""),
    });
    if ("error" in edited) return { location: null, error: edited.error };
    return { location: edited.name, venueLocation: edited.location };
  }

  return { location: venueSelection || null };
}

export async function createEvent(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const eventDate = String(formData.get("eventDate") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const hasFutbol = formData.get("hasFutbol") === "on";
  const menu = parseMenu(formData.get("menu"));

  if (!name) return { error: "Poné un nombre para el evento." };
  if (!eventDate) return { error: "Elegí fecha y hora." };
  if (!menu.ok) return { error: menu.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  const { location } = await resolveVenueLocation(supabase, formData, user.id);

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      name,
      event_date: new Date(eventDate).toISOString(),
      location,
      description: description || null,
      created_by: user.id,
      has_futbol: hasFutbol,
      // El menú es opcional (0049): sin menú no se manda la columna.
      ...(menu.menu ? { menu: menu.menu } : {}),
    })
    .select("id")
    .single();

  if (error || !event) return { error: error?.message ?? "No se pudo crear el evento." };

  revalidatePath("/eventos");

  // Best-effort: un push que falla no debe tirar abajo la creación del
  // evento (ver comentario de sendPushToUsers).
  const { data: otherProfiles } = await supabase
    .from("profiles")
    .select("id")
    .neq("id", user.id);
  if (otherProfiles && otherProfiles.length > 0) {
    const { data: creatorProfile } = await supabase
      .from("profiles")
      .select("name, email")
      .eq("id", user.id)
      .maybeSingle();
    const creatorName = creatorProfile?.name ?? creatorProfile?.email ?? "Alguien";
    await sendPushToUsers(
      supabase,
      otherProfiles.map((p) => p.id),
      {
        title: "🍻 ¡Hay nueva JAPA!",
        body: `${creatorName} armó ${name}. Entrá a ver de qué se trata.`,
        url: `/eventos/${event.id}`,
      },
      { kind: "evento_nuevo" },
    );
  }

  return { eventId: event.id as string };
}

export async function updateEvent(eventId: string, formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const eventDate = String(formData.get("eventDate") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const hasFutbol = formData.get("hasFutbol") === "on";
  const menu = parseMenu(formData.get("menu"));
  // El menú con el que se abrió el formulario de edición (campo oculto).
  const menuBefore = String(formData.get("menuBefore") ?? "").trim();

  if (!name) return { error: "Poné un nombre para el evento." };
  if (!eventDate) return { error: "Elegí fecha y hora." };
  if (!menu.ok) return { error: menu.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Un evento cerrado solo lo edita un admin (spec 022). Va antes de
  // resolveVenueLocation, que puede crear o corregir un lugar.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  const venue = await resolveVenueLocation(supabase, formData, user.id, { allowEdit: true });
  if (venue.error) return { error: venue.error };
  const location = venue.location;

  // La barrera real es RLS: la policy "Quien creo el evento lo puede editar"
  // (created_by = auth.uid()) y, desde 0043, "Un admin puede editar cualquier
  // evento". Igual que en deleteEvent, no se re-valida la autoría acá; la UI
  // solo oculta el lápiz a quien no puede editar.
  //
  // Pero una RLS que filtra no da error: el UPDATE "funciona" con 0 filas. Por
  // eso se pide de vuelta el id de lo que se actualizó: si no vuelve ninguna,
  // el evento no existe o no se puede editar, y hay que decirlo en vez de dejar
  // que el formulario se cierre como si hubiera guardado.
  const { data: updated, error } = await supabase
    .from("events")
    .update({
      name,
      event_date: new Date(eventDate).toISOString(),
      location,
      description: description || null,
      has_futbol: hasFutbol,
      // El menú solo se toca cuando se pone, se cambia o se saca uno (vaciar el campo lo
      // borra). Editar un evento sin menú, antes y ahora, no manda la columna: así el
      // código anda aunque la migración 0049 todavía no esté aplicada.
      ...(menu.menu !== null || menuBefore !== "" ? { menu: menu.menu } : {}),
    })
    .eq("id", eventId)
    .select("id");

  if (error) return { error: error.message };
  if (!updated || updated.length === 0) {
    return { error: "No se pudo guardar: el evento no existe o no tenés permiso para editarlo." };
  }

  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/eventos");
  revalidatePath("/");
  if (venue.venueLocation) {
    // Se corrigió un lugar: los demás eventos que lo usan lo ven con lo nuevo (nombre y clima).
    revalidatePath("/eventos", "layout");
    return { ok: true, venueLocation: venue.venueLocation };
  }
  return { ok: true };
}

export async function setRsvp(
  eventId: string,
  status: "yes" | "no" | "maybe",
  kind: "juntada" | "futbol" = "juntada",
) {
  const supabase = await createClient();
  // getActingUser en vez de auth.getUser() directo: si un admin está
  // "actuando como" otro usuario (ver src/app/actions/impersonation.ts),
  // el RSVP se guarda a nombre de esa persona, no del admin real.
  const actor = await getActingUser(supabase);
  if (!actor) return { error: "No estás logueado." };

  // El permiso es del usuario real: un admin "actuando como" otra persona
  // puede corregir la asistencia de un evento cerrado.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  const { error } = await supabase.from("event_rsvps").upsert(
    {
      event_id: eventId,
      user_id: actor.id,
      status,
      kind,
      responded_at: new Date().toISOString(),
    },
    { onConflict: "event_id,user_id,kind" },
  );

  if (error) return { error: error.message };

  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/eventos");
  revalidatePath("/");

  if (status === "yes") await maybeNotifyQuorum(supabase, eventId, kind);

  return { ok: true };
}

export async function deleteEvent(eventId: string) {
  const supabase = await createClient();

  // Antes de tocar Storage: si la base no va a dejar borrar el evento
  // (cerrado y quien lo borra no es admin), tampoco hay que perder las fotos.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  // Borrar las fotos del evento en Storage antes de borrar la fila: el
  // `on delete cascade` de event_media limpia Postgres solo, pero no hay
  // ningún mecanismo que borre los archivos reales del bucket.
  const { data: media } = await supabase
    .from("event_media")
    .select("storage_path")
    .eq("event_id", eventId);

  if (media && media.length > 0) {
    await supabase.storage
      .from("event-photos")
      .remove(media.map((m) => m.storage_path));
  }

  const { error } = await supabase.from("events").delete().eq("id", eventId);
  if (error) return { error: error.message };

  revalidatePath("/eventos");
  return { ok: true };
}

// Fallback defensivo: todo evento nuevo consigue su group_id via el
// trigger private.handle_new_event, pero por si alguno quedó sin enlazar
// (evento pre-existente que el backfill no alcanzó a cubrir, por ejemplo).
export async function ensureEventGroup(eventId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  const { data: event } = await supabase
    .from("events")
    .select("id, name, group_id, created_by")
    .eq("id", eventId)
    .maybeSingle();

  if (!event) return { error: "Evento no encontrado." };
  if (event.group_id) return { groupId: event.group_id };

  const { data: group, error } = await supabase
    .from("groups")
    .insert({ name: event.name, created_by: event.created_by })
    .select("id")
    .single();

  if (error || !group) return { error: error?.message ?? "No se pudo crear el grupo." };

  await supabase
    .from("group_members")
    .insert({ group_id: group.id, user_id: event.created_by });

  const { error: updateError } = await supabase
    .from("events")
    .update({ group_id: group.id })
    .eq("id", eventId);

  if (updateError) return { error: updateError.message };

  revalidatePath(`/eventos/${eventId}`);
  return { groupId: group.id as string };
}

export async function addEventMedia(
  eventId: string,
  storagePath: string,
  originalStagingPath?: string,
  mediaType: "photo" | "video" = "photo",
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  const { data: inserted, error } = await supabase
    .from("event_media")
    .insert({
      event_id: eventId,
      uploaded_by: user.id,
      storage_path: storagePath,
      original_staging_path: originalStagingPath ?? null,
      media_type: mediaType,
    })
    .select("id")
    .single();

  if (error || !inserted) return { error: error?.message ?? "No se pudo guardar el archivo." };

  revalidatePath(`/eventos/${eventId}`);

  // El original se guarda en tamaño completo en Google Photos — esto no
  // debe bloquear ni romper la subida (el preview ya quedó guardado
  // arriba, la persona ya ve su foto). Si falla acá (token vencido,
  // error transitorio de la API), la fila queda con
  // original_staging_path seteado y el cron de reintento la retoma
  // (src/app/api/cron/sync-photos-to-google/route.ts).
  if (originalStagingPath) {
    const syncResult = await syncEventMediaToGooglePhotos(supabase, {
      mediaId: inserted.id,
      bucket: "event-photos-originals",
      path: originalStagingPath,
      deleteSourceOnSuccess: true,
    });
    if ("error" in syncResult) {
      console.error("No se pudo sincronizar la foto con Google Photos:", syncResult.error);
    }
  }

  return { ok: true };
}

// "mvpId"/"goleadorId" vienen con el mismo esquema de id prefijado que
// saveFutbolTeams ("u:<userId>" para un miembro, "g:<eventGuestId>"
// para un invitado al fútbol) — se parten acá en la columna que
// corresponda; futbol_stats admite ambas identidades desde 0033.
function splitPlayerId(id: string) {
  if (id.startsWith("u:")) return { userId: id.slice(2), eventGuestId: null };
  if (id.startsWith("g:")) return { userId: null, eventGuestId: id.slice(2) };
  return { userId: null, eventGuestId: null };
}

export async function upsertFutbolStats(eventId: string, formData: FormData) {
  const resultado = String(formData.get("resultado") ?? "").trim();
  const mvp = splitPlayerId(String(formData.get("mvpId") ?? "").trim());
  const goleador = splitPlayerId(String(formData.get("goleadorId") ?? "").trim());

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Una vez saldado el evento, el resultado solo lo corrige un admin (spec 022).
  const lockedError = await guardEdit(supabase, eventId, "settlement");
  if (lockedError) return { error: lockedError };

  // Mientras tanto, cualquier logueado puede cargar/corregir el resultado
  // (policy RLS "using (true)" en el update) — mismo criterio de confianza
  // total que el resto de la app, no solo el creador del evento.
  const { error } = await supabase.from("futbol_stats").upsert(
    {
      event_id: eventId,
      resultado: resultado || null,
      mvp_user_id: mvp.userId,
      mvp_event_guest_id: mvp.eventGuestId,
      goleador_user_id: goleador.userId,
      goleador_event_guest_id: goleador.eventGuestId,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "event_id" },
  );

  if (error) return { error: error.message };

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

// Bebidas del evento (0047): cuánto se compró y cuánto se consumió realmente,
// por tipo. Todo opcional: un tipo con las dos cantidades vacías se saca. Mismo
// criterio que el resultado del partido: cualquier logueado carga y corrige
// hasta que el evento se salda; después, solo un admin (spec 022).
export async function saveEventDrinks(eventId: string, formData: FormData) {
  const parsed = parseDrinksForm(formData);
  if (!parsed.ok) return { error: parsed.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Una RLS que filtra un DELETE no da error (0 filas): sin esto la pantalla
  // daría por guardado lo que un evento saldado no deja cambiar.
  const lockedError = await guardEdit(supabase, eventId, "settlement");
  if (lockedError) return { error: lockedError };

  const now = new Date().toISOString();
  const toSave = DRINK_KEYS.filter((drink) => hasAnyAmount(parsed.amounts[drink]));
  const toRemove = DRINK_KEYS.filter((drink) => !hasAnyAmount(parsed.amounts[drink]));

  if (toSave.length > 0) {
    const { error } = await supabase.from("event_drinks").upsert(
      toSave.map((drink) => ({
        event_id: eventId,
        drink,
        bought: parsed.amounts[drink].bought,
        consumed: parsed.amounts[drink].consumed,
        updated_by: user.id,
        updated_at: now,
      })),
      { onConflict: "event_id,drink" },
    );
    if (error) return { error: error.message };
  }

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from("event_drinks")
      .delete()
      .eq("event_id", eventId)
      .in("drink", toRemove);
    if (error) return { error: error.message };
  }

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

// Invitados: gente fuera de la nómina que viene acompañando a un miembro
// registrado. "existingGuestId" reusa un invitado ya cargado antes (en
// cualquier evento); "newGuestName" registra uno nuevo, que a partir de
// ahora también va a aparecer en la lista de invitados existentes.
export async function addGuestToEvent(
  eventId: string,
  kind: "juntada" | "futbol",
  formData: FormData,
) {
  const existingGuestId = String(formData.get("existingGuestId") ?? "").trim();
  const newGuestName = String(formData.get("newGuestName") ?? "").trim();
  const broughtBy = String(formData.get("broughtBy") ?? "").trim();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Antes de registrar al invitado nuevo: si el evento está cerrado no tiene
  // que quedar un invitado huérfano en el catálogo.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  let guestId = existingGuestId;

  if (!guestId) {
    if (!newGuestName) return { error: "Elegí un invitado o escribí un nombre." };
    const { data: guest, error: guestError } = await supabase
      .from("guests")
      .insert({ name: newGuestName, created_by: user.id })
      .select("id")
      .single();
    if (guestError || !guest) {
      return { error: guestError?.message ?? "No se pudo registrar al invitado." };
    }
    guestId = guest.id;
  }

  const { error } = await supabase.from("event_guests").upsert(
    {
      event_id: eventId,
      guest_id: guestId,
      kind,
      added_by: user.id,
      brought_by: broughtBy || user.id,
    },
    { onConflict: "event_id,guest_id,kind", ignoreDuplicates: true },
  );

  if (error) return { error: error.message };

  revalidatePath(`/eventos/${eventId}`);

  await maybeNotifyQuorum(supabase, eventId, kind);

  return { ok: true };
}

export async function removeGuestFromEvent(eventGuestId: string, eventId: string) {
  const supabase = await createClient();

  // Una RLS que filtra un DELETE no da error (0 filas): sin esto la pantalla
  // daría por sacado a un invitado de un evento cerrado.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  // La policy RLS "Quien sumo al invitado lo puede sacar" (added_by =
  // auth.uid()) es la barrera real acá, igual que en deleteEvent — no se
  // re-valida en la action, solo se oculta el botón en la UI a quien no
  // fue quien lo sumó.
  const { error } = await supabase.from("event_guests").delete().eq("id", eventGuestId);
  if (error) return { error: error.message };

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

// Tareas de organización del evento: cualquier logueado puede
// sumar/sacar gente, igual que MVP/goleador de fútbol (mismo criterio de
// confianza total dentro del grupo de amigos), pero queda registrado
// quién lo hizo. "Compra de insumos", "lavado de platos" y "orden de la
// sede" admiten varias personas (varias filas por task_type); "reserva
// de cancha" es de una sola persona a la vez, ver setReservaCanchaAssignee.
//
// Solo "compra_insumos" pide un insumo (qué va a comprar esa persona):
// igual criterio que addGuestToEvent con los invitados — se puede elegir
// uno ya cargado antes (reusable entre eventos) o tipear uno nuevo, que
// a partir de ahora también queda disponible para elegir. Los insumos
// nuevos se guardan con la primera letra en mayúscula (también lo hace la
// base, 0051). Ahí mismo puede ir una cantidad opcional ("2 kg", "3
// litros"): texto libre por asignación, no por insumo del catálogo.
export async function addTaskAssignee(
  eventId: string,
  taskType: "compra_insumos" | "coccion" | "lavado_platos" | "orden_sede",
  userId: string,
  item?: { existingItemId?: string; newItemName?: string },
  quantity?: string,
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Antes de registrar un insumo nuevo en el catálogo.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  // La cantidad solo existe en "compra_insumos" (la base lo exige): en las demás se ignora. Se
  // valida antes de crear el insumo, para no dejar uno nuevo en el catálogo si la cantidad no sirve.
  let quantityValue: string | null = null;
  if (taskType === "compra_insumos") {
    const normalized = normalizeQuantity(quantity);
    if ("error" in normalized) return { error: normalized.error };
    quantityValue = normalized.value;
  }

  let itemId: string | null = null;
  if (taskType === "compra_insumos") {
    itemId = item?.existingItemId || null;
    if (!itemId) {
      const newName = capitalizeFirst(item?.newItemName ?? "");
      if (!newName) return { error: "Elegí o cargá qué vas a comprar." };
      const { data: newItem, error: itemError } = await supabase
        .from("insumo_items")
        .upsert({ name: newName, created_by: user.id }, { onConflict: "name" })
        .select("id")
        .single();
      if (itemError || !newItem) {
        return { error: itemError?.message ?? "No se pudo registrar el insumo." };
      }
      itemId = newItem.id;
    }
  }

  // Sin unique key que lo evite a nivel de base (ver 0014: una unique
  // key ancha no distinguiría duplicados de lavado_platos/orden_sede,
  // donde item_id siempre es null y Postgres trata cada null como
  // distinto), se chequea a mano antes de insertar: misma persona +
  // mismo insumo (o, si no aplica insumo, misma persona) ya asignada.
  let existingQuery = supabase
    .from("event_tasks")
    .select("id")
    .eq("event_id", eventId)
    .eq("task_type", taskType)
    .eq("assigned_to", userId);
  existingQuery = itemId
    ? existingQuery.eq("item_id", itemId)
    : existingQuery.is("item_id", null);
  const { data: existing } = await existingQuery.maybeSingle();

  if (!existing) {
    const { error } = await supabase.from("event_tasks").insert({
      event_id: eventId,
      task_type: taskType,
      assigned_to: userId,
      item_id: itemId,
      // Solo si hay una: así el alta sigue andando en una base sin la columna (0051 sin aplicar).
      ...(quantityValue ? { quantity: quantityValue } : {}),
      updated_by: user.id,
    });
    if (error) return { error: error.message };

    // Solo en la asignación nueva (no en un duplicado ignorado arriba),
    // y nunca si alguien se asigna una tarea a sí mismo.
    if (userId !== user.id) {
      await notifyTaskAssigned(supabase, eventId, taskType, userId, user.id);
    }
  } else if (quantityValue) {
    // Ya la tenía (mismo insumo): se ignora el duplicado, pero la cantidad que se tipeó es la
    // nueva, y perderla en silencio sería peor. No se vuelve a notificar.
    const saved = await saveTaskQuantity(supabase, existing.id, user.id, quantityValue);
    if (saved.error) return { error: saved.error };
  }

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

// Una RLS que filtra un UPDATE no da error (0 filas): sin este chequeo la pantalla daría por
// guardada una cantidad que no se guardó (evento cerrado, tarea que ya no está...).
async function saveTaskQuantity(
  supabase: SupabaseClient<Database>,
  taskId: string,
  userId: string,
  quantity: string | null,
): Promise<{ error?: string }> {
  const { data, error } = await supabase
    .from("event_tasks")
    .update({ quantity, updated_by: userId, updated_at: new Date().toISOString() })
    .eq("id", taskId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) {
    return { error: "No se pudo guardar la cantidad: el insumo no existe o no tenés permiso." };
  }
  return {};
}

// Completar o corregir la cantidad de un insumo ya asignado (vacía = sacarla), sin sacar y volver
// a sumar a la persona (eso la re-notificaría). Cualquier logueado, como el alta y la baja; con el
// evento cerrado, solo un admin (la base lo hace cumplir).
export async function updateTaskQuantity(taskId: string, eventId: string, quantity: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  const normalized = normalizeQuantity(quantity);
  if ("error" in normalized) return { error: normalized.error };

  const { data, error } = await supabase
    .from("event_tasks")
    .update({
      quantity: normalized.value,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", taskId)
    .eq("event_id", eventId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) {
    return { error: "No se pudo guardar la cantidad: el insumo no existe o no tenés permiso." };
  }

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

export async function removeTaskAssignee(taskId: string, eventId: string) {
  const supabase = await createClient();

  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  const { error } = await supabase.from("event_tasks").delete().eq("id", taskId);
  if (error) return { error: error.message };

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

// Mismo patrón que adminUpdateProfile (perfil/actions.ts): la policy RLS
// "Un admin puede editar el ícono de un insumo" (0027_insumo_items_icon.sql)
// es la barrera real, acá se revalida por las dudas para un mensaje claro.
// insumo_items se comparte entre "compra de insumos" y Gastos, así que se
// revalidan ambas rutas que podrían tener el picker abierto.
export async function updateInsumoItemIcon(itemId: string, icon: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!me?.is_admin) return { error: "No tenés permisos de administrador." };

  const { error } = await supabase
    .from("insumo_items")
    .update({ icon: icon || null })
    .eq("id", itemId);
  if (error) return { error: error.message };

  revalidatePath("/eventos", "layout");
  revalidatePath("/gastos", "layout");
  return { ok: true };
}

// Mismo patrón que updateInsumoItemIcon: solo admin (decisión explícita
// del usuario), la policy RLS "Un admin puede editar el nombre de un
// invitado" (0033) es la barrera real. `guests` es un catálogo
// compartido entre eventos, así que se revalida todo /eventos.
export async function renameGuest(guestId: string, name: string) {
  const trimmedName = name.trim();
  if (!trimmedName) return { error: "Poné un nombre." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!me?.is_admin) return { error: "No tenés permisos de administrador." };

  const { error } = await supabase
    .from("guests")
    .update({ name: trimmedName })
    .eq("id", guestId);
  if (error) return { error: error.message };

  revalidatePath("/eventos", "layout");
  return { ok: true };
}

// "Reserva de cancha" es la única tarea de una sola persona a la vez:
// reasignar es sacar la fila anterior y sumar la nueva, no un update
// (event_tasks ya no tiene una fila fija por task_type).
export async function setReservaCanchaAssignee(
  eventId: string,
  userId: string | null,
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Antes del delete: reasignar es borrar y volver a insertar, y con el evento
  // cerrado el delete queda en 0 filas y el insert falla.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  const { error: deleteError } = await supabase
    .from("event_tasks")
    .delete()
    .eq("event_id", eventId)
    .eq("task_type", "reserva_cancha");
  if (deleteError) return { error: deleteError.message };

  if (userId) {
    const { error } = await supabase.from("event_tasks").insert({
      event_id: eventId,
      task_type: "reserva_cancha",
      assigned_to: userId,
      updated_by: user.id,
    });
    if (error) return { error: error.message };

    if (userId !== user.id) {
      await notifyTaskAssigned(supabase, eventId, "reserva_cancha", userId, user.id);
    }
  }

  revalidatePath(`/eventos/${eventId}`);
  return { ok: true };
}

// Equipos de fútbol: el modal maneja el estado entero (quién quedó en
// qué equipo, en qué posición, quién quedó sin asignar) y lo manda de
// una sola vez al guardar — se reemplaza todo en vez de reconciliar fila
// por fila, mismo criterio de "borrar y volver a insertar" que
// setReservaCanchaAssignee.
// `id` viene prefijado (ver page.tsx): "u:<userId>" para un miembro
// registrado, "g:<eventGuestId>" para un invitado al fútbol (que no
// tiene fila en profiles, así que no puede ir en user_id) — mismo
// espíritu que NEW_GUEST_VALUE en AddGuestForm.tsx.
export async function saveFutbolTeams(
  eventId: string,
  assignments: {
    id: string;
    team: 1 | 2;
    position: "gk" | "def" | "fwd";
  }[],
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No estás logueado." };

  // Antes del delete: se reemplaza todo (borrar y volver a insertar), y con el
  // evento cerrado el delete queda en 0 filas y el insert falla.
  const lockedError = await guardEdit(supabase, eventId, "participation");
  if (lockedError) return { error: lockedError };

  // Se chequea antes de borrar (no después de insertar) para distinguir
  // "primera vez que se arman" de "ya había equipos guardados" — el
  // insert de abajo no lo puede decir por sí solo.
  const { count: previousCount } = await supabase
    .from("futbol_teams")
    .select("*", { count: "exact", head: true })
    .eq("event_id", eventId);
  const isFirstSave = !previousCount;

  const { error: deleteError } = await supabase
    .from("futbol_teams")
    .delete()
    .eq("event_id", eventId);
  if (deleteError) return { error: deleteError.message };

  if (assignments.length > 0) {
    const { error } = await supabase.from("futbol_teams").insert(
      assignments.map((a) => ({
        event_id: eventId,
        user_id: a.id.startsWith("u:") ? a.id.slice(2) : null,
        event_guest_id: a.id.startsWith("g:") ? a.id.slice(2) : null,
        team: a.team,
        position: a.position,
        updated_by: user.id,
      })),
    );
    if (error) return { error: error.message };
  }

  revalidatePath(`/eventos/${eventId}`);

  // Solo a jugadores con cuenta (los invitados no tienen suscripción
  // push posible) que quedaron asignados a un equipo en esta guardada.
  const assignedUserIds = assignments
    .filter((a) => a.id.startsWith("u:"))
    .map((a) => a.id.slice(2));
  if (assignedUserIds.length > 0) {
    const { data: event } = await supabase
      .from("events")
      .select("name")
      .eq("id", eventId)
      .maybeSingle();
    const eventName = event?.name ?? "el evento";
    await sendPushToUsers(
      supabase,
      assignedUserIds,
      isFirstSave
        ? {
            title: "👕 ¡Equipos listos!",
            body: `Ya están armados los equipos para ${eventName}. Mirá dónde te tocó.`,
            url: `/eventos/${eventId}`,
          }
        : {
            title: "🔄 Cambio de equipos",
            body: `Hubo cambios en los equipos de ${eventName}. Revisá dónde jugás.`,
            url: `/eventos/${eventId}`,
          },
      { kind: isFirstSave ? "equipos_armados" : "equipos_modificados" },
    );
  }

  return { ok: true };
}

export async function deleteEventMedia(
  eventId: string,
  mediaId: string,
  storagePath: string,
) {
  const supabase = await createClient();

  const { error: storageError } = await supabase.storage
    .from("event-photos")
    .remove([storagePath]);
  if (storageError) return { error: storageError.message };

  const { error } = await supabase.from("event_media").delete().eq("id", mediaId);
  if (error) return { error: error.message };

  revalidatePath(`/eventos/${eventId}`);
  revalidatePath("/fotos");
  return { ok: true };
}
