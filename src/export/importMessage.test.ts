import { describe, expect, it, vi } from "vitest";
import { importDesignJson } from "./json";

// A51: the reader's message is added as it is; only an empty one is left out.
const thrown = vi.hoisted(() => ({ message: "" }));
vi.mock("../design/schema", async (orig) => ({
  ...(await orig<typeof import("../design/schema")>()),
  parseDesign: () => {
    throw new Error(thrown.message);
  },
}));

const message = (text: string) => {
  try {
    importDesignJson(text);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("expected importDesignJson to throw");
};

describe("import error message", () => {
  it("keeps the reader's message whole", () => {
    thrown.message = "  Something  ";
    expect(message("{}")).toBe("This file isn't a Vizio design.   Something  ");
  });

  it("is the plain message when the reader gives none", () => {
    thrown.message = "";
    expect(message("{}")).toBe("This file isn't a Vizio design.");
  });
});
