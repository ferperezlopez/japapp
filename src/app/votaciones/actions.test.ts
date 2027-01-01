import { beforeEach, describe, expect, it, vi } from "vitest";

// Lo que se prueba es qué se contesta ante lo que devuelva RLS: con la votación cerrada, un
// upsert vuelve con el error 42501 y un delete vuelve sin error y con 0 filas.
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }),
}));

import { castVote, removeVote, setPollStatus } from "./actions";

/** Query builder de mentira: cualquier método encadena y el `await` da `result`. */
function respond(result: unknown) {
  const calls: unknown[][] = [];
  const query: object = new Proxy(
    {},
    {
      get: (_target, method) =>
        method === "then"
          ? (resolve: (value: unknown) => void) => resolve(result)
          : (...args: unknown[]) => {
              calls.push([method, ...args]);
              return query;
            },
    },
  );
  mocks.from.mockReturnValue(query);
  return calls;
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "yo" } } });
});

describe("castVote", () => {
  it("vota como el usuario real y guarda el texto recortado", async () => {
    const calls = respond({ error: null });
    expect(await castVote("cat", "ari", "  se fue  ")).toEqual({ ok: true });
    expect(calls[0]).toEqual([
      "upsert",
      expect.objectContaining({ voter_id: "yo", nominee_id: "ari", comment: "se fue" }),
      { onConflict: "category_id,voter_id" },
    ]);
  });

  it("avisa si la votación no está abierta", async () => {
    respond({ error: { code: "42501" } });
    expect(await castVote("cat", "ari", "")).toEqual({ error: "Esta votación no está abierta." });
  });

  it("no llega a la base sin sesión ni con un texto demasiado largo", async () => {
    expect(await castVote("cat", "ari", "x".repeat(201))).toHaveProperty("error");
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect(await castVote("cat", "ari", "")).toHaveProperty("error");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("removeVote", () => {
  it("con 0 filas avisa en vez de decir que lo quitó", async () => {
    respond({ data: [], error: null });
    expect(await removeVote("cat")).toEqual({ error: "Esta votación no está abierta." });
  });
});

describe("setPollStatus", () => {
  it("rechaza a quien no es admin", async () => {
    respond({ data: { is_admin: false } });
    expect(await setPollStatus("p", "open")).toEqual({
      error: "No tenés permisos de administrador.",
    });
  });

  it("publica los ganadores solo desde una votación cerrada", async () => {
    const calls = respond({ data: { is_admin: true, length: 1 }, error: null });
    expect(await setPollStatus("p", "awarded")).toEqual({ ok: true });
    expect(calls).toContainEqual(["eq", "status", "closed"]);
  });
});
