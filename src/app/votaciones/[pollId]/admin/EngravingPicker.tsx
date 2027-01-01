"use client";

import { useState, useTransition } from "react";
import { setEngraving } from "../../actions";

/** Los textos que escribieron para el ganador; tocar uno lo pone en su medalla (y otra vez, lo saca). */
export function EngravingPicker({
  categoryId,
  nomineeId,
  comments,
  current,
}: {
  categoryId: string;
  nomineeId: string;
  comments: string[];
  current: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="mt-2 space-y-1.5">
      <p className="text-xs text-foreground/60">
        {current ? "En la medalla va el marcado." : "Tocá el que va en la medalla:"}
      </p>
      {comments.map((comment) => {
        const selected = comment === current;
        return (
          <button
            key={comment}
            type="button"
            aria-pressed={selected}
            disabled={pending}
            onClick={() => {
              setError(null);
              startTransition(async () => {
                const res = await setEngraving(categoryId, nomineeId, selected ? null : comment);
                if ("error" in res) setError(res.error);
              });
            }}
            className={`block w-full rounded-lg border px-3 py-2 text-left text-sm text-foreground transition-colors duration-200 disabled:opacity-60 ${
              selected ? "border-brand bg-brand-soft" : "border-surface-border hover:bg-background"
            }`}
          >
            {selected && "🏅 "}«{comment}»
          </button>
        );
      })}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
