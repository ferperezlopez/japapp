type SharedPoll = { id: string; title: string; status: "draft" | "open" | "closed" | "awarded" };

/**
 * Link de WhatsApp para invitar a votar o a ver los ganadores, sin adelantar quién ganó. Es null
 * cuando el grupo no tiene nada para hacer ahí: en borrador o cerrada.
 */
export function pollShareUrl(poll: SharedPoll, origin: string): string | null {
  const pollUrl = `${origin}/votaciones/${poll.id}`;
  const lines: Partial<Record<SharedPoll["status"], string[]>> = {
    open: [
      `🏆 *${poll.title}*`,
      "¡Ya se puede votar! El voto es secreto y lo podés cambiar hasta que cierre.",
      `\nVotá acá: ${pollUrl}`,
    ],
    awarded: [
      `🏆 *${poll.title}*`,
      "¡Ya están los ganadores!",
      `\nDescubrí las medallas acá: ${pollUrl}/premiacion`,
    ],
  };
  const text = lines[poll.status]?.join("\n");
  return text ? `https://wa.me/?text=${encodeURIComponent(text)}` : null;
}
