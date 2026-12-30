"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { withMinDuration } from "@/lib/withMinDuration";
import { savePoll } from "./actions";

const INPUT =
  "mt-1 w-full rounded-lg border border-surface-border bg-background px-3 py-2 text-sm";

/** Sin `poll` crea una votación (en borrador) y lleva a su admin; con `poll`, la edita. */
export function PollForm({
  poll,
}: {
  poll?: { id: string; title: string; description: string | null };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(event) => {
        // onSubmit y no `action`: React vacía el formulario al terminar una action, y un error
        // haría perder lo escrito.
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setMessage(null);
        startTransition(async () => {
          const res = await withMinDuration(savePoll(poll?.id ?? null, formData));
          if ("error" in res) setMessage({ error: true, text: res.error });
          else if (poll) setMessage({ error: false, text: "Guardado." });
          else router.push(`/votaciones/${res.id}/admin`);
        });
      }}
      className="space-y-3"
    >
      <label className="block text-xs font-medium text-foreground/60">
        Título
        <input
          name="title"
          required
          maxLength={80}
          defaultValue={poll?.title}
          placeholder="JAPAWards 2027"
          className={INPUT}
        />
      </label>
      <label className="block text-xs font-medium text-foreground/60">
        Descripción (opcional)
        <textarea
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={poll?.description ?? ""}
          className={INPUT}
        />
      </label>
      <Button type="submit" loading={pending}>
        {poll ? "Guardar" : "Crear en borrador"}
      </Button>
      {message && (
        <p
          role="status"
          className={`text-sm ${message.error ? "text-red-600 dark:text-red-400" : "text-foreground/60"}`}
        >
          {message.text}
        </p>
      )}
    </form>
  );
}
