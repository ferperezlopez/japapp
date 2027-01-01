import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { rankCategory } from "@/lib/votaciones/tally";
import { PollForm } from "../../PollForm";
import { PollShareButton } from "../../PollShareButton";
import { StatusBadge } from "../../StatusBadge";
import { CategoriesEditor } from "./CategoriesEditor";
import { EngravingPicker } from "./EngravingPicker";
import { PollStatusControls } from "./PollStatusControls";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function VotacionAdminPage({
  params,
}: {
  params: Promise<{ pollId: string }>;
}) {
  const { pollId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/votaciones/${pollId}/admin`);

  const { data: me } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!me?.is_admin) {
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <p className="text-sm text-foreground/60">No tenés permisos para ver esta sección.</p>
      </div>
    );
  }

  const [
    { data: poll },
    { data: categories },
    { data: members },
    { data: results, error: resultsError },
    { data: comments, error: commentsError },
    { data: participation, error: participationError },
    { data: engravings, error: engravingsError },
  ] = await Promise.all([
    supabase.from("polls").select("id, title, description, status").eq("id", pollId).maybeSingle(),
    supabase
      .from("poll_categories")
      .select("id, emoji, name, description, comment_label")
      .eq("poll_id", pollId)
      .order("position")
      .order("created_at"),
    supabase.from("profiles").select("id, name, email, avatar_url").order("name"),
    supabase.rpc("poll_results", { p_poll: pollId }),
    supabase.rpc("poll_comments", { p_poll: pollId }),
    supabase.rpc("poll_participation", { p_poll: pollId }),
    supabase
      .from("poll_engravings")
      .select("category_id, nominee_id, comment, poll_categories!inner(poll_id)")
      .eq("poll_categories.poll_id", pollId),
  ]);
  if (!poll) notFound();

  const loadFailed = resultsError || commentsError || participationError || engravingsError;
  const memberById = new Map((members ?? []).map((m) => [m.id, m]));
  const nameOf = (id: string) => {
    const member = memberById.get(id);
    return member?.name ?? member?.email ?? "?";
  };
  const votesByVoter = new Map((participation ?? []).map((p) => [p.voter_id, p.votes]));
  const total = (categories ?? []).length;
  const rankings = (categories ?? []).map((category) => {
    const ranking = rankCategory(category.id, results ?? [], comments ?? [], nameOf);
    return { category, ranking, votes: ranking.reduce((sum, r) => sum + r.votes, 0) };
  });

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <Link
        href={`/votaciones/${poll.id}`}
        className="text-sm text-foreground/60 hover:text-foreground"
      >
        ← Ver la votación
      </Link>
      <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-amber-ink">Admin</p>
      <div className="mt-1 flex items-start justify-between gap-3">
        <h1 className="font-heading text-3xl font-semibold text-foreground">{poll.title}</h1>
        <StatusBadge status={poll.status} />
      </div>

      <PollStatusControls
        pollId={poll.id}
        status={poll.status}
        votes={rankings.reduce((sum, r) => sum + r.votes, 0)}
      />

      <PollShareButton poll={poll} />

      <section className="mt-8">
        <h2 className="font-heading text-xl font-semibold text-foreground">Categorías</h2>
        <CategoriesEditor
          pollId={poll.id}
          categories={rankings.map(({ category, votes }) => ({
            id: category.id,
            emoji: category.emoji,
            name: category.name,
            description: category.description,
            commentLabel: category.comment_label,
            votes,
          }))}
        />
      </section>

      <section className="mt-8">
        <h2 className="font-heading text-xl font-semibold text-foreground">Resultados</h2>
        <p className="mt-1 text-sm text-foreground/60">
          Solo los ve un admin. No se muestra a quién votó cada persona.
        </p>
        {loadFailed ? (
          <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
            No se pudieron cargar los resultados. Recargá la página.
          </p>
        ) : (
          <>
            <details className="mt-3 rounded-xl border border-surface-border bg-surface p-4 text-sm">
              <summary className="cursor-pointer font-medium text-foreground">
                Votaron {votesByVoter.size} de {(members ?? []).length} miembros
              </summary>
              <ul className="mt-2 divide-y divide-surface-border">
                {(members ?? []).map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="text-foreground">{nameOf(m.id)}</span>
                    <span className="shrink-0 text-xs text-foreground/60">
                      {votesByVoter.has(m.id)
                        ? `${votesByVoter.get(m.id)} de ${total}`
                        : "Todavía no votó"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>

            <div className="mt-3 space-y-3">
              {rankings.map(({ category, ranking, votes }) => (
                <Card key={category.id} className="p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-medium text-foreground">
                      {category.emoji} {category.name}
                    </h3>
                    <span className="shrink-0 text-xs text-foreground/60">
                      {plural(votes, "voto", "votos")}
                    </span>
                  </div>
                  {ranking.length === 0 ? (
                    <p className="mt-2 text-sm text-foreground/50">Sin votos todavía.</p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {ranking.map((r) => (
                        <li key={r.nomineeId} className="flex items-start gap-3">
                          <Avatar
                            src={memberById.get(r.nomineeId)?.avatar_url}
                            name={nameOf(r.nomineeId)}
                            className="bg-background!"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <span
                                className={`truncate text-foreground ${r.position === 1 ? "font-semibold" : ""}`}
                              >
                                {r.position}. {nameOf(r.nomineeId)}
                              </span>
                              <span className="shrink-0 tabular-nums text-foreground/70">
                                {r.votes}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-border">
                              <div
                                className={`h-full rounded-full ${r.position === 1 ? "bg-brand" : "bg-brand-mid"}`}
                                style={{ width: `${(r.votes / votes) * 100}%` }}
                              />
                            </div>
                            {r.position === 1 && r.comments.length > 0 ? (
                              <EngravingPicker
                                categoryId={category.id}
                                nomineeId={r.nomineeId}
                                comments={[...new Set(r.comments)]}
                                current={
                                  (engravings ?? []).find(
                                    (e) =>
                                      e.category_id === category.id &&
                                      e.nominee_id === r.nomineeId,
                                  )?.comment ?? null
                                }
                              />
                            ) : (
                              r.comments.map((comment, index) => (
                                <p key={index} className="mt-1 text-sm text-foreground/70">
                                  «{comment}»
                                </p>
                              ))
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              ))}
            </div>
          </>
        )}
      </section>

      <details className="mt-8 rounded-xl border border-surface-border bg-surface p-4">
        <summary className="cursor-pointer text-sm font-medium text-foreground">
          Editar título y descripción
        </summary>
        <div className="mt-3">
          <PollForm poll={poll} />
        </div>
      </details>
    </div>
  );
}
