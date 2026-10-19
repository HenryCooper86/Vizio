import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { useRef } from "react";
import { createProject, makeComponent } from "../model/projects";
import { createTemplate } from "../model/templates";
import { emptyReview } from "../model/review";
import { useEditor, type Editor } from "../editor/useEditor";
import {
  createRevisionRepository,
  type NamedRevision,
  type RevisionRepository,
} from "../storage/revisions";
import ReviewReportDialog from "./ReviewReportDialog";

function report() {
  return document.querySelector(".review-report")!;
}

it("compares the frozen snapshot against a selected saved baseline", async () => {
  const current = createTemplate("helmet");
  const older = structuredClone(current);
  const added = makeComponent("lidar", { x: 460, y: 140 });
  current.items.push(added);
  const repository = createRevisionRepository(new IDBFactory());
  const saved = await repository.save(older, "Kickoff review");
  render(
    <ReviewReportDialog
      project={current}
      revisionRepository={repository}
      onClose={() => {}}
    />,
  );
  expect(report().textContent).toContain("Baseline: None — current concept only");
  await screen.findByText(/Kickoff review/);
  fireEvent.change(screen.getByLabelText("Baseline revision"), {
    target: { value: saved.id },
  });
  await screen.findByRole("heading", { name: /Changes since baseline/ });
  expect(report().textContent).toContain(
    `Baseline: Kickoff review (saved ${saved.createdAt})`,
  );
  expect(report().textContent).toContain(`Components added: ${added.label}`);
  expect(report().textContent).toContain(`Added ${added.label}.`);
});

it("keeps a failed baseline load explicit without claiming a comparison", async () => {
  const p = createProject("Broken baseline");
  const repository = createRevisionRepository(new IDBFactory());
  const saved = await repository.save(p, "Corrupt revision");
  vi.spyOn(repository, "load").mockRejectedValue(
    Error("This revision contains invalid project data and cannot be read."),
  );
  render(
    <ReviewReportDialog
      project={p}
      revisionRepository={repository}
      onClose={() => {}}
    />,
  );
  await screen.findByText(/Corrupt revision/);
  fireEvent.change(screen.getByLabelText("Baseline revision"), {
    target: { value: saved.id },
  });
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("cannot be read");
  expect(alert.textContent).toContain("no baseline comparison");
  expect(report().textContent).toContain("Baseline: None — current concept only");
  expect(screen.queryByRole("heading", { name: /Changes since baseline/ })).toBeNull();
  expect(
    (screen.getByLabelText("Baseline revision") as HTMLSelectElement).value,
  ).toBe("");
});

it("reports unreadable saved revisions instead of hiding them", async () => {
  const repository = {
    list: async () => ({ revisions: [], unreadableCount: 2 }),
    load: async () => {
      throw Error("unused");
    },
    save: async () => {
      throw Error("unused");
    },
  } as unknown as RevisionRepository;
  render(
    <ReviewReportDialog
      project={createProject("Unreadable revisions")}
      revisionRepository={repository}
      onClose={() => {}}
    />,
  );
  expect(
    await screen.findByText(/could not be read and are not offered/),
  ).toBeTruthy();
  const select = screen.getByLabelText("Baseline revision");
  expect(select.querySelectorAll("option")).toHaveLength(1);
});

it("commits successive metadata edits through the real editor and reports rejection", async () => {
  const p = createProject("Metadata flow");
  p.review = {
    ...emptyReview(),
    report: { author: "Grace", recipient: "Integration team" },
  };
  let editor!: Editor;
  const gate = { reject: false };
  // Mirrors App's landed writer: latest editor ref, fresh expectedReview and
  // boolean acceptance from the actually saved project.
  function Harness() {
    editor = useEditor(p);
    const latest = useRef(editor);
    latest.current = editor;
    return (
      <ReviewReportDialog
        project={editor.committedProject}
        onMetadataChange={(metadata) => {
          if (gate.reject) return false;
          const current = latest.current;
          const live = current.committedProject;
          const saved = current.dispatch({
            type: "setReview",
            projectId: live.id,
            expectedReview: JSON.stringify(live.review ?? null),
            review: { ...(live.review ?? emptyReview()), report: metadata },
          });
          return (
            saved?.review?.report?.author === metadata.author &&
            saved.review.report.recipient === metadata.recipient
          );
        }}
        onClose={() => {}}
      />
    );
  }
  render(<Harness />);
  const saved = () => editor.committedProject.review?.report;
  const author = screen.getByLabelText("Report author");
  expect((author as HTMLInputElement).value).toBe("Grace");
  fireEvent.blur(author); // unchanged: no spurious commit
  expect(saved()).toEqual({ author: "Grace", recipient: "Integration team" });
  fireEvent.change(author, { target: { value: "Report author one" } });
  fireEvent.blur(author);
  expect(saved()).toEqual({
    author: "Report author one",
    recipient: "Integration team",
  });
  expect(screen.queryByRole("alert")).toBeNull();
  const recipient = screen.getByLabelText("Report recipient");
  fireEvent.change(recipient, { target: { value: "Report recipient two" } });
  expect(report().textContent).toContain("For: Report recipient two");
  fireEvent.blur(recipient);
  expect(saved()).toEqual({
    author: "Report author one",
    recipient: "Report recipient two",
  });
  expect(screen.queryByRole("alert")).toBeNull();
  gate.reject = true;
  fireEvent.change(recipient, { target: { value: "Rejected edit" } });
  fireEvent.blur(recipient);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("were not saved");
  expect((recipient as HTMLInputElement).value).toBe("Rejected edit");
  expect(saved()).toEqual({
    author: "Report author one",
    recipient: "Report recipient two",
  });
  fireEvent.keyDown(recipient, { key: "Escape" });
  expect((recipient as HTMLInputElement).value).toBe("Report recipient two");
  fireEvent.blur(recipient);
  expect(saved()).toEqual({
    author: "Report author one",
    recipient: "Report recipient two",
  });
});

it("includes the captured current 3D view only after a successful opt-in", async () => {
  const png = "data:image/png;base64,QUJD";
  const capture3d = vi.fn(async () => png);
  render(
    <ReviewReportDialog
      project={createProject("Capture")}
      capture3d={capture3d}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByLabelText("Current 3D view (PNG)"));
  expect(await screen.findByAltText("Current 3D view")).toHaveAttribute(
    "src",
    png,
  );
  fireEvent.click(screen.getByLabelText("Current 3D view (PNG)"));
  expect(screen.queryByAltText("Current 3D view")).toBeNull();
});

it("shows capture failures as explicit errors without a blank figure", async () => {
  const capture3d = async () => {
    throw Error("WebGL context lost");
  };
  render(
    <ReviewReportDialog
      project={createProject("Failed capture")}
      capture3d={capture3d}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByLabelText("Current 3D view (PNG)"));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("WebGL context lost");
  expect(screen.queryByAltText("Current 3D view")).toBeNull();
  expect(
    (screen.getByLabelText("Current 3D view (PNG)") as HTMLInputElement)
      .checked,
  ).toBe(false);
});

it("marks the 3D view unavailable when no safe capture exists", () => {
  render(<ReviewReportDialog project={createProject("No 3D")} onClose={() => {}} />);
  expect(
    (screen.getByLabelText("Current 3D view (PNG)") as HTMLInputElement)
      .disabled,
  ).toBe(true);
  expect(screen.getByText(/not available to this report/)).toBeTruthy();
});

it("lets the reader omit the 2D drawing for a text-and-3D report", () => {
  render(<ReviewReportDialog project={createProject("Views")} onClose={() => {}} />);
  expect(screen.getByLabelText("2D concept layout")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("2D concept drawing"));
  expect(screen.queryByLabelText("2D concept layout")).toBeNull();
  fireEvent.click(screen.getByLabelText("2D concept drawing"));
  expect(screen.getByLabelText("2D concept layout")).toBeTruthy();
});

it("ignores a stale baseline load that finishes after a newer selection", async () => {
  const p = createTemplate("helmet");
  const repository = createRevisionRepository(new IDBFactory());
  const slow = await repository.save(p, "Slow pick");
  const fast = await repository.save(p, "Fast pick");
  const real = repository.load.bind(repository);
  let resolveSlow!: (revision: NamedRevision) => void;
  const slowLoad = new Promise<NamedRevision>((resolve) => {
    resolveSlow = resolve;
  });
  vi.spyOn(repository, "load").mockImplementation((projectId, id) =>
    id === slow.id ? slowLoad : real(projectId, id),
  );
  render(
    <ReviewReportDialog
      project={p}
      revisionRepository={repository}
      onClose={() => {}}
    />,
  );
  const select = screen.getByLabelText("Baseline revision");
  await screen.findByText(/Slow pick/);
  fireEvent.change(select, { target: { value: slow.id } });
  fireEvent.change(select, { target: { value: fast.id } });
  await screen.findByText(/Baseline: Fast pick/);
  await act(async () => {
    resolveSlow(await real(p.id, slow.id));
  });
  expect(screen.getByText(/Baseline: Fast pick/)).toBeTruthy();
  expect(screen.queryByText(/Baseline: Slow pick/)).toBeNull();
  expect(screen.queryByRole("heading", { name: /Slow pick/ })).toBeNull();
});

it("restores the last resolved baseline when a newer selection fails", async () => {
  const p = createTemplate("helmet");
  const repository = createRevisionRepository(new IDBFactory());
  const first = await repository.save(p, "First pick");
  const second = await repository.save(p, "Second pick");
  const real = repository.load.bind(repository);
  vi.spyOn(repository, "load").mockImplementation((projectId, id) =>
    id === second.id
      ? Promise.reject(
          Error("This revision contains invalid project data and cannot be read."),
        )
      : real(projectId, id),
  );
  render(
    <ReviewReportDialog
      project={p}
      revisionRepository={repository}
      onClose={() => {}}
    />,
  );
  const select = screen.getByLabelText("Baseline revision");
  await screen.findByText(/First pick/);
  fireEvent.change(select, { target: { value: first.id } });
  await screen.findByText(/Baseline: First pick/);
  fireEvent.change(select, { target: { value: second.id } });
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("cannot be read");
  expect(alert.textContent).toContain("previously selected baseline");
  expect(
    (screen.getByLabelText("Baseline revision") as HTMLSelectElement).value,
  ).toBe(first.id);
  expect(screen.getByText(/Baseline: First pick/)).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: /Changes since baseline/ }),
  ).toBeTruthy();
});

it("gates downloads while a baseline resolves and clears the gate on None", async () => {
  const p = createTemplate("helmet");
  const repository = createRevisionRepository(new IDBFactory());
  const saved = await repository.save(p, "Slow baseline");
  const real = repository.load.bind(repository);
  let resolveLoad!: (revision: NamedRevision) => void;
  const pending = new Promise<NamedRevision>((resolve) => {
    resolveLoad = resolve;
  });
  vi.spyOn(repository, "load").mockImplementation((projectId, id) =>
    id === saved.id ? pending : real(projectId, id),
  );
  render(
    <ReviewReportDialog
      project={p}
      revisionRepository={repository}
      onClose={() => {}}
    />,
  );
  const select = screen.getByLabelText("Baseline revision");
  await screen.findByText(/Slow baseline/);
  const htmlButton = () =>
    screen.getByRole("button", {
      name: "Download HTML report",
    }) as HTMLButtonElement;
  const markdownButton = () =>
    screen.getByRole("button", {
      name: "Download Markdown",
    }) as HTMLButtonElement;
  expect(htmlButton().disabled).toBe(false);
  fireEvent.change(select, { target: { value: saved.id } });
  await screen.findByText(/Loading the selected baseline/);
  expect(htmlButton().disabled).toBe(true);
  expect(markdownButton().disabled).toBe(true);
  fireEvent.change(select, { target: { value: "" } });
  await screen.findByText(/Baseline: None/);
  expect(htmlButton().disabled).toBe(false);
  expect(markdownButton().disabled).toBe(false);
  await act(async () => {
    resolveLoad(await real(p.id, saved.id));
  });
  expect(screen.getByText(/Baseline: None/)).toBeTruthy();
  expect(htmlButton().disabled).toBe(false);
});

it("gates downloads while the 3D capture resolves", async () => {
  let releaseCapture!: (url: string) => void;
  const capture3d = () =>
    new Promise<string>((resolve) => {
      releaseCapture = resolve;
    });
  render(
    <ReviewReportDialog
      project={createProject("Capture gate")}
      capture3d={capture3d}
      onClose={() => {}}
    />,
  );
  const htmlButton = () =>
    screen.getByRole("button", {
      name: "Download HTML report",
    }) as HTMLButtonElement;
  fireEvent.click(screen.getByLabelText("Current 3D view (PNG)"));
  await screen.findByText(/Capturing the current 3D view/);
  expect(htmlButton().disabled).toBe(true);
  await act(async () => {
    releaseCapture("data:image/png;base64,QUJD");
  });
  expect(htmlButton().disabled).toBe(false);
  expect(await screen.findByAltText("Current 3D view")).toHaveAttribute(
    "src",
    "data:image/png;base64,QUJD",
  );
});
