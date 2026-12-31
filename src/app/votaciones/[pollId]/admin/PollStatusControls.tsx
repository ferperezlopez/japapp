"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { withMinDuration } from "@/lib/withMinDuration";
import { deletePoll, setPollStatus } from "../../actions";
import { ConfirmButton } from "./ConfirmButton";

type Status = "draft" | "open" | "closed";

const HELP: Record<Status, string> = {
  draft: "En borrador solo la ves vos. Al abrirla, la ve y la vota todo el grupo.",
  open: "Está abierta: todo el grupo puede votar y cambiar su voto.",
  closed: "Está cerrada: nadie puede votar ni cambiar su voto.",
};

export function PollStatusControls({
  pollId,
  status,
  votes,
}: {
  pollId: string;
  status: Status;
  votes: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function change(next: Status) {
    setError(null);
    startTransition(async () => {
      const res = await withMinDuration(setPollStatus(pollId, next));
      if ("error" in res) setError(res.error);
    });
  }

  return (
    <div className="mt-3">
      <p className="text-sm text-foreground/60">{HELP[status]}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {status === "open" ? (
          <Button type="button" loading={pending} onClick={() => change("closed")}>
            Cerrar votación
          </Button>
        ) : (
          <Button type="button" loading={pending} onClick={() => change("open")}>
            {status === "draft" ? "Abrir votación" : "Reabrir votación"}
          </Button>
        )}
        {status !== "open" && (
          <ConfirmButton
            label="Borrar votación"
            warning={
              votes > 0
                ? `Se borran la votación, sus categorías y ${votes === 1 ? "1 voto" : `${votes} votos`}. No se puede deshacer.`
                : "Se borran la votación y sus categorías. No se puede deshacer."
            }
            pending={pending}
            onConfirm={() => {
              setError(null);
              startTransition(async () => {
                const res = await withMinDuration(deletePoll(pollId));
                if ("error" in res) setError(res.error);
                else router.push("/votaciones");
              });
            }}
          />
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
