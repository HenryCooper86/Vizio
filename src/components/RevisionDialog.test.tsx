import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { useEditor, type Editor } from "../editor/useEditor";
import { createProject } from "../model/projects";
import {
  createRevisionRepository,
  type RevisionRepository,
} from "../storage/revisions";
import { RevisionDialog } from "./RevisionDialog";
import type { Project } from "../model/types";

function setup(project: Project, repository: RevisionRepository) {
  let editor: Editor;
  function Harness() {
    editor = useEditor(project);
    return (
      <RevisionDialog
        editor={editor}
        repository={repository}
        onClose={() => {}}
      />
    );
  }
  const rendered = render(<Harness />);
  return { ...rendered, editor: () => editor! };
}
it("saves a labelled committed snapshot and previews its details", async () => {
  const p = createProject("Live draft"),
    repository = createRevisionRepository(new IDBFactory());
  setup(p, repository);
  await screen.findByText(/No revisions yet/);
  fireEvent.change(screen.getByLabelText("Revision name"), {
    target: { value: "Design review" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save revision" }));
  await screen.findByRole("button", { name: /Preview Design review/ });
  expect((await repository.list(p.id)).revisions[0].project.name).toBe(
    "Live draft",
  );
  expect(
    screen.getByRole("button", { name: "Already current" }),
  ).toBeDisabled();
  expect(screen.getByLabelText("Revision preview")).toHaveTextContent(
    "Live draft",
  );
});
it("preserves a recovery snapshot before restoring as one undoable edit", async () => {
  const p = createProject("Current work"),
    repository = createRevisionRepository(new IDBFactory());
  await repository.save({ ...p, name: "Earlier work" }, "First review");
  const harness = setup(p, repository);
  await screen.findByRole("button", { name: /Preview First review/ });
  fireEvent.click(screen.getByRole("button", { name: "Restore revision" }));
  await waitFor(() =>
    expect(harness.editor().project.name).toBe("Earlier work"),
  );
  expect(harness.editor().project.id).toBe(p.id);
  const recovery = (await repository.list(p.id)).revisions.find(
    (r) => r.kind === "recovery",
  );
  expect(recovery?.project.name).toBe("Current work");
  act(() => harness.editor().undo());
  expect(harness.editor().project.name).toBe("Current work");
});
it("leaves current edits intact if recovery storage fails", async () => {
  const p = createProject("Current work"),
    repository = createRevisionRepository(new IDBFactory());
  await repository.save({ ...p, name: "Earlier work" }, "First review");
  vi.spyOn(repository, "save").mockRejectedValue(new Error("Storage full"));
  const harness = setup(p, repository);
  await screen.findByRole("button", { name: /Preview First review/ });
  fireEvent.click(screen.getByRole("button", { name: "Restore revision" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Storage full/);
  expect(harness.editor().project).toBe(p);
  expect(harness.editor().canUndo).toBe(false);
});
it.each(["edit", "switch", "gesture"])(
  "cancels async restore after a concurrent %s",
  async (change) => {
    const p = createProject("Current work"),
      repository = createRevisionRepository(new IDBFactory());
    await repository.save({ ...p, name: "Earlier work" }, "First review");
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const save = repository.save;
    vi.spyOn(repository, "save").mockImplementation(async (...args) => {
      const saved = await save(...args);
      await pending;
      return saved;
    });
    const harness = setup(p, repository);
    await screen.findByRole("button", { name: /Preview First review/ });
    fireEvent.click(screen.getByRole("button", { name: "Restore revision" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Restoring/ })).toBeDisabled(),
    );
    await waitFor(async () =>
      expect((await repository.list(p.id)).revisions).toHaveLength(2),
    );
    act(() => {
      if (change === "edit")
        harness.editor().dispatch({ type: "rename", name: "New edit" });
      if (change === "switch")
        harness.editor().replaceProject(createProject("Other project"));
      if (change === "gesture") harness.editor().beginGesture();
    });
    await act(async () => {
      release();
      await pending;
    });
    await screen.findByRole("alert");
    expect(harness.editor().project.name).toBe(
      change === "edit"
        ? "New edit"
        : change === "switch"
          ? "Other project"
          : "Current work",
    );
  },
);
it("disables saving during an uncommitted gesture", async () => {
  const p = createProject(),
    repository = createRevisionRepository(new IDBFactory());
  const harness = setup(p, repository);
  await screen.findByText(/No revisions yet/);
  fireEvent.change(screen.getByLabelText("Revision name"), {
    target: { value: "Preview" },
  });
  act(() => harness.editor().beginGesture());
  expect(screen.getByRole("button", { name: "Save revision" })).toBeDisabled();
});
