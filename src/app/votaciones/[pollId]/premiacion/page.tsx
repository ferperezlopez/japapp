import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PollShareButton } from "../../PollShareButton";
import { AwardsCeremony } from "./AwardsCeremony";

export default async function PremiacionPage({
  params,
}: {
  params: Promise<{ pollId: string }>;
}) {
  const { pollId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/votaciones/${pollId}/premiacion`);

  const [{ data: me }, { data: poll }, { data: categories }, { data: members }, winnersResult] =
    await Promise.all([
      supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
      supabase.from("polls").select("id, title, status").eq("id", pollId).maybeSingle(),
      supabase
        .from("poll_categories")
        .select("id, emoji, name, description")
        .eq("poll_id", pollId)
        .order("position")
        .order("created_at"),
      supabase.from("profiles").select("id, name, email, avatar_url").order("name"),
      // La base decide quién puede verlos: antes de publicarlos, solo un admin.
      supabase.rpc("poll_winners", { p_poll: pollId }),
    ]);
  if (!poll) notFound();

  const isAdmin = me?.is_admin ?? false;
  const preview = poll.status === "closed" && isAdmin;
  const backHref = `/votaciones/${poll.id}${preview ? "/admin" : ""}`;

  if (poll.status !== "awarded" && !preview) {
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <Link href={backHref} className="text-sm text-foreground/60 hover:text-foreground">
          ← {poll.title}
        </Link>
        <p className="mt-4 text-sm text-foreground/60">Todavía no se anunciaron los ganadores.</p>
      </div>
    );
  }

  const winners = winnersResult.data ?? [];
  // Recorrer `members` (ya ordenados por nombre) deja los empates siempre en el mismo orden.
  const awards = (categories ?? []).map((category) => ({
    id: category.id,
    emoji: category.emoji,
    name: category.name,
    description: category.description,
    winners: (members ?? []).flatMap((m) => {
      const won = winners.find((w) => w.category_id === category.id && w.nominee_id === m.id);
      return won
        ? [
            {
              id: m.id,
              name: m.name ?? m.email,
              avatarUrl: m.avatar_url,
              engraving: won.engraving,
            },
          ]
        : [];
    }),
  }));

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
      <Link href={backHref} className="text-sm text-foreground/60 hover:text-foreground">
        ← {preview ? "Administrar" : "Ver lo que voté"}
      </Link>
      <h1 className="mt-3 font-heading text-3xl font-semibold text-foreground">{poll.title}</h1>
      <p className="mt-1 text-sm text-foreground/60">
        Tocá cada medalla para descubrir quién se la lleva.
      </p>
      {preview && (
        <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber-ink">
          Vista previa: el grupo todavía no ve los ganadores.
        </p>
      )}
      <PollShareButton poll={poll} />
      {winnersResult.error ? (
        <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
          No se pudieron cargar los ganadores. Recargá la página.
        </p>
      ) : (
        <AwardsCeremony awards={awards.filter((a) => a.winners.length > 0)} />
      )}
    </div>
  );
}
