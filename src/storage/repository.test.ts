import { it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { createRepository, parseImport } from "./repository";
import { useProjects } from "./useProjects";
import { useEditor } from "../editor/useEditor";
import { createProject, createStarterProject } from "../model/projects";
afterEach(() => vi.useRealTimers());
it("lists healthy projects without rewriting corrupt records", () => {
  const good = createProject("Good concept"),
    r = createRepository(localStorage);
  r.save(good);
  localStorage.setItem("vizio.project.broken", "{broken");
  expect(r.list().projects.map((p) => p.id)).toContain(good.id);
  expect(r.list().unreadableKeys).toContain("vizio.project.broken");
  expect(localStorage.getItem("vizio.project.broken")).toBe("{broken");
});
it("reports storage quota failures", () => {
  const storage = {
    length: 0,
    key: () => null,
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {
      throw new DOMException("Full", "QuotaExceededError");
    },
  };
  expect(() => createRepository(storage).save(createProject())).toThrow();
});
it("rejects oversized and malformed imports before opening a document", () => {
  expect(() => parseImport(" ".repeat(2 * 1024 * 1024 + 1))).toThrow();
  expect(() => parseImport("{bad")).toThrow();
  expect(() =>
    parseImport(JSON.stringify({ ...createProject(), schemaVersion: 99 })),
  ).toThrow();
});
it("imports an independent editable document", () => {
  const original = createStarterProject(),
    imported = parseImport(JSON.stringify(original));
  expect(imported.id).not.toBe(original.id);
  expect(imported.items).toEqual(original.items);
});
it("flushes the newest edit before switching and never lets the old timer overwrite it", () => {
  vi.useFakeTimers();
  const a = createProject("A"),
    b = createProject("B"),
    r = createRepository(localStorage);
  r.save(b);
  const { result } = renderHook(() => {
    const editor = useEditor(a);
    return { editor, projects: useProjects(editor, r) };
  });
  act(() =>
    result.current.editor.dispatch({ type: "rename", name: "A edited" }),
  );
  act(() => {
    expect(result.current.projects.open(b)).toBe(true);
  });
  expect(r.load(a.id).name).toBe("A edited");
  act(() => vi.advanceTimersByTime(500));
  expect(result.current.editor.project.id).toBe(b.id);
  expect(r.load(a.id).name).toBe("A edited");
});
it("keeps the current document open if saving fails", () => {
  const a = createProject("A"),
    b = createProject("B"),
    r = createRepository({
      length: 0,
      key: () => null,
      getItem: () => null,
      removeItem: () => {},
      setItem: () => {
        throw Error("Full");
      },
    });
  const { result } = renderHook(() => {
    const editor = useEditor(a);
    return { editor, projects: useProjects(editor, r) };
  });
  act(() => {
    expect(result.current.projects.open(b)).toBe(false);
  });
  expect(result.current.editor.project.id).toBe(a.id);
  expect(result.current.projects.status).toBe("Save failed");
});
it("does not autosave an uncommitted gesture preview", () => {
  vi.useFakeTimers();
  const a = createProject("Original"),
    r = createRepository(localStorage);
  r.save(a);
  const { result } = renderHook(() => {
    const editor = useEditor(a);
    useProjects(editor, r);
    return editor;
  });
  act(() => result.current.beginGesture());
  act(() => result.current.previewGesture({ type: "rename", name: "Preview" }));
  act(() => vi.advanceTimersByTime(500));
  expect(r.load(a.id).name).toBe("Original");
  act(() => result.current.commitGesture());
  act(() => vi.advanceTimersByTime(500));
  expect(r.load(a.id).name).toBe("Preview");
});

function twoTabs() {
  const repository = createRepository(localStorage);
  const project = createProject("Shared");
  repository.save(project);
  const hook = () => {
    const editor = useEditor(project);
    return { editor, projects: useProjects(editor, repository) };
  };
  return { repository, project, a: renderHook(hook), b: renderHook(hook) };
}
it("never lets an unchanged second tab overwrite newer saved work on pagehide", () => {
  const { repository, project, a } = twoTabs();
  act(() =>
    a.result.current.editor.dispatch({ type: "rename", name: "Latest work" }),
  );
  act(() => {
    a.result.current.projects.flush();
  });
  act(() => window.dispatchEvent(new Event("pagehide")));
  expect(repository.load(project.id).name).toBe("Latest work");
});
it("retains both versions and blocks switching when a stale tab has edits", () => {
  const { repository, project, a, b } = twoTabs();
  act(() =>
    a.result.current.editor.dispatch({
      type: "rename",
      name: "Saved elsewhere",
    }),
  );
  act(() => {
    a.result.current.projects.flush();
  });
  act(() =>
    b.result.current.editor.dispatch({
      type: "rename",
      name: "My local draft",
    }),
  );
  act(() => {
    expect(b.result.current.projects.flush()).toBe(false);
  });
  expect(repository.load(project.id).name).toBe("Saved elsewhere");
  expect(b.result.current.editor.project.name).toBe("My local draft");
  expect(b.result.current.projects.error).toMatch(/another tab/i);
  act(() => {
    expect(b.result.current.projects.open(createProject())).toBe(false);
  });
  expect(b.result.current.editor.project.id).toBe(project.id);
});
it("opens the latest saved document even when the project list is stale", () => {
  const repository = createRepository(localStorage);
  const stale = createProject("Old name");
  repository.save(stale);
  const { result } = renderHook(() => {
    const editor = useEditor(createProject());
    return { editor, projects: useProjects(editor, repository) };
  });
  repository.save({ ...stale, name: "Latest name" });
  act(() => {
    expect(result.current.projects.open(stale)).toBe(true);
  });
  expect(result.current.editor.project.name).toBe("Latest name");
  expect(repository.load(stale.id).name).toBe("Latest name");
});
