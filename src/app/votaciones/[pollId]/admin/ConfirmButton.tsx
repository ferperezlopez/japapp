"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

/** Botón de borrar en dos pasos: el primero avisa qué se pierde. */
export function ConfirmButton({
  label,
  warning,
  pending,
  onConfirm,
}: {
  label: string;
  warning: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" variant="danger" disabled={pending} onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-foreground">{warning}</p>
      <Button type="button" variant="danger" loading={pending} onClick={onConfirm}>
        Sí, borrar
      </Button>
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() => setAsking(false)}
      >
        No
      </Button>
    </div>
  );
}
