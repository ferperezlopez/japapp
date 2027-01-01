"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true; id?: string } | { error: string };

const COMMENT_MAX = 200;
const RLS_VIOLATION = "42501";

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

function refreshPolls() {
  revalidatePath("/votaciones", "layout");
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

// La barrera real son las policies de la 0053; esto es para contestar un error claro.
async function requireAdmin() {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "No estás logueado." } as const;
  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!me?.is_admin) return { error: "No tenés permisos de administrador." } as const;
  return { supabase, user } as const;
}

// ===================== votar =====================

// El voto es siempre del usuario real, nunca del de «actuar como»: es secreto, así que nadie
// puede votar por otro (y RLS lo rechazaría).
export async function castVote(
  categoryId: string,
  nomineeId: string,
  comment: string,
): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "No estás logueado." };

  const cleanComment = comment.trim();
  if (cleanComment.length > COMMENT_MAX) {
    return { error: `El texto puede tener hasta ${COMMENT_MAX} caracteres.` };
  }

  const { error } = await supabase.from("poll_votes").upsert(
    {
      category_id: categoryId,
      voter_id: user.id,
      nominee_id: nomineeId,
      comment: cleanComment || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "category_id,voter_id" },
  );
  refreshPolls();
  if (error) {
    return {
      error:
        error.code === RLS_VIOLATION
          ? "Esta votación no está abierta."
          : "No se pudo guardar el voto. Probá de nuevo.",
    };
  }
  return { ok: true };
}

export async function removeVote(categoryId: string): Promise<Result> {
  const { supabase, user } = await requireUser();
  if (!user) return { error: "No estás logueado." };

  const { data, error } = await supabase
    .from("poll_votes")
    .delete()
    .eq("category_id", categoryId)
    .eq("voter_id", user.id)
    .select("category_id");
  refreshPolls();
  if (error) return { error: "No se pudo quitar el voto. Probá de nuevo." };
  // RLS no rechaza un DELETE con la votación cerrada: lo deja en 0 filas.
  if (!data || data.length === 0) return { error: "Esta votación no está abierta." };
  return { ok: true };
}

// ===================== admin =====================

export async function savePoll(pollId: string | null, formData: FormData): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };

  const title = text(formData, "title");
  if (!title) return { error: "Poné un título." };
  const values = { title, description: text(formData, "description") || null };

  const query = pollId
    ? auth.supabase.from("polls").update(values).eq("id", pollId)
    : auth.supabase.from("polls").insert({ ...values, created_by: auth.user.id });
  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo guardar la votación." };
  refreshPolls();
  return { ok: true, id: data.id };
}

export async function setPollStatus(
  pollId: string,
  status: "open" | "closed" | "awarded",
): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };
  if (!["open", "closed", "awarded"].includes(status)) return { error: "Estado inválido." };

  if (status === "open") {
    const { count } = await auth.supabase
      .from("poll_categories")
      .select("id", { count: "exact", head: true })
      .eq("poll_id", pollId);
    if (!count) return { error: "Agregá al menos una categoría antes de abrirla." };
  }

  let query = auth.supabase.from("polls").update({ status }).eq("id", pollId);
  // Solo se premia una votación cerrada: con votos entrando, los ganadores cambiarían a la vista
  // de todos. Y desde «Premiada» se vuelve a «Cerrada» antes de reabrir.
  if (status === "awarded") query = query.eq("status", "closed");
  if (status === "open") query = query.neq("status", "awarded");
  const { data, error } = await query.select("id");
  if (error || !data?.length) return { error: "No se pudo cambiar el estado." };
  refreshPolls();
  return { ok: true };
}

export async function deletePoll(pollId: string): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };

  const { data, error } = await auth.supabase
    .from("polls")
    .delete()
    .eq("id", pollId)
    .select("id");
  if (error || !data?.length) return { error: "No se pudo borrar la votación." };
  revalidatePath("/votaciones");
  return { ok: true };
}

export async function saveCategory(
  pollId: string,
  categoryId: string | null,
  formData: FormData,
): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };

  const name = text(formData, "name");
  if (!name) return { error: "Poné un nombre." };
  const values = {
    name,
    emoji: text(formData, "emoji") || null,
    description: text(formData, "description") || null,
    comment_label: text(formData, "comment_label") || null,
  };

  if (categoryId) {
    const { data, error } = await auth.supabase
      .from("poll_categories")
      .update(values)
      .eq("id", categoryId)
      .eq("poll_id", pollId)
      .select("id");
    if (error || !data?.length) return { error: "No se pudo guardar la categoría." };
  } else {
    const { data: last } = await auth.supabase
      .from("poll_categories")
      .select("position")
      .eq("poll_id", pollId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await auth.supabase
      .from("poll_categories")
      .insert({ ...values, poll_id: pollId, position: (last?.position ?? 0) + 1 });
    if (error) return { error: "No se pudo agregar la categoría." };
  }
  refreshPolls();
  return { ok: true };
}

export async function deleteCategory(pollId: string, categoryId: string): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };

  const { data, error } = await auth.supabase
    .from("poll_categories")
    .delete()
    .eq("id", categoryId)
    .eq("poll_id", pollId)
    .select("id");
  if (error || !data?.length) return { error: "No se pudo borrar la categoría." };
  refreshPolls();
  return { ok: true };
}

export async function reorderCategories(pollId: string, orderedIds: string[]): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };

  const results = await Promise.all(
    orderedIds.map((id, index) =>
      auth.supabase
        .from("poll_categories")
        .update({ position: index + 1 })
        .eq("id", id)
        .eq("poll_id", pollId),
    ),
  );
  refreshPolls();
  if (results.some((r) => r.error)) return { error: "No se pudo cambiar el orden." };
  return { ok: true };
}

/** Elige el texto (la excusa) que va en la medalla de esa persona; con null, la deja sin texto. */
export async function setEngraving(
  categoryId: string,
  nomineeId: string,
  comment: string | null,
): Promise<Result> {
  const auth = await requireAdmin();
  if ("error" in auth) return { error: auth.error as string };

  const { error } = comment
    ? await auth.supabase
        .from("poll_engravings")
        .upsert(
          { category_id: categoryId, nominee_id: nomineeId, comment },
          { onConflict: "category_id,nominee_id" },
        )
    : await auth.supabase
        .from("poll_engravings")
        .delete()
        .eq("category_id", categoryId)
        .eq("nominee_id", nomineeId);
  refreshPolls();
  if (error) return { error: "No se pudo guardar el texto de la medalla." };
  return { ok: true };
}
