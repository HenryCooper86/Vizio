import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CollisionPanel } from "./CollisionPanel";
import type { CollisionFinding } from "./collisions";

function pairs(count: number): CollisionFinding[] {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    return {
      id: `pair-${n}`,
      a: { itemId: `component-${n}`, label: `Battery ${n}` },
      b: { itemId: "robot", partId: `link-${n}`, label: `Arm link ${n}` },
    };
  });
}

function setup(overrides: Partial<ComponentProps<typeof CollisionPanel>> = {}) {
  const props: ComponentProps<typeof CollisionPanel> = {
    enabled: true,
    onEnabledChange: () => {},
    findings: [],
    suspended: false,
    loading: false,
    onSelect: () => {},
    onFocus: () => {},
    onIsolate: () => {},
    isolatedId: null,
    showBounds: false,
    onBoundsChange: () => {},
    selectionDisabled: false,
    ...overrides,
  };
  render(<CollisionPanel {...props} />);
}

describe("CollisionPanel state", () => {
  it("stays an explicit opt-in and hides the findings list while off", () => {
    setup({
      enabled: false,
      findings: pairs(2),
    });
    const toggle = screen.getByRole("checkbox", { name: "Collision checking" });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("button", { name: /possible/ })).toBeNull();
  });

  it("collapses and expands the findings region while keeping the header", () => {
    setup({ findings: pairs(2) });
    const disclosure = screen.getByRole("button", { name: /2 possible pairs/ });
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "Collision checking" }),
    ).toBeInTheDocument();
    fireEvent.click(disclosure);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("CollisionPanel paused and loading results", () => {
  it("never presents empty pending results as an all-clear while meshes load", () => {
    setup({ loading: true, findings: [] });
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button", { name: /possible/ })).toBeNull();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("withdraws stale findings and the stale count while meshes load", () => {
    setup({ loading: true, findings: pairs(3) });
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("button", { name: /possible pairs/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Battery 1" })).toBeNull();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("warns about the assembled-view pause without stale findings", () => {
    setup({ suspended: true, findings: pairs(3) });
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.queryByRole("button", { name: /possible pairs/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Battery 1" })).toBeNull();
    expect(screen.getByRole("status")).toBeInTheDocument();
    const toggle = screen.getByRole("checkbox", { name: "Collision checking" });
    expect(toggle).toBeEnabled();
  });
});

describe("CollisionPanel findings list", () => {
  it("caps the list at 100 entries while counting every pair", () => {
    setup({ findings: pairs(250) });
    expect(
      screen.getByRole("button", { name: /250 possible pairs/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(100);
    expect(
      screen.getByText(/first 100 of 250 possible pairs/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Battery 101" })).toBeNull();
  });
});
