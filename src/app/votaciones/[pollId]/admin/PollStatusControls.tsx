"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { withMinDuration } from "@/lib/withMinDuration";
import { deletePoll, setPollStatus } from "../../actions";
import { ConfirmButton } from "./ConfirmButton";

type Status = "draft" | "open" | "closed" | "awarded";

const HELP: Record<Status, string> = {
  draft: "En borrador solo la ves vos. Al abrirla, la ve y la vota todo el grupo.",
  open: "Está abierta: todo el grupo puede votar y cambiar su voto.",
  closed:
    "Está cerrada: nadie puede votar. Mirá la premiación vos primero y, cuando quieras, publicá los ganadores.",
  awarded: "Los ganadores están publicados: los ve todo el grupo.",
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

  function change(next: "open" | "closed" | "awarded") {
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
        {status === "draft" && (
          <Button type="button" loading={pending} onClick={() => change("open")}>
            Abrir votación
          </Button>
        )}
        {status === "open" && (
          <Button type="button" loading={pending} onClick={() => change("closed")}>
            Cerrar votación
          </Button>
        )}
        {status === "closed" && votes > 0 && (
          <Button type="button" loading={pending} onClick={() => change("awarded")}>
            Publicar ganadores
          </Button>
        )}
        {(status === "awarded" || (status === "closed" && votes > 0)) && (
          <Link
            href={`/votaciones/${pollId}/premiacion`}
            className="inline-flex items-center rounded-lg border border-surface-border px-4 py-2 text-sm font-medium text-foreground/70 transition duration-200 hover:bg-surface"
          >
            {status === "awarded" ? "Ver la premiación" : "Vista previa"}
          </Link>
        )}
        {status === "closed" && (
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => change("open")}
          >
            Reabrir votación
          </Button>
        )}
        {status === "awarded" && (
          <Button
            type="button"
            variant="secondary"
            loading={pending}
            onClick={() => change("closed")}
          >
            Ocultar ganadores
          </Button>
        )}
        {(status === "draft" || status === "closed") && (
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
