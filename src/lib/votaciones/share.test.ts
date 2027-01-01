import { describe, expect, it } from "vitest";
import { pollShareUrl } from "./share";

const poll = { id: "p1", title: "JAPAWards 2026" };
const textOf = (url: string | null) => new URL(url!).searchParams.get("text");

describe("pollShareUrl", () => {
  it("abierta: invita a votar", () => {
    const text = textOf(pollShareUrl({ ...poll, status: "open" }, "https://app.test"));
    expect(text).toContain("*JAPAWards 2026*");
    expect(text).toMatch(/Votá acá: https:\/\/app\.test\/votaciones\/p1$/);
  });

  it("premiada: lleva a la premiación", () => {
    const text = textOf(pollShareUrl({ ...poll, status: "awarded" }, "https://app.test"));
    expect(text).toMatch(/https:\/\/app\.test\/votaciones\/p1\/premiacion$/);
  });

  it("en borrador o cerrada no se comparte", () => {
    expect(pollShareUrl({ ...poll, status: "draft" }, "https://app.test")).toBeNull();
    expect(pollShareUrl({ ...poll, status: "closed" }, "https://app.test")).toBeNull();
  });
});
