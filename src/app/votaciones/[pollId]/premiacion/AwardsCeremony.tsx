"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

type Award = {
  id: string;
  emoji: string | null;
  name: string;
  description: string | null;
  winners: { id: string; name: string; avatarUrl: string | null; engraving: string | null }[];
};

const MEDAL = "h-24 w-24 rounded-full border-4 border-[#cc9a06] bg-[#ffc107] shadow-md";

/** La cinta de la medalla: dos tiras que se cruzan detrás del disco. */
function Ribbon() {
  return (
    <span aria-hidden="true" className="relative -mb-5 block h-12 w-20">
      <span className="absolute left-3 top-0 h-full w-6 skew-x-[18deg] bg-gastos" />
      <span className="absolute right-3 top-0 h-full w-6 -skew-x-[18deg] bg-eventos" />
    </span>
  );
}

export function AwardsCeremony({ awards }: { awards: Award[] }) {
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const allRevealed = awards.every((a) => revealed.has(a.id));

  if (awards.length === 0) {
    return <p className="mt-6 text-sm text-foreground/60">No hubo votos en esta votación.</p>;
  }

  return (
    <>
      <div className="mt-4">
        <Button
          type="button"
          variant="secondary"
          onClick={() => setRevealed(allRevealed ? new Set() : new Set(awards.map((a) => a.id)))}
        >
          {allRevealed ? "Tapar todas" : "Mostrar todas"}
        </Button>
      </div>
      <ul className="mt-5 space-y-4">
        {awards.map((award) => {
          const open = revealed.has(award.id);
          return (
            <li
              key={award.id}
              className="flex flex-col items-center rounded-xl border border-surface-border bg-surface px-4 pb-5 text-center"
            >
              {/* aria-live: al descubrirla, un lector de pantalla lee quién ganó. */}
              <div aria-live="polite" className="flex w-full flex-col items-center">
                {open ? (
                  <div className="animate-reveal flex flex-wrap justify-center gap-x-6">
                    {award.winners.map((winner) => (
                      <div key={winner.id} className="flex w-36 flex-col items-center">
                        <Ribbon />
                        <span className={`relative flex items-center justify-center ${MEDAL}`}>
                          <Avatar
                            src={winner.avatarUrl}
                            name={winner.name}
                            size="lg"
                            className="h-full! w-full!"
                          />
                        </span>
                        <p className="mt-3 w-full break-words font-heading text-xl font-semibold text-foreground">
                          {winner.name}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`Descubrir quién ganó ${award.name}`}
                    onClick={() => setRevealed((prev) => new Set(prev).add(award.id))}
                    className="group flex flex-col items-center"
                  >
                    <Ribbon />
                    <span
                      className={`relative flex items-center justify-center text-4xl transition-transform duration-200 group-hover:scale-105 group-active:scale-95 ${MEDAL}`}
                    >
                      {award.emoji ?? "🏆"}
                    </span>
                    <span className="mt-3 text-sm font-medium text-foreground underline underline-offset-4">
                      Descubrir
                    </span>
                  </button>
                )}
              </div>
              <h2 className="mt-3 font-heading text-lg font-semibold text-foreground">
                {award.emoji} {award.name}
              </h2>
              {open && award.winners.length > 1 && (
                <p className="text-sm font-medium text-foreground/70">¡Empate!</p>
              )}
              {award.description && (
                <p className="mt-0.5 max-w-md text-sm text-foreground/60">{award.description}</p>
              )}
              {open &&
                award.winners.map(
                  (winner) =>
                    winner.engraving && (
                      <p
                        key={winner.id}
                        className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-sm font-medium text-amber-ink"
                      >
                        {award.winners.length > 1 && `${winner.name}: `}«{winner.engraving}»
                      </p>
                    ),
                )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
