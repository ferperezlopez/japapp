// Cuentas de las votaciones (specs/026-votaciones.md). Sin acceso a la base: reciben lo que
// devuelven poll_results y poll_comments (migración 0053).

export type ResultRow = { category_id: string; nominee_id: string; votes: number };
export type CommentRow = { category_id: string; nominee_id: string; comment: string };

export type RankedNominee = {
  nomineeId: string;
  votes: number;
  /** Puesto con empates: 1, 1, 3… */
  position: number;
  comments: string[];
};

/** El ranking de una categoría: más votos primero y, a igual cantidad, por nombre. */
export function rankCategory(
  categoryId: string,
  results: readonly ResultRow[],
  comments: readonly CommentRow[],
  nameOf: (userId: string) => string,
): RankedNominee[] {
  const rows = results
    .filter((r) => r.category_id === categoryId)
    .sort(
      (a, b) =>
        b.votes - a.votes || nameOf(a.nominee_id).localeCompare(nameOf(b.nominee_id), "es"),
    );
  return rows.map((row) => ({
    nomineeId: row.nominee_id,
    votes: row.votes,
    position: rows.findIndex((r) => r.votes === row.votes) + 1,
    comments: comments
      .filter((c) => c.category_id === categoryId && c.nominee_id === row.nominee_id)
      .map((c) => c.comment),
  }));
}

/** Mueve un id un lugar hacia arriba (-1) o abajo (1). En la punta queda igual. */
export function moveId(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  const next = [...ids];
  if (from < 0 || to < 0 || to >= ids.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
