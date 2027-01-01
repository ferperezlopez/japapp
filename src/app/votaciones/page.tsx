import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/Card";
import { PollForm } from "./PollForm";
import { StatusBadge } from "./StatusBadge";

export default async function VotacionesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/votaciones");

  // RLS: los borradores solo le llegan a un admin, y de poll_votes solo los votos propios.
  const [{ data: me }, { data: polls }, { data: categories }, { data: myVotes }] =
    await Promise.all([
      supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
      supabase
        .from("polls")
        .select("id, title, description, status")
        .order("created_at", { ascending: false }),
      supabase.from("poll_categories").select("id, poll_id"),
      supabase.from("poll_votes").select("category_id"),
    ]);
  const isAdmin = me?.is_admin ?? false;
  const voted = new Set((myVotes ?? []).map((v) => v.category_id));

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Grupo</p>
      <h1 className="mt-1 font-heading text-3xl font-semibold text-foreground">Votaciones</h1>
      <p className="mt-2 text-sm text-foreground/60">
        Tu voto es secreto: nadie ve a quién elegiste.
      </p>

      <div className="mt-6 space-y-3">
        {(polls ?? []).map((poll) => {
          const own = (categories ?? []).filter((c) => c.poll_id === poll.id);
          const done = own.filter((c) => voted.has(c.id)).length;
          return (
            <Card key={poll.id} className="animate-reveal p-4">
              <Link href={`/votaciones/${poll.id}`} className="block">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-heading text-xl font-semibold text-foreground">
                    {poll.title}
                  </h2>
                  <StatusBadge status={poll.status} />
                </div>
                {poll.description && (
                  <p className="mt-1 text-sm text-foreground/60">{poll.description}</p>
                )}
                <p className="mt-2 text-sm font-medium text-foreground">
                  {poll.status === "draft"
                    ? `${own.length} ${own.length === 1 ? "categoría" : "categorías"}`
                    : `Votaste ${done} de ${own.length}`}
                </p>
              </Link>
              {poll.status === "awarded" && (
                <Link
                  href={`/votaciones/${poll.id}/premiacion`}
                  className="mr-2 mt-3 inline-block rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-brand-hover"
                >
                  🏆 Ver ganadores
                </Link>
              )}
              {isAdmin && (
                <Link
                  href={`/votaciones/${poll.id}/admin`}
                  className="mt-3 inline-block rounded-full border border-surface-border px-3 py-1.5 text-xs font-medium text-foreground/70 transition-colors duration-200 hover:bg-background"
                >
                  Administrar y ver resultados
                </Link>
              )}
            </Card>
          );
        })}
        {(polls ?? []).length === 0 && (
          <p className="text-sm text-foreground/50">Todavía no hay votaciones.</p>
        )}
      </div>

      {isAdmin && (
        <details className="mt-8 rounded-xl border border-surface-border bg-surface p-4">
          <summary className="cursor-pointer text-sm font-medium text-foreground">
            Nueva votación
          </summary>
          <div className="mt-3">
            <PollForm />
          </div>
        </details>
      )}
    </div>
  );
}
