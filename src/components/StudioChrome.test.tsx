import { expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TopBar } from "./TopBar";
import { ChecksPanel } from "./ChecksPanel";
import { useEditor } from "../editor/useEditor";
import { createProject } from "../model/projects";
import type { Project } from "../model/types";

function SaveHeader({ status }: { status: string }) {
  const editor = useEditor(createProject());
  return (
    <TopBar
      editor={editor}
      onLibrary={() => {}}
      onInspector={() => {}}
      saveStatus={status}
    />
  );
}

it.each(["Saving…", "Save failed", "Save conflict"])(
  "does not present %s as successfully saved",
  (status) => {
    render(<SaveHeader status={status} />);
    const region = screen.getByRole("status", { name: "Project save status" });
    expect(region).toHaveTextContent(status);
    expect(
      region.querySelector(".lucide-circle-check, .lucide-check-circle-2"),
    ).toBeNull();
    expect(
      region.querySelector(
        status === "Saving…" ? ".lucide-loader-circle" : ".lucide-circle-alert",
      ),
    ).not.toBeNull();
  },
);

it("announces a successful save after pending edits have been stored", () => {
  const view = render(<SaveHeader status="Saving…" />);
  view.rerender(<SaveHeader status="Saved on this device" />);
  const region = screen.getByRole("status", { name: "Project save status" });
  expect(region).toHaveTextContent("Saved on this device");
  expect(region.querySelector(".lucide-circle-check")).not.toBeNull();
  expect(region.querySelector(".lucide-loader-circle")).toBeNull();
});

function Checks({ project }: { project: Project }) {
  return <ChecksPanel editor={useEditor(project)} />;
}

it("retains advisory context when enabled checks have no findings", () => {
  const p = { ...createProject(), items: [], vehicle: null, connections: [] };
  render(<Checks project={p} />);
  expect(
    within(screen.getByLabelText("Prototype checks")).getByText(
      /Vizio does not certify designs/,
    ),
  ).toBeInTheDocument();
});

it("retains advisory context when check packs are disabled", async () => {
  const p = { ...createProject(), items: [], vehicle: null, connections: [] };
  const user = userEvent.setup();
  render(<Checks project={p} />);
  await user.click(screen.getByRole("button", { name: "Advisory packs" }));
  await user.click(screen.getAllByRole("checkbox")[0]);
  const panel = screen.getByLabelText("Prototype checks");
  expect(within(panel).getByText(/hidden/)).toBeInTheDocument();
  expect(
    within(panel).getByText(/Vizio does not certify designs/),
  ).toBeInTheDocument();
});
