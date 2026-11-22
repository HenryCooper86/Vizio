// The embed view: a share link's design as a read-only picture.

import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { deleteWire } from "../design/commands";
import { EXAMPLES } from "../examples";
import { EMBED } from "../i18n/embed";
import { LangProvider } from "../i18n/LangProvider";
import { UI } from "../i18n/ui";
import { encodeShare } from "../share/share";
import { ThemeProvider } from "../ui/ThemeProvider";
import { EDITOR_HREF, Embed } from "./Embed";

const car = () => EXAMPLES.find((e) => e.id === "obstacle-car")!.build("en");

function show(hash: string, lang: "en" | "zh" = "en") {
  window.location.hash = hash;
  return render(
    <ThemeProvider>
      <LangProvider initial={lang}>
        <Embed />
      </LangProvider>
    </ThemeProvider>,
  );
}

afterEach(() => {
  window.location.hash = "";
});

describe("the embed view", () => {
  it("draws the design its address carries, with its name, the badge and a way to the editor", async () => {
    const design = car();
    const hash = new URL(await encodeShare(design, "https://vizio.test/app")).hash;
    const { container } = show(hash);
    expect(await screen.findByRole("img", { name: EMBED.en.diagramLabel(design.name) })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(design.name);
    expect(container.querySelector("[data-badge]")).toHaveTextContent(UI.en.warnings.badge(0, 0));
    expect(container.querySelectorAll("[data-part]")).toHaveLength(design.parts.length);
    const open = screen.getByRole("link", { name: EMBED.en.open });
    expect(open).toHaveAttribute("href", EDITOR_HREF + hash);
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noopener");
    // A picture: nothing in it is a control, and there is nothing to edit.
    expect(container.querySelectorAll("button, input, textarea, select")).toHaveLength(0);
    expect(container.querySelector("details")).toBeNull();
  });

  it("says what the checks say about a design with something left to finish", async () => {
    const design = car();
    const ground = design.wires.find((w) => [w.a, w.b].some((end) => /gnd/i.test(end.pin) && design.parts.find((p) => p.id === end.part)?.type === "hc-sr04"))!;
    const hash = new URL(await encodeShare(deleteWire(design, ground.id), "https://vizio.test/app")).hash;
    const { container } = show(hash);
    await screen.findByRole("img");
    expect(container.querySelector("[data-badge]")).toHaveTextContent(UI.en.warnings.badge(0, 1));
    expect(screen.getByText(EMBED.en.warnings)).toBeInTheDocument();
    expect(container.querySelector('details [data-rule="unfinished"]')).toHaveTextContent("GND");
  });

  it("speaks Chinese when asked to", async () => {
    const hash = new URL(await encodeShare(car(), "https://vizio.test/app")).hash;
    show(hash, "zh");
    await screen.findByRole("img");
    expect(screen.getByRole("link", { name: EMBED.zh.open })).toBeInTheDocument();
  });

  it("explains an address with no design, and one whose design is damaged, without drawing anything", async () => {
    const empty = show("");
    expect(await screen.findByRole("alert")).toHaveTextContent(EMBED.en.none);
    expect(empty.container.querySelector("svg.diagram-still")).toBeNull();
    empty.unmount();
    show("#d=z.not-a-design");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(EMBED.en.bad));
  });
});
