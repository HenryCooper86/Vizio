import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";

// A85: making the link can fail too; the maker hears about it.
vi.mock("../share/share", async (orig) => ({
  ...(await orig<typeof import("../share/share")>()),
  encodeShare: () => Promise.reject(new Error("no")),
}));

describe("share", () => {
  it("shows an error when the link can't be made", async () => {
    render(<App initial={newDesign("T")} store={{ saveDesign: () => ({ ok: true }) }} />);
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't make a share link. Try again, or export a JSON backup to send instead.");
    expect(screen.queryByLabelText("Copy this link")).toBeNull();
  });
});
