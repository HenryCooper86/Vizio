// The community parts dialog: what it shows of a shared part, and that adding
// one hands its spec on unchanged.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { newDesign } from "../design/schema";
import { COMMUNITY } from "../i18n/community";
import { LangProvider } from "../i18n/LangProvider";
import type { CommunityPart } from "../parts/community";
import { i2c, sensor } from "../parts/customTesting";
import { CONTRIBUTE_HREF, CommunityPartsDialog } from "./CommunityPartsDialog";

const shared: CommunityPart[] = [
  { part: i2c(), by: "ada", sources: ["https://example.com/light-meter.pdf", "https://example.com/light-meter-pinout"], added: "2026-11-22" },
  { part: sensor(), by: "grace", sources: ["https://example.com/soil-probe.pdf"], added: "2026-11-22" },
];

function show(over: Partial<React.ComponentProps<typeof CommunityPartsDialog>> = {}, lang: "en" | "zh" = "en") {
  const onAdd = vi.fn();
  const onClose = vi.fn();
  render(
    <LangProvider initial={lang}>
      <CommunityPartsDialog open parts={shared} have={new Set()} onAdd={onAdd} onClose={onClose} {...over} />
    </LangProvider>,
  );
  return { onAdd, onClose };
}

describe("the community parts dialog", () => {
  it("says what these parts are, and shows each with its credit, pins and source documents", () => {
    show();
    const dialog = screen.getByRole("dialog", { name: COMMUNITY.en.title });
    expect(dialog).toHaveTextContent(COMMUNITY.en.intro);
    const row = dialog.querySelector(`[data-community-part="${i2c().id}"]`) as HTMLElement;
    expect(within(row).getByRole("heading", { name: "Light meter" })).toBeInTheDocument();
    expect(row).toHaveTextContent(COMMUNITY.en.by("ada"));
    expect(row).toHaveTextContent("Pins: VIN, GND, SDA, SCL");
    const links = within(row).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(shared[0].sources);
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(links[1]).toHaveAccessibleName(COMMUNITY.en.source(2, "Light meter"));
  });

  it("hands a part's own spec on when it is added, and says so for one the maker already has", async () => {
    const { onAdd } = show({ have: new Set([sensor().id]) });
    const have = document.querySelector(`[data-community-part="${sensor().id}"]`) as HTMLElement;
    expect(have).toHaveTextContent(COMMUNITY.en.have);
    expect(within(have).queryByRole("button")).toBeNull();
    await userEvent.click(within(document.querySelector(`[data-community-part="${i2c().id}"]`) as HTMLElement).getByRole("button", { name: COMMUNITY.en.add }));
    expect(onAdd).toHaveBeenCalledWith(i2c());
  });

  it("invites the first part when none has been shared, and always links to how to share one", () => {
    show({ parts: [] });
    expect(screen.getByText(COMMUNITY.en.empty)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: COMMUNITY.en.contribute })).toHaveAttribute("href", CONTRIBUTE_HREF);
  });

  it("speaks Chinese", () => {
    show({}, "zh");
    expect(screen.getByRole("dialog", { name: COMMUNITY.zh.title })).toHaveTextContent(COMMUNITY.zh.by("ada"));
    expect(screen.getAllByRole("button", { name: COMMUNITY.zh.add })).toHaveLength(2);
  });
});

describe("the library", () => {
  it("opens the community parts from Your parts, and gives focus back to its button on close", async () => {
    const user = userEvent.setup();
    render(<App initial={newDesign("T")} store={{ saveDesign: () => ({ ok: true }) }} />);
    const button = document.querySelector("[data-community-parts]") as HTMLButtonElement;
    expect(button).toHaveTextContent(COMMUNITY.en.title);
    await user.click(button);
    const dialog = screen.getByRole("dialog", { name: COMMUNITY.en.title });
    expect(dialog).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: COMMUNITY.en.close }));
    expect(button).toHaveFocus();
  });
});
