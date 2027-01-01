import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getImpersonationTarget } from "@/lib/supabase/actingUser";
import { PollShareButton } from "../PollShareButton";
import { StatusBadge } from "../StatusBadge";
import { VoteCard } from "./VoteCard";

export default async function VotacionPage({
  params,
}: {
  params: Promise<{ pollId: string }>;
}) {
  const { pollId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/votaciones/${pollId}`);

  const [{ data: me }, { data: poll }, { data: categories }, { data: members }, impersonated] =
    await Promise.all([
      supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
      supabase
        .from("polls")
        .select("id, title, description, status")
        .eq("id", pollId)
        .maybeSingle(),
      supabase
        .from("poll_categories")
        .select("id, emoji, name, description, comment_label")
        .eq("poll_id", pollId)
        .order("position")
        .order("created_at"),
      supabase.from("profiles").select("id, name, email, avatar_url").order("name"),
      getImpersonationTarget(supabase),
    ]);
  if (!poll) notFound();

  // RLS devuelve solo los votos propios.
  const { data: votes } = await supabase
    .from("poll_votes")
    .select("category_id, nominee_id, comment")
    .in(
      "category_id",
      (categories ?? []).map((c) => c.id),
    );
  const voteByCategory = new Map((votes ?? []).map((v) => [v.category_id, v]));

  const nominees = (members ?? []).map((m) => ({
    id: m.id,
    name: m.name ?? m.email,
    avatarUrl: m.avatar_url,
  }));
  const total = (categories ?? []).length;
  const done = voteByCategory.size;

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <Link href="/votaciones" className="text-sm text-foreground/60 hover:text-foreground">
        ← Votaciones
      </Link>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h1 className="font-heading text-3xl font-semibold text-foreground">{poll.title}</h1>
        <StatusBadge status={poll.status} />
      </div>
      {poll.description && (
        <p className="mt-2 text-sm text-foreground/60">{poll.description}</p>
      )}
      <p className="mt-2 text-sm text-foreground/60">
        {poll.status === "open" &&
          "Tu voto es secreto y lo podés cambiar mientras la votación esté abierta."}
        {poll.status === "closed" &&
          "La votación cerró. Los ganadores se anuncian en la premiación."}
        {poll.status === "awarded" && "La votación terminó. Acá abajo está lo que votaste."}
        {poll.status === "draft" &&
          "Vista previa: solo la ve un admin y todavía no se puede votar."}
      </p>
      {poll.status === "awarded" && (
        <Link
          href={`/votaciones/${poll.id}/premiacion`}
          className="mr-2 mt-3 inline-block rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-brand-hover"
        >
          🏆 Ver ganadores
        </Link>
      )}
      {me?.is_admin && (
        <Link
          href={`/votaciones/${poll.id}/admin`}
          className="mt-3 inline-block rounded-full border border-surface-border px-3 py-1.5 text-xs font-medium text-foreground/70 transition-colors duration-200 hover:bg-surface"
        >
          Administrar y ver resultados
        </Link>
      )}
      <PollShareButton poll={poll} />
      {impersonated && poll.status === "open" && (
        <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber-ink">
          Estás actuando como {impersonated.name ?? impersonated.email}, pero acá se guarda tu
          propio voto.
        </p>
      )}

      {poll.status !== "draft" && total > 0 && (
        <div className="mt-5">
          <p className="text-sm font-medium text-foreground">
            {done === total ? "¡Listo! Votaste todas las categorías" : `Votaste ${done} de ${total}`}
          </p>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-border">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-300"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-5 space-y-3">
        {(categories ?? []).map((category) => (
          <VoteCard
            key={category.id}
            category={{
              id: category.id,
              emoji: category.emoji,
              name: category.name,
              description: category.description,
              commentLabel: category.comment_label,
            }}
            nominees={nominees}
            vote={voteByCategory.get(category.id) ?? null}
            canVote={poll.status === "open"}
          />
        ))}
        {total === 0 && (
          <p className="text-sm text-foreground/50">Esta votación todavía no tiene categorías.</p>
        )}
      </div>
    </div>
  );
}
