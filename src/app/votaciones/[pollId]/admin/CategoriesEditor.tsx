"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { moveId } from "@/lib/votaciones/tally";
import { withMinDuration } from "@/lib/withMinDuration";
import { deleteCategory, reorderCategories, saveCategory } from "../../actions";
import { ConfirmButton } from "./ConfirmButton";

type Category = {
  id: string;
  emoji: string | null;
  name: string;
  description: string | null;
  commentLabel: string | null;
  votes: number;
};

const INPUT =
  "mt-1 w-full rounded-lg border border-surface-border bg-background px-3 py-2 text-sm";
const LABEL = "block text-xs font-medium text-foreground/60";
const SMALL_BUTTON =
  "rounded-lg border border-surface-border px-2.5 py-1.5 text-xs font-medium text-foreground/70 transition-colors duration-200 hover:bg-background disabled:opacity-40";

export function CategoriesEditor({
  pollId,
  categories,
}: {
  pollId: string;
  categories: Category[];
}) {
  // Id de la que se está editando, "new" para la nueva, o null.
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const ids = categories.map((c) => c.id);

  function move(id: string, delta: -1 | 1) {
    setError(null);
    startTransition(async () => {
      const res = await reorderCategories(pollId, moveId(ids, id, delta));
      if ("error" in res) setError(res.error);
    });
  }

  return (
    <div className="mt-3 space-y-2">
      {categories.map((category, index) =>
        editing === category.id ? (
          <CategoryForm
            key={category.id}
            pollId={pollId}
            category={category}
            onDone={() => setEditing(null)}
          />
        ) : (
          <Card key={category.id} className="flex items-center gap-2 px-3 py-2">
            <span className="w-7 shrink-0 text-center text-xl" aria-hidden="true">
              {category.emoji}
            </span>
            <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
              {category.name}
            </span>
            <button
              type="button"
              className={SMALL_BUTTON}
              disabled={pending || index === 0}
              aria-label={`Subir ${category.name}`}
              onClick={() => move(category.id, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              className={SMALL_BUTTON}
              disabled={pending || index === categories.length - 1}
              aria-label={`Bajar ${category.name}`}
              onClick={() => move(category.id, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              className={SMALL_BUTTON}
              aria-label={`Editar ${category.name}`}
              onClick={() => setEditing(category.id)}
            >
              Editar
            </button>
          </Card>
        ),
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {editing === "new" ? (
        <CategoryForm pollId={pollId} onDone={() => setEditing(null)} />
      ) : (
        <Button type="button" variant="secondary" onClick={() => setEditing("new")}>
          + Agregar categoría
        </Button>
      )}
    </div>
  );
}

function CategoryForm({
  pollId,
  category,
  onDone,
}: {
  pollId: string;
  category?: Category;
  onDone: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: () => ReturnType<typeof saveCategory>) {
    setError(null);
    startTransition(async () => {
      const res = await withMinDuration(action());
      if ("error" in res) setError(res.error);
      else onDone();
    });
  }

  return (
    <Card className="p-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          run(() => saveCategory(pollId, category?.id ?? null, formData));
        }}
        className="space-y-3"
      >
        <div className="flex gap-3">
          <label className={`w-20 shrink-0 ${LABEL}`}>
            Emoji
            <input
              name="emoji"
              maxLength={16}
              defaultValue={category?.emoji ?? ""}
              placeholder="🏆"
              className={INPUT}
            />
          </label>
          <label className={`flex-1 ${LABEL}`}>
            Nombre
            <input
              name="name"
              required
              maxLength={80}
              defaultValue={category?.name}
              className={INPUT}
            />
          </label>
        </div>
        <label className={LABEL}>
          Descripción (opcional)
          <textarea
            name="description"
            rows={3}
            maxLength={500}
            defaultValue={category?.description ?? ""}
            className={INPUT}
          />
        </label>
        <label className={LABEL}>
          Pedir también un texto (opcional)
          <input
            name="comment_label"
            maxLength={80}
            defaultValue={category?.commentLabel ?? ""}
            placeholder="¿Cuál fue la excusa?"
            className={INPUT}
          />
          <span className="mt-1 block font-normal">
            Si escribís una pregunta, quien vota puede contestarla además de elegir a la persona.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={pending}>
            {category ? "Guardar" : "Agregar"}
          </Button>
          <Button type="button" variant="secondary" disabled={pending} onClick={onDone}>
            Cancelar
          </Button>
          {category && (
            <ConfirmButton
              label="Borrar categoría"
              warning={
                category.votes > 0
                  ? `Se ${category.votes === 1 ? "pierde 1 voto" : `pierden ${category.votes} votos`}. ¿Borrar?`
                  : "¿Borrar esta categoría?"
              }
              pending={pending}
              onConfirm={() => run(() => deleteCategory(pollId, category.id))}
            />
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </form>
    </Card>
  );
}
