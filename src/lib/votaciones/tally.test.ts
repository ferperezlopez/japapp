import { describe, expect, it } from "vitest";
import { moveId, rankCategory } from "./tally";

const names: Record<string, string> = { a: "Zoe", b: "Ana", c: "Beto" };
const nameOf = (id: string) => names[id];

describe("rankCategory", () => {
  it("ordena por votos, desempata por nombre y repite el puesto en los empates", () => {
    const ranking = rankCategory(
      "x",
      [
        { category_id: "x", nominee_id: "c", votes: 1 },
        { category_id: "x", nominee_id: "a", votes: 3 },
        { category_id: "x", nominee_id: "b", votes: 3 },
        { category_id: "otra", nominee_id: "c", votes: 9 },
      ],
      [],
      nameOf,
    );
    expect(ranking.map((r) => [r.nomineeId, r.votes, r.position])).toEqual([
      ["b", 3, 1],
      ["a", 3, 1],
      ["c", 1, 3],
    ]);
  });

  it("junta los textos de cada persona solo en su categoría", () => {
    const [first] = rankCategory(
      "x",
      [{ category_id: "x", nominee_id: "a", votes: 2 }],
      [
        { category_id: "x", nominee_id: "a", comment: "Se me rompió el auto" },
        { category_id: "x", nominee_id: "b", comment: "Llovía" },
        { category_id: "otra", nominee_id: "a", comment: "Tenía pádel" },
      ],
      nameOf,
    );
    expect(first.comments).toEqual(["Se me rompió el auto"]);
  });

  it("sin votos da un ranking vacío", () => {
    expect(rankCategory("x", [], [], nameOf)).toEqual([]);
  });
});

describe("moveId", () => {
  it("sube y baja un lugar", () => {
    expect(moveId(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveId(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
  });

  it("en las puntas o con un id que no está no cambia nada", () => {
    expect(moveId(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveId(["a", "b"], "b", 1)).toEqual(["a", "b"]);
    expect(moveId(["a", "b"], "z", 1)).toEqual(["a", "b"]);
  });
});
