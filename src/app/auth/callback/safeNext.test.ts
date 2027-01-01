import { describe, expect, it } from "vitest";
import { safeNext } from "./safeNext";

const ORIGIN = "https://japapp.test";

describe("safeNext", () => {
  it("acepta una ruta de la app, con query y hash", () => {
    expect(safeNext("/eventos/1?a=b#c", ORIGIN)).toBe(`${ORIGIN}/eventos/1?a=b#c`);
  });

  it.each([null, "", "@evil.test", ".evil.test", "//evil.test", "/\\evil.test", "https://evil.test"])(
    "manda a Inicio con %j",
    (next) => {
      expect(safeNext(next, ORIGIN)).toBe(`${ORIGIN}/`);
    },
  );
});
