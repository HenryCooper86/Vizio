// Each warning carries a "Learn more" link to its check's row in the guide, beside (not inside) its button.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { runChecks } from "../checks";
import { RULE_FIXTURES } from "../i18n/checks/fixtures";
import { LangProvider } from "../i18n/LangProvider";
import { strayEnglish } from "../i18n/testing";
import { UI } from "../i18n/ui";
import { checkAnchor } from "../guide/ids";
import { WarningsPanel } from "./WarningsPanel";

function setup(lang: "en" | "zh" = "en") {
  const f = RULE_FIXTURES.find((x) => x.rule === "missing-ground") ?? RULE_FIXTURES[0];
  const design = f.build();
  const warnings = runChecks(design, lang);
  const onSelect = vi.fn();
  const onHighlight = vi.fn();
  render(
    <LangProvider initial={lang}>
      <WarningsPanel warnings={warnings} cables={design.cables} onHighlight={onHighlight} onSelect={onSelect} />
    </LangProvider>,
  );
  return { warnings, onSelect, onHighlight };
}

describe("a warning's Learn more link", () => {
  it("every warning row has one, to guide.html#check-<rule>, in a new tab", async () => {
    const { warnings } = setup();
    expect(warnings.length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: /\d/ }));
    const rows = document.querySelectorAll(".warn-list li");
    expect(rows).toHaveLength(warnings.length);
    rows.forEach((row, i) => {
      const link = within(row as HTMLElement).getByRole("link", { name: UI.en.warnings.learnMore });
      expect(link).toHaveAttribute("href", `guide.html#${checkAnchor(warnings[i].rule)}`);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
      expect(link.closest("button")).toBeNull();
    });
  });

  it("the row still selects and highlights as before", async () => {
    const { warnings, onSelect, onHighlight } = setup();
    await userEvent.click(screen.getByRole("button", { name: /\d/ }));
    const item = document.querySelector<HTMLButtonElement>(".warn-item")!;
    await userEvent.click(item);
    expect(item).toHaveAttribute("aria-pressed", "true");
    expect(onSelect).toHaveBeenCalled();
    expect(onHighlight).toHaveBeenLastCalledWith({ parts: warnings[0].parts, wires: warnings[0].wires });
  });

  it("is in Chinese", async () => {
    setup("zh");
    await userEvent.click(document.querySelector(".warn-badge")!);
    const link = screen.getAllByRole("link", { name: UI.zh.warnings.learnMore })[0];
    expect(strayEnglish(link.textContent ?? "")).toEqual([]);
  });
});
