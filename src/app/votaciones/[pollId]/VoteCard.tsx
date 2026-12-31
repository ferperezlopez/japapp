"use client";

import { useState, useTransition } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Spinner } from "@/components/ui/Spinner";
import { castVote, removeVote } from "../actions";

type Nominee = { id: string; name: string; avatarUrl: string | null };

export function VoteCard({
  category,
  nominees,
  vote,
  canVote,
}: {
  category: {
    id: string;
    emoji: string | null;
    name: string;
    description: string | null;
    commentLabel: string | null;
  };
  nominees: Nominee[];
  vote: { nominee_id: string; comment: string | null } | null;
  canVote: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const chosen = nominees.find((n) => n.id === vote?.nominee_id);

  function run(action: () => ReturnType<typeof castVote>, onOk?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await action();
        if ("error" in res) setError(res.error);
        else onOk?.();
      } catch {
        setError("No se pudo guardar. Revisá la conexión y probá de nuevo.");
      }
    });
  }

  function pick(id: string) {
    if (id === vote?.nominee_id) {
      setPicking(false);
      return;
    }
    setPendingId(id);
    // Cambiar de persona descarta el texto: era sobre la otra.
    run(() => castVote(category.id, id, ""), () => setPicking(false));
  }

  return (
    <Card className="p-4">
      <div className="flex gap-3">
        {category.emoji && (
          <span className="text-2xl leading-8" aria-hidden="true">
            {category.emoji}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-lg font-semibold text-foreground">{category.name}</h2>
          {category.description && (
            <p className="mt-0.5 text-sm text-foreground/60">{category.description}</p>
          )}
        </div>
      </div>

      {chosen && !picking && (
        <div className="mt-3 flex items-center gap-3 rounded-lg bg-brand-soft px-3 py-2">
          <Avatar src={chosen.avatarUrl} name={chosen.name} size="md" />
          <p className="min-w-0 flex-1 truncate font-medium text-brand-ink">{chosen.name}</p>
          {canVote && (
            <button
              type="button"
              onClick={() => setPicking(true)}
              disabled={pending}
              aria-label={`Cambiar voto en ${category.name}`}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-brand-ink underline-offset-2 hover:underline disabled:opacity-60"
            >
              Cambiar
            </button>
          )}
        </div>
      )}

      {!chosen && !picking && canVote && (
        <Button
          type="button"
          className="mt-3"
          onClick={() => setPicking(true)}
          aria-label={`Votar en ${category.name}`}
        >
          Votar
        </Button>
      )}
      {!chosen && !canVote && (
        <p className="mt-3 text-sm text-foreground/50">No votaste en esta categoría.</p>
      )}

      {picking && canVote && (
        <div className="mt-3">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {nominees.map((n) => {
              const selected = n.id === vote?.nominee_id;
              return (
                <button
                  key={n.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={pending}
                  onClick={() => pick(n.id)}
                  className={`flex min-w-0 flex-col items-center gap-1.5 rounded-lg border p-2 text-center transition-colors duration-200 disabled:opacity-60 ${
                    selected
                      ? "border-brand bg-brand-soft"
                      : "border-surface-border hover:bg-background"
                  }`}
                >
                  {pending && pendingId === n.id ? (
                    <span className="flex h-9 w-9 items-center justify-center">
                      <Spinner />
                    </span>
                  ) : (
                    <Avatar src={n.avatarUrl} name={n.name} size="md" className="bg-background!" />
                  )}
                  <span className="line-clamp-2 w-full break-words text-xs font-medium text-foreground">
                    {n.name}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setPicking(false)}
            >
              Cancelar
            </Button>
            {vote && (
              <Button
                type="button"
                variant="danger"
                disabled={pending}
                onClick={() => {
                  setPendingId(null);
                  run(() => removeVote(category.id), () => setPicking(false));
                }}
              >
                Quitar mi voto
              </Button>
            )}
          </div>
        </div>
      )}

      {category.commentLabel &&
        vote &&
        !picking &&
        (canVote ? (
          <form
            // Con otra persona elegida el campo arranca de nuevo.
            key={vote.nominee_id}
            onSubmit={(event) => {
              event.preventDefault();
              const comment = String(new FormData(event.currentTarget).get("comment") ?? "");
              run(() => castVote(category.id, vote.nominee_id, comment));
            }}
            className="mt-3"
          >
            <label className="block text-sm font-medium text-foreground">
              {category.commentLabel}
              <textarea
                name="comment"
                rows={2}
                maxLength={200}
                defaultValue={vote.comment ?? ""}
                className="mt-1 w-full rounded-lg border border-surface-border bg-background px-3 py-2 text-sm font-normal"
              />
            </label>
            <div className="mt-2 flex items-center gap-3">
              <Button type="submit" variant="secondary" loading={pending}>
                Guardar texto
              </Button>
              {vote.comment && !pending && (
                <span className="text-xs text-foreground/60">Texto guardado</span>
              )}
            </div>
          </form>
        ) : (
          vote.comment && <p className="mt-2 text-sm text-foreground/70">«{vote.comment}»</p>
        ))}

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </Card>
  );
}
