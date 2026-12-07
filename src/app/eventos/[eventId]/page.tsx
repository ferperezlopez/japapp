import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RsvpButtons } from "@/components/eventos/RsvpButtons";
import { AttendanceSummary } from "@/components/eventos/AttendanceSummary";
import { DeleteEventButton } from "./DeleteEventButton";
import { DrinksSection } from "./DrinksSection";
import { EditEventForm } from "./EditEventForm";
import { FutbolStatsForm } from "./FutbolStatsForm";
import { FutbolTeamsSection } from "./FutbolTeamsSection";
import { UploadPhotoForm } from "./UploadPhotoForm";
import { PhotoGrid } from "./PhotoGrid";
import { Avatar } from "@/components/ui/Avatar";
import { GuestNameButton } from "@/components/GuestNameButton";
import { AddGuestForm } from "./AddGuestForm";
import { RemoveGuestButton } from "./RemoveGuestButton";
import { TaskAssignSelect } from "./TaskAssignSelect";
import { TaskAssigneesEditor } from "./TaskAssigneesEditor";
import { buildMapsLink } from "@/lib/eventos/mapsLink";
import { getActingUser } from "@/lib/supabase/actingUser";
import { canEdit, getEventLock } from "@/lib/eventos/lock";
import { drinksFromRows } from "@/lib/eventos/drinks";
import { menuIcon } from "@/lib/eventos/menu";
import { getEventWeather, isWeatherFrozen } from "@/lib/clima/refresh";
import { WeatherLine, WeatherNeedsLocation } from "@/components/eventos/WeatherLine";
import { LockBanner } from "@/components/eventos/LockBanner";
import { WhatsAppShareButton } from "@/components/WhatsAppShareButton";
import { loadEventTasks } from "@/lib/eventos/tasks";
import { buildTasksShareText, confirmedMembers, type ShareTask } from "@/lib/eventos/tasksShare";

const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

// Separados del dateFormatter de arriba (que sigue usándose tal cual para
// el mensaje de WhatsApp) para poder mostrar fecha y hora cada una al lado
// de su propio ícono en el encabezado del evento.
const dateOnlyFormatter = new Intl.DateTimeFormat("es-AR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const timeOnlyFormatter = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
});

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true">
      <rect x="3.75" y="5" width="16.5" height="15" rx="2" strokeLinejoin="round" />
      <path strokeLinecap="round" d="M3.75 9.5h16.5M8 3v3.5M16 3v3.5" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true">
      <circle cx="12" cy="12" r="8.25" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5V12l3 2" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 1 1 13 0c0 5.3-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.25" />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 4.5 4 6.5v13l5-2 6 2 5-2v-13l-5 2-6-2Z" />
      <path strokeLinecap="round" d="M9 4.5v13M15 6.5v13" />
    </svg>
  );
}

const STATUS_LABEL = { yes: "Voy", maybe: "Tal vez", no: "No voy" } as const;

const GROUPS: { status: "yes" | "maybe" | "no"; label: string }[] = [
  { status: "yes", label: "Van" },
  { status: "maybe", label: "Tal vez" },
  { status: "no", label: "No van" },
];

// "Creación del evento" y "convocatoria" no están en esta lista: se
// asumen hechas por quien creó el evento (events.created_by), mostrado
// por separado como "Creado por". "Reserva de cancha" tampoco está acá:
// es una tarea del sub-evento fútbol, se renderiza junto a él.
const TASK_TYPES: {
  type: "compra_insumos" | "coccion" | "lavado_platos" | "orden_sede";
  label: string;
}[] = [
  { type: "compra_insumos", label: "Compra de insumos" },
  { type: "coccion", label: "Cocción" },
  { type: "lavado_platos", label: "Lavado de platos" },
  { type: "orden_sede", label: "Orden de la sede" },
];

type Attendee = {
  userId: string;
  status: string;
  name: string;
  avatarUrl: string | null;
};

type EventGuest = {
  eventGuestId: string;
  guestId: string;
  name: string;
  addedBy: string;
  addedByName: string;
  broughtBy: string;
  broughtByName: string;
};

// Separador liviano (línea + eyebrow), sin tarjetas anidadas: marca dónde
// termina el contenido de la juntada y dónde empieza el del fútbol, ya que
// antes quedaban pegados uno debajo del otro sin ningún límite visual.
function SectionDivider({
  label,
  colorClass,
}: {
  label: string;
  colorClass: string;
}) {
  return (
    <div className="mt-10 flex items-center gap-3">
      <span className="h-px flex-1 bg-surface-border" />
      <h2
        className={`text-xs font-semibold uppercase tracking-[0.14em] ${colorClass}`}
      >
        {label}
      </h2>
      <span className="h-px flex-1 bg-surface-border" />
    </div>
  );
}

// Confirmación + lista de asistentes de un tipo (juntada o fútbol): las dos
// se ven en el mismo lugar (la página del evento), cada una con su propio
// estado y su propia lista de Van/Tal vez/No van.
function RsvpSection({
  title,
  eventId,
  eventName,
  eventDateLabel,
  kind,
  myStatus,
  attendees,
  totalPeople,
  guests,
  currentUserId,
  registeredGuests,
  members,
  isAdmin,
  editable,
}: {
  title: string;
  eventId: string;
  eventName: string;
  eventDateLabel: string;
  kind: "juntada" | "futbol";
  myStatus: "yes" | "no" | "maybe" | null;
  attendees: Attendee[];
  totalPeople: number;
  guests: EventGuest[];
  currentUserId: string | undefined;
  registeredGuests: { id: string; name: string }[];
  members: { id: string; name: string | null; email: string }[];
  isAdmin: boolean;
  // false con el evento cerrado (spec 022): se ve la respuesta propia y la
  // lista, pero no se cambia ni se suman o sacan invitados.
  editable: boolean;
}) {
  // Lista de anotados para compartir por WhatsApp: mismos datos que ya
  // se muestran en "Ver detalle de asistentes" (attendees confirmados +
  // guests, que ya vienen filtrados a solo confirmados desde el padre).
  const confirmedPeople = attendees.filter((a) => a.status === "yes");
  const totalConfirmed = confirmedPeople.length + guests.length;
  const shareText = [
    `📋 *Lista de anotados — ${eventName}*`,
    `${kind === "futbol" ? "⚽ Fútbol" : "🎉 Juntada"} · ${eventDateLabel}`,
    "",
    ...confirmedPeople.map((p, i) => `${i + 1}. ${p.name}`),
    ...guests.map(
      (g, i) => `${confirmedPeople.length + i + 1}. ${g.name} (trajo: ${g.broughtByName})`,
    ),
    "",
    `Total: ${totalConfirmed}`,
  ].join("\n");
  const shareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <section className="mt-8">
      <h2 className="text-sm font-medium">{title}</h2>
      <AttendanceSummary
        attendees={attendees}
        totalPeople={totalPeople}
        guestCount={guests.length}
      />
      <div className="mt-3">
        {editable ? (
          <RsvpButtons eventId={eventId} kind={kind} currentStatus={myStatus} />
        ) : (
          <p className="text-sm text-foreground/60">
            Tu respuesta:{" "}
            <span className="font-medium text-foreground">
              {myStatus ? STATUS_LABEL[myStatus] : "sin respuesta"}
            </span>
          </p>
        )}
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-medium text-foreground/50">
          Ver detalle de asistentes
        </summary>
        <div className="mt-3 space-y-4">
          {GROUPS.map((group) => {
            const people = attendees.filter((a) => a.status === group.status);
            const groupGuests = group.status === "yes" ? guests : [];
            return (
              <div key={group.status}>
                <h3 className="text-sm font-medium text-foreground/50">
                  {group.label} ({people.length}
                  {groupGuests.length > 0
                    ? ` + ${groupGuests.length} invitadxs`
                    : ""}
                  )
                </h3>
                <ul className="mt-1 flex flex-wrap gap-2">
                  {people.map((p, index) => (
                    <li
                      key={p.userId}
                      className="animate-reveal"
                      style={{ animationDelay: `${index * 40}ms` }}
                    >
                      <Link
                        href={`/perfil/${p.userId}`}
                        className="flex items-center gap-1.5 rounded-full bg-surface py-1 pl-1 pr-3 text-xs text-foreground/80 transition-colors duration-200 hover:bg-surface-border"
                      >
                        <Avatar src={p.avatarUrl} name={p.name} size="sm" />
                        {p.name}
                      </Link>
                    </li>
                  ))}
                  {groupGuests.map((g, index) => (
                    <li
                      key={g.eventGuestId}
                      className="animate-reveal flex items-center gap-1 rounded-full bg-surface py-1 pl-1 pr-2 text-xs text-foreground/80"
                      style={{ animationDelay: `${(people.length + index) * 40}ms` }}
                    >
                      <GuestNameButton guestId={g.guestId} name={g.name} isAdmin={isAdmin} />
                      <span className="text-foreground/40">
                        (trajo: {g.broughtByName})
                      </span>
                      {(g.addedBy === currentUserId || isAdmin) && editable && (
                        <RemoveGuestButton
                          eventGuestId={g.eventGuestId}
                          eventId={eventId}
                        />
                      )}
                    </li>
                  ))}
                  {people.length === 0 && groupGuests.length === 0 && (
                    <li className="text-xs text-foreground/40">Nadie por ahora</li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>

        {editable && (
          <div className="mt-4">
            <AddGuestForm
              eventId={eventId}
              kind={kind}
              guests={registeredGuests}
              members={members}
              currentUserId={currentUserId}
            />
          </div>
        )}

        {totalConfirmed > 0 && (
          <WhatsAppShareButton href={shareUrl} label="Compartir lista por WhatsApp" />
        )}
      </details>
    </section>
  );
}

export default async function EventoPage({
  params,
}: PageProps<"/eventos/[eventId]">) {
  const { eventId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  // getActingUser en vez de user.id directo, solo para "tu respuesta"
  // (myStatus/myFutbolStatus más abajo): si un admin está "actuando como"
  // otro usuario, debe reflejar el estado de esa persona. El resto de los
  // permisos de esta página (editar/borrar evento, sacar invitados) siguen
  // atados a `user` real, ya que esas acciones todavía no están cableadas
  // a getActingUser (ver specs/016-admin.md, "Futuro").
  const actor = await getActingUser(supabase);

  const { data: event } = await supabase
    .from("events")
    .select(
      "id, name, event_date, location, description, created_by, group_id, has_futbol",
    )
    .eq("id", eventId)
    .maybeSingle();

  if (!event) notFound();

  // Compartir por WhatsApp: la API oficial de WhatsApp no permite postear a
  // un grupo existente (solo crear grupos nuevos de hasta 8 miembros, con
  // cuenta de negocio verificada) — un link wa.me con el texto ya armado,
  // para que quien lo comparta elija el grupo real y lo mande con un toque,
  // es la única vía que no viola los términos de uso.
  const requestHeaders = await headers();
  const origin = `https://${requestHeaders.get("host")}`;
  const eventUrl = `${origin}/eventos/${eventId}`;
  const shareText = [
    `🎉 *${event.name}*`,
    `📅 ${dateFormatter.format(new Date(event.event_date))}`,
    event.location ? `📍 ${event.location}` : null,
    event.description ? `\n${event.description}` : null,
    `\nConfirmá tu asistencia acá: ${eventUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const [
    { data: rsvps },
    { data: allProfiles },
    { data: venues },
    { data: registeredGuests },
    { data: eventGuestRows },
    { data: me },
    lock,
  ] = await Promise.all([
    supabase
      .from("event_rsvps")
      .select("user_id, status, kind, profiles(name, email, avatar_url)")
      .eq("event_id", eventId),
    supabase.from("profiles").select("id, name, email, avatar_url").order("name"),
    // `*`: con la ubicación de la sede (lat/lng, 0050) pero sin que la página dependa de que
    // esas columnas ya existan.
    supabase
      .from("venues")
      .select("*, profiles!venues_host_user_id_fkey(name, email)")
      .order("name"),
    supabase.from("guests").select("id, name").order("name"),
    supabase
      .from("event_guests")
      .select("id, guest_id, kind, added_by, brought_by, guests(name)")
      .eq("event_id", eventId),
    user
      ? supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    // Evento cerrado o saldado: solo lectura salvo para los admins (spec 022).
    getEventLock(supabase, eventId),
  ]);
  const isAdmin = me?.is_admin ?? false;
  // "participation": datos del evento, asistencia, invitados, tareas y equipos
  // (se cierra a las 24 h). "settlement": resultado y plata (se cierra al saldar).
  const canEditParticipation = canEdit(lock, "participation");
  const canEditSettlement = canEdit(lock, "settlement");
  // Editar el evento (y, desde ahí, su lugar): quien lo creó o un admin
  // (0043_admin_edit_any_event.sql); con el evento cerrado, solo un admin (0044).
  const canEditEvent = (event.created_by === user?.id || isAdmin) && canEditParticipation;
  // La sede del evento (los eventos la nombran por texto): de ahí sale el clima.
  const eventVenue = venues?.find((v) => v.name === event.location);
  const [
    { rows: taskRows, quantitySupported },
    { data: insumoItems },
    { data: drinkRows, error: drinksError },
    weather,
    { data: menuRow },
  ] =
    await Promise.all([
      // Con la cantidad de cada insumo (0051); si esa columna todavía no existe, sin ella.
      loadEventTasks(supabase, eventId),
      supabase.from("insumo_items").select("id, name, icon").order("name"),
      // Bebidas del evento (0047, spec 023). Si la consulta falla (por ejemplo
      // la tabla todavía no existe), la tarjeta no se muestra.
      supabase.from("event_drinks").select("drink, bought, consumed").eq("event_id", eventId),
      // Clima del evento (0048 y 0050, spec 024): el pronóstico de la hora del evento en el
      // lugar de la sede; si falta, está viejo o es de otro lugar y el evento no empezó, lo pide
      // a Open-Meteo. Nunca tira: sin dato (o sin saber dónde queda la sede), no se muestra.
      getEventWeather(
        supabase,
        { id: eventId, event_date: event.event_date },
        { venue: eventVenue ?? null },
      ),
      // Menú del evento (0049, spec 025), en una consulta aparte: si la columna
      // todavía no existe, falla esta sola y la página sigue andando.
      supabase.from("events").select("menu").eq("id", eventId).maybeSingle(),
    ]);
  const menu = menuRow?.menu ?? null;
  const totalPeople = allProfiles?.length ?? 0;
  const members = allProfiles ?? [];
  const memberName = (userId: string) =>
    members.find((m) => m.id === userId)?.name ??
    members.find((m) => m.id === userId)?.email ??
    "Desconocido";
  const memberAvatar = (userId: string) =>
    members.find((m) => m.id === userId)?.avatar_url ?? null;
  const itemName = (itemId: string | null) =>
    itemId ? (insumoItems?.find((i) => i.id === itemId)?.name ?? null) : null;

  const assigneesByTask = new Map<
    string,
    { id: string; userId: string; itemId: string | null; quantity: string | null }[]
  >();
  for (const t of taskRows) {
    const list = assigneesByTask.get(t.task_type) ?? [];
    list.push({ id: t.id, userId: t.assigned_to, itemId: t.item_id, quantity: t.quantity });
    assigneesByTask.set(t.task_type, list);
  }
  const reservaCanchaAssignedTo =
    assigneesByTask.get("reserva_cancha")?.[0]?.userId ?? null;

  const hostName = eventVenue?.profiles?.name ?? eventVenue?.profiles?.email ?? null;

  const allEventGuests: (EventGuest & { kind: string })[] = (
    eventGuestRows ?? []
  ).map((g) => ({
    eventGuestId: g.id,
    guestId: g.guest_id,
    kind: g.kind,
    name: g.guests?.name ?? "Desconocido",
    addedBy: g.added_by,
    addedByName: memberName(g.added_by),
    broughtBy: g.brought_by,
    broughtByName: memberName(g.brought_by),
  }));
  const guestsJuntada = allEventGuests.filter((g) => g.kind === "juntada");
  const guestsFutbol = allEventGuests.filter((g) => g.kind === "futbol");

  const allAttendees = (rsvps ?? []).map((r) => ({
    userId: r.user_id,
    status: r.status,
    kind: r.kind,
    name: r.profiles?.name ?? r.profiles?.email ?? "Desconocido",
    avatarUrl: r.profiles?.avatar_url ?? null,
  }));

  const attendeesJuntada = allAttendees.filter((a) => a.kind === "juntada");
  const attendeesFutbol = allAttendees.filter((a) => a.kind === "futbol");
  // A quién se le puede asignar una tarea: solo a quienes confirmaron «Voy» a la juntada (lo que
  // ya está asignado se sigue viendo aunque esa persona después cambie su respuesta).
  const taskCandidates = confirmedMembers(members, attendeesJuntada);
  // La asignación de tareas para mandar por WhatsApp (null si todavía no hay nada asignado).
  const shareRows = (type: ShareTask["type"]) =>
    (assigneesByTask.get(type) ?? []).map((a) => ({
      userId: a.userId,
      userName: memberName(a.userId),
      itemName: itemName(a.itemId),
      quantity: a.quantity,
    }));
  const tasksShareText = buildTasksShareText({
    eventName: event.name,
    eventDateLabel: dateFormatter.format(new Date(event.event_date)),
    eventUrl,
    tasks: [
      ...TASK_TYPES.map((t) => ({ type: t.type, label: t.label, rows: shareRows(t.type) })),
      ...(event.has_futbol
        ? [{ type: "reserva_cancha" as const, label: "Reserva de cancha", rows: shareRows("reserva_cancha") }]
        : []),
    ],
  });
  const tasksShareUrl = tasksShareText
    ? `https://wa.me/?text=${encodeURIComponent(tasksShareText)}`
    : null;
  // Con cuánta gente se calcula la bebida: quienes confirmaron «Voy» a la
  // juntada más sus invitados (lo mismo que cuenta el RSVP de la juntada).
  const juntadaHeadcount =
    attendeesJuntada.filter((a) => a.status === "yes").length + guestsJuntada.length;
  // La ruta ya es dinámica por la sesión de arriba, así que no se cachea vieja.
  // eslint-disable-next-line react-hooks/purity -- ruta forzada dinámica por auth.getUser()
  const nowMs = Date.now();
  // Mismo criterio que /eventos y Analytics: ya empezó si la fecha guardada pasó.
  const eventStarted = new Date(event.event_date).getTime() <= nowMs;
  // El clima queda fijo desde la hora real de comienzo (los dígitos guardados leídos
  // como hora de Buenos Aires), no desde la fecha guardada tomada como UTC.
  const weatherFrozen = isWeatherFrozen(event.event_date, new Date(nowMs));

  // Estadísticas del partido: solo si el evento tiene fútbol. MVP y
  // goleador se eligen entre quienes confirmaron "Voy" al fútbol.
  let futbolStats: {
    resultado: string | null;
    mvpId: string | null;
    goleadorId: string | null;
  } | null = null;
  // id genérico prefijado ("u:"/"g:") — ver saveFutbolTeams en actions.ts:
  // un jugador guardado puede ser un miembro (user_id) o un invitado al
  // fútbol (event_guest_id), nunca los dos.
  let futbolTeams: {
    id: string;
    team: 1 | 2;
    position: "gk" | "def" | "fwd";
  }[] = [];

  if (event.has_futbol) {
    const [{ data: statsRow }, { data: teamRows }] = await Promise.all([
      supabase
        .from("futbol_stats")
        .select(
          "resultado, mvp_user_id, goleador_user_id, mvp_event_guest_id, goleador_event_guest_id",
        )
        .eq("event_id", eventId)
        .maybeSingle(),
      supabase
        .from("futbol_teams")
        .select("user_id, event_guest_id, team, position")
        .eq("event_id", eventId),
    ]);

    if (statsRow) {
      futbolStats = {
        resultado: statsRow.resultado,
        mvpId: statsRow.mvp_user_id
          ? `u:${statsRow.mvp_user_id}`
          : statsRow.mvp_event_guest_id
            ? `g:${statsRow.mvp_event_guest_id}`
            : null,
        goleadorId: statsRow.goleador_user_id
          ? `u:${statsRow.goleador_user_id}`
          : statsRow.goleador_event_guest_id
            ? `g:${statsRow.goleador_event_guest_id}`
            : null,
      };
    }

    futbolTeams = (teamRows ?? []).map((t) => ({
      id: t.user_id ? `u:${t.user_id}` : `g:${t.event_guest_id}`,
      team: t.team as 1 | 2,
      position: t.position as "gk" | "def" | "fwd",
    }));
  }

  const futbolCandidates = attendeesFutbol
    .filter((a) => a.status === "yes")
    .map((a) => ({ userId: a.userId, name: a.name, avatarUrl: a.avatarUrl }));

  // El pool del armador de equipos (y, desde 0033, también el de
  // MVP/goleador) suma, además de los confirmados actuales (con id
  // "u:<userId>"), a los invitados al fútbol (id "g:<eventGuestId>").
  // `guestId` (el id real en `guests`, no el per-evento) viaja junto al
  // candidato para poder editarlo (GuestNameButton) sin otra consulta.
  // También sigue incluyendo a quien ya quedó guardado en un equipo y
  // después cambió su RSVP, para no hacerlo desaparecer.
  const futbolTeamMemberCandidates = futbolCandidates.map((c) => ({
    id: `u:${c.userId}`,
    name: c.name,
    avatarUrl: c.avatarUrl,
  }));
  const futbolTeamGuestCandidates = guestsFutbol.map((g) => ({
    id: `g:${g.eventGuestId}`,
    name: g.name,
    avatarUrl: null,
    guestId: g.guestId,
  }));
  const futbolTeamCandidates = [
    ...futbolTeamMemberCandidates,
    ...futbolTeamGuestCandidates,
    ...futbolTeams
      .filter(
        (t) =>
          !futbolTeamMemberCandidates.some((c) => c.id === t.id) &&
          !futbolTeamGuestCandidates.some((c) => c.id === t.id),
      )
      .map((t) => ({
        id: t.id,
        name: t.id.startsWith("u:") ? memberName(t.id.slice(2)) : "Invitado",
        avatarUrl: t.id.startsWith("u:") ? memberAvatar(t.id.slice(2)) : null,
      })),
  ];

  const myStatus =
    (attendeesJuntada.find((a) => a.userId === actor?.id)?.status as
      | "yes"
      | "no"
      | "maybe"
      | undefined) ?? null;
  const myFutbolStatus =
    (attendeesFutbol.find((a) => a.userId === actor?.id)?.status as
      | "yes"
      | "no"
      | "maybe"
      | undefined) ?? null;

  // Fotos: acá solo se muestra una muestra chica (las más recientes) con
  // el preview rápido de Supabase — la navegación completa vive en
  // /fotos (ver specs/019-fotos-y-google-photos.md), que además muestra
  // el archivo en tamaño original guardado en Google Photos. URLs
  // firmadas en batch, expiran en 1h. Las "legacy" (ver
  // specs/011-fotos-legacy-y-carrusel.md) quedan fuera de esta muestra,
  // aunque siguen contando para el pool general de la landing y para
  // /fotos.
  const PHOTO_PREVIEW_COUNT = 6;
  const { data: mediaRows, count: totalPhotoCount } = await supabase
    .from("event_media")
    .select("id, storage_path, uploaded_by, media_type", { count: "exact" })
    .eq("event_id", eventId)
    .eq("legacy", false)
    .order("created_at", { ascending: false })
    .limit(PHOTO_PREVIEW_COUNT);

  const paths = (mediaRows ?? []).map((m) => m.storage_path);
  const { data: signedUrls } =
    paths.length > 0
      ? await supabase.storage.from("event-photos").createSignedUrls(paths, 3600)
      : { data: [] as { path: string | null; signedUrl: string }[] };

  const photos = (mediaRows ?? []).map((m) => ({
    id: m.id,
    storagePath: m.storage_path,
    uploadedBy: m.uploaded_by,
    mediaType: (m.media_type === "video" ? "video" : "photo") as "photo" | "video",
    url:
      signedUrls?.find((s) => s.path === m.storage_path)?.signedUrl ?? null,
  }));

  const eventSummary = (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-eventos">
        {/* Un evento cerrado ya no es «próximo» (y la franja de abajo lo dice). */}
        {lock.state === "open" ? "Próximo evento" : "Evento"}
      </p>
      <h1 className="mt-1 font-heading text-2xl font-semibold text-foreground">
        {event.name}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-foreground/60">
        <span className="inline-flex items-center gap-1.5">
          <CalendarIcon />
          {dateOnlyFormatter.format(new Date(event.event_date))}
        </span>
        <span className="h-4 w-px bg-surface-border" aria-hidden="true" />
        <span className="inline-flex items-center gap-1.5">
          <ClockIcon />
          {timeOnlyFormatter.format(new Date(event.event_date))}
        </span>
        {event.location && (
          <>
            <span className="h-4 w-px bg-surface-border" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5">
              <PinIcon />
              {event.location}
              {hostName ? ` (casa de ${hostName})` : ""}
            </span>
          </>
        )}
        {menu && (
          <>
            <span className="h-4 w-px bg-surface-border" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">{menuIcon(menu) ?? "🍽️"}</span>
              {menu}
            </span>
          </>
        )}
        {eventVenue?.address && (
          <>
            <span className="h-4 w-px bg-surface-border" aria-hidden="true" />
            <a
              href={buildMapsLink(eventVenue.address)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-eventos-soft px-3 py-1.5 text-sm font-medium text-eventos transition-colors duration-200 hover:bg-eventos-mid/40"
            >
              <MapIcon />
              Cómo llegar
            </a>
          </>
        )}
      </div>
      {weather.snapshot && (
        <WeatherLine
          snapshot={weather.snapshot}
          venueName={event.location ?? ""}
          frozen={weatherFrozen}
          nowMs={nowMs}
        />
      )}
      {/* El aviso explica cómo cargar la ubicación (Editar evento): solo a quien puede editar. */}
      {weather.needsVenueLocation && canEditEvent && (
        <WeatherNeedsLocation venueName={event.location ?? ""} />
      )}
      {event.description && (
        <p className="mt-2 text-sm text-foreground/80">
          {event.description}
        </p>
      )}
    </>
  );

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <Link href="/eventos" className="text-sm text-foreground/50 hover:underline">
        ← Eventos
      </Link>

      <div className="animate-reveal bg-grain mt-3 rounded-2xl border border-surface-border bg-surface p-5">
        {/* Editar: ver canEditEvent. Borrar sigue siendo solo del creador (más abajo). */}
        {canEditEvent ? (
          <EditEventForm
            eventId={eventId}
            venues={venues ?? []}
            members={members}
            event={{
              name: event.name,
              // event_date es un ISO timestamp; los primeros 16 caracteres
              // ("YYYY-MM-DDTHH:mm") son exactamente el formato que espera
              // un <input type="datetime-local">. No se pasa por getters
              // de Date porque esos dependen de la zona horaria del
              // proceso que corre el código, y acá no hace falta: los
              // dígitos guardados ya son los que se tipearon al crear el
              // evento (ver decisión de zona horaria en specs/003-eventos.md).
              eventDateLocal: event.event_date.slice(0, 16),
              location: event.location,
              description: event.description,
              hasFutbol: event.has_futbol,
              menu,
            }}
          >
            {eventSummary}
          </EditEventForm>
        ) : (
          eventSummary
        )}
        <WhatsAppShareButton href={whatsappShareUrl} label="Compartir en WhatsApp" />
      </div>

      <LockBanner lock={lock} scope="participation" />

      <SectionDivider label="Evento" colorClass="text-eventos" />

      <RsvpSection
        title="¿Vas a la juntada?"
        eventId={eventId}
        eventName={event.name}
        eventDateLabel={dateFormatter.format(new Date(event.event_date))}
        kind="juntada"
        myStatus={myStatus}
        attendees={attendeesJuntada}
        totalPeople={totalPeople}
        guests={guestsJuntada}
        currentUserId={user?.id}
        registeredGuests={registeredGuests ?? []}
        members={members}
        isAdmin={isAdmin}
        editable={canEditParticipation}
      />

      <section className="mt-8">
        <details className="rounded-xl border border-surface-border bg-surface p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Asignación de tareas
          </summary>
          <p className="mt-3 text-xs text-foreground/50">
            Creado por: {memberName(event.created_by)}
          </p>
          {canEditParticipation && (
            <p className="mt-1 text-xs text-foreground/50">
              Solo se puede asignar a quienes confirmaron «Voy» a la juntada.
            </p>
          )}
          <div className="mt-3 space-y-3">
            {TASK_TYPES.map((t) => (
              <div key={t.type} id={`tarea-${t.type}`}>
                <label className="block text-xs font-medium text-foreground/50">
                  {t.label}
                </label>
                <div className="mt-1">
                  <TaskAssigneesEditor
                    eventId={eventId}
                    taskType={t.type}
                    assignees={(assigneesByTask.get(t.type) ?? []).map(
                      (a) => ({
                        id: a.id,
                        userId: a.userId,
                        name: memberName(a.userId),
                        avatarUrl: memberAvatar(a.userId),
                        itemName: itemName(a.itemId),
                        quantity: a.quantity,
                      }),
                    )}
                    members={taskCandidates}
                    items={
                      t.type === "compra_insumos"
                        ? (insumoItems ?? [])
                        : undefined
                    }
                    isAdmin={isAdmin}
                    readOnly={!canEditParticipation}
                    quantityEnabled={quantitySupported}
                  />
                </div>
              </div>
            ))}
          </div>
          {tasksShareUrl && (
            <WhatsAppShareButton href={tasksShareUrl} label="Compartir tareas por WhatsApp" />
          )}
        </details>
      </section>

      {!drinksError && (
        <DrinksSection
          eventId={eventId}
          people={juntadaHeadcount}
          saved={drinksFromRows(drinkRows ?? [])}
          started={eventStarted}
          editable={canEditSettlement}
        />
      )}

      <section className="mt-8">
        <h2 className="text-sm font-medium">Gastos</h2>
        <div className="mt-2">
          {event.group_id ? (
            <Link
              href={`/gastos/${event.group_id}`}
              className="inline-flex items-center gap-2 rounded-lg border border-surface-border px-4 py-2 text-sm font-medium text-gastos transition duration-200 hover:bg-gastos-soft active:scale-[0.98]"
            >
              Ver gastos de este evento →
            </Link>
          ) : (
            <p className="text-sm text-foreground/50">
              Este evento todavía no tiene un grupo de gastos enlazado.
            </p>
          )}
        </div>
      </section>

      {event.has_futbol && (
        <>
          <SectionDivider
            label="⚽ Fútbol"
            colorClass="text-green-700 dark:text-green-400"
          />
          <RsvpSection
            title="⚽ ¿Jugás al fútbol?"
            eventId={eventId}
            eventName={event.name}
            eventDateLabel={dateFormatter.format(new Date(event.event_date))}
            kind="futbol"
            myStatus={myFutbolStatus}
            attendees={attendeesFutbol}
            totalPeople={totalPeople}
            guests={guestsFutbol}
            currentUserId={user?.id}
            registeredGuests={registeredGuests ?? []}
            members={members}
            isAdmin={isAdmin}
            editable={canEditParticipation}
          />
          <div id="tarea-reserva_cancha" className="mt-4 rounded-xl border border-surface-border bg-surface p-4">
            <label className="block text-xs font-medium text-foreground/50">
              Reserva de cancha
            </label>
            <div className="mt-1">
              <TaskAssignSelect
                eventId={eventId}
                assignedTo={reservaCanchaAssignedTo}
                members={members}
                readOnly={!canEditParticipation}
              />
            </div>
          </div>
          <FutbolStatsForm
            eventId={eventId}
            stats={futbolStats}
            candidates={futbolTeamCandidates}
            isAdmin={isAdmin}
            readOnly={!canEditSettlement}
          />
          <FutbolTeamsSection
            eventId={eventId}
            eventName={event.name}
            eventDateLabel={dateFormatter.format(new Date(event.event_date))}
            candidates={futbolTeamCandidates}
            initialAssignment={futbolTeams}
            stats={futbolStats}
            isAdmin={isAdmin}
            readOnly={!canEditParticipation}
          />
        </>
      )}

      <section className="mt-8">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Fotos</h2>
          {(totalPhotoCount ?? 0) > 0 && (
            <Link
              href={`/fotos?event=${eventId}`}
              className="text-xs font-medium text-eventos hover:underline"
            >
              Ver todas las fotos →
            </Link>
          )}
        </div>
        <div className="mt-2">
          <UploadPhotoForm eventId={eventId} />
          <PhotoGrid
            eventId={eventId}
            photos={photos}
            currentUserId={user?.id}
            eventCreatorId={event.created_by}
            isAdmin={isAdmin}
          />
        </div>
      </section>

      {event.created_by === user?.id && canEditParticipation && (
        <div className="mt-8">
          <DeleteEventButton eventId={eventId} />
        </div>
      )}
    </div>
  );
}
