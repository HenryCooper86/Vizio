import { createDraftRepository } from "./drafts";
import { it, expect, vi, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import {
  createProjectRepository,
  initialProject,
  parseImport,
  PreservationFailed,
  SaveConflict,
  PROJECT_DATABASE,
  type InitialProject,
  type ProjectRepository,
} from "./repository";
import { openDatabase, runTransaction } from "./idb";
import { useProjects } from "./useProjects";
import { useEditor } from "../editor/useEditor";
import {
  createProject,
  createStarterProject,
  makeComponent,
  makeVehicle,
} from "../model/projects";
import {
  createModelRepository,
  forgetModel,
  modelMeta,
  registerModel,
  registerModels,
} from "../assets/modelStore";
const repository = () =>
  createProjectRepository(new IDBFactory(), localStorage);
const storedName = async (repo: ProjectRepository, id: string) =>
  (await repo.load(id))?.project.name;
const fulfilled = <T>(
  result: PromiseSettledResult<T>,
): result is PromiseFulfilledResult<T> => result.status === "fulfilled";
const rejected = (
  result: PromiseSettledResult<unknown>,
): result is PromiseRejectedResult => result.status === "rejected";

/** Debounce timers are driven deterministically; IndexedDB completes through
 * the real event loop (fake-indexeddb schedules outside jsdom timers). */
function useDebounceTimers() {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Corrupt a record the way bit rot or a killed write would. */
async function corrupt(factory: IDBFactory, id: string, data: string) {
  const db = await openDatabase(factory, PROJECT_DATABASE, 1, () => {});
  try {
    await runTransaction<void>(
      db,
      ["projects"],
      "readwrite",
      (stores, settle) => {
        stores.projects.put({ id, updatedAt: "", data });
        settle(undefined);
      },
    );
  } finally {
    db.close();
  }
}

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

it("migrates legacy local records into IndexedDB once without touching them", async () => {
  const legacy = createProject("Legacy concept");
  const raw = JSON.stringify({ ...legacy, schemaVersion: 4 });
  localStorage.setItem(`vizio.project.${legacy.id}`, raw);
  localStorage.setItem("vizio.backup.v1.older-era", "{old backup}");
  const factory = new IDBFactory();
  const first = await createProjectRepository(factory, localStorage).list();
  expect(first.projects.map((p) => p.id)).toContain(legacy.id);
  expect(first.unreadable).toEqual([]);
  // The localStorage era stays byte-for-byte intact; nothing is ever deleted.
  expect(localStorage.getItem(`vizio.project.${legacy.id}`)).toBe(raw);
  expect(
    await createProjectRepository(factory, localStorage).backupKeys(),
  ).toEqual(["vizio.backup.v1.older-era", `vizio.project.${legacy.id}`]);
  // Restarting re-reads the migrated store without duplicating anything.
  expect(
    (await createProjectRepository(factory, localStorage).list()).projects,
  ).toHaveLength(1);
});
it("never overwrites newer IndexedDB data with an older legacy record", async () => {
  const shared = createProject("Shared identity");
  const factory = new IDBFactory();
  await createProjectRepository(factory, null).save({
    ...shared,
    name: "Newer IDB work",
  });
  const stale = JSON.stringify({
    ...shared,
    schemaVersion: 4,
    name: "Older legacy twin",
  });
  localStorage.setItem(`vizio.project.${shared.id}`, stale);
  const listed = await createProjectRepository(factory, localStorage).list();
  expect(listed.projects).toHaveLength(1);
  expect(listed.projects[0].name).toBe("Newer IDB work");
  // The raw legacy twin is still preserved in the backup store.
  expect(
    await createProjectRepository(factory, localStorage).backupKeys(),
  ).toEqual([`vizio.project.${shared.id}`]);
  expect(localStorage.getItem(`vizio.project.${shared.id}`)).toBe(stale);
});
it("never resurrects a deleted project from its retained legacy record", async () => {
  const legacy = createProject("Deleted legacy");
  localStorage.setItem(`vizio.project.${legacy.id}`, JSON.stringify(legacy));
  const factory = new IDBFactory();
  const first = createProjectRepository(factory, localStorage);
  expect((await first.list()).projects.map((p) => p.id)).toContain(legacy.id);
  const revision = (await first.load(legacy.id))!.revision;
  await first.remove(legacy.id, revision);
  expect(await first.load(legacy.id)).toBeNull();
  // A reopened repository (reload or new tab) must keep the deletion: the
  // backup entry is the permanent per-key migration marker.
  const reopened = createProjectRepository(factory, localStorage);
  expect((await reopened.list()).projects.map((p) => p.id)).not.toContain(
    legacy.id,
  );
  expect(await reopened.load(legacy.id)).toBeNull();
  // The raw original survives for manual recovery, on both layers.
  expect(await reopened.backupKeys()).toEqual([`vizio.project.${legacy.id}`]);
  expect(localStorage.getItem(`vizio.project.${legacy.id}`)).toBeTruthy();
  // A brand-new legacy record is still imported exactly once, by the next
  // repository instance that has not yet seen it.
  const fresh = createProject("Fresh legacy");
  localStorage.setItem(`vizio.project.${fresh.id}`, JSON.stringify(fresh));
  expect(
    (await createProjectRepository(factory, localStorage).list()).projects.map(
      (p) => p.id,
    ),
  ).toContain(fresh.id);
});
it("lists healthy projects while reporting corrupt records", async () => {
  const factory = new IDBFactory();
  localStorage.setItem("vizio.project.also-broken", "{also corrupt");
  const repo = createProjectRepository(factory, localStorage);
  const good = createProject("Good concept");
  await repo.save(good);
  await corrupt(factory, "broken", "{corrupt");
  const listed = await repo.list();
  expect(listed.projects.map((p) => p.id)).toEqual([good.id]);
  expect(
    listed.unreadable.map((r) => r.id).sort(),
  ).toEqual(["also-broken", "broken"]);
  expect(listed.preservedOriginals).toEqual([]);
  const next = createProject("Still saving");
  await repo.save(next);
  expect((await repo.list()).projects.map((p) => p.id)).toContain(next.id);
});
it("rejects every operation without IndexedDB and still starts a starter concept", async () => {
  const repo = createProjectRepository(undefined, localStorage);
  await expect(repo.list()).rejects.toThrow(/IndexedDB/i);
  await expect(repo.save(createProject())).rejects.toThrow(/IndexedDB/i);
  const offline = await initialProject(repo);
  expect(offline.revision).toBeNull();
  expect(offline.project.items.length).toBeGreaterThan(0);
});
it("opens the last opened project at startup", async () => {
  const repo = repository();
  const a = createProject("A");
  await repo.save(a);
  const b = createProject("B");
  await repo.save(b);
  repo.remember(b.id);
  expect((await initialProject(repo)).project.id).toBe(b.id);
});

it("retains schema5 prototyping metadata through saves", async () => {
  const repo = repository();
  const project = createProject("Simulation concept");
  const camera = makeComponent("camera", { x: 120, y: 80 });
  camera.hardware = { powerW: 12, batteryWh: 90, source: "estimate" };
  camera.physical = { body: "dynamic", massKg: 3, friction: 0.6 };
  project.items = [camera];
  project.budget = { durationHours: 2.5 };
  project.motion = {
    scenarios: [
      {
        id: "scenario-1",
        name: "Approach",
        duration: 4,
        keyframes: [{ id: "frame-1", time: 0, poses: {}, joints: {} }],
      },
    ],
  };
  await repo.save(project);
  const loaded = (await repo.load(project.id))!;
  const stored = loaded.project.items[0];
  if (stored.kind !== "component") throw Error("expected a component");
  expect(stored.hardware).toEqual(camera.hardware);
  expect(stored.physical).toEqual(camera.physical);
  expect(loaded.project.budget).toEqual({ durationHours: 2.5 });
  expect(loaded.project.motion).toEqual(project.motion);
});

it("lets exactly one of two racing writers win and keeps the record whole", async () => {
  const factory = new IDBFactory();
  const tabA = createProjectRepository(factory, null);
  const tabB = createProjectRepository(factory, null);
  const project = createProject("Shared");
  const revision = await tabA.save(project);
  const results = await Promise.allSettled([
    tabA.save({ ...project, name: "From tab A" }, revision),
    tabB.save({ ...project, name: "From tab B" }, revision),
  ]);
  const saved = results.filter(fulfilled);
  const failed = results.filter(rejected);
  expect(saved).toHaveLength(1);
  expect(failed).toHaveLength(1);
  expect(failed[0].reason).toBeInstanceOf(SaveConflict);
  const stored = (await tabB.load(project.id))!;
  expect(["From tab A", "From tab B"]).toContain(stored.project.name);
  expect(stored.revision).toBe(saved[0].value);
});
it("runs compare-and-delete atomically against a racing save", async () => {
  const factory = new IDBFactory();
  const tabA = createProjectRepository(factory, null);
  const tabB = createProjectRepository(factory, null);
  const project = createProject("Shared");
  const revision = await tabA.save(project);
  const results = (await Promise.allSettled([
    tabA.save({ ...project, name: "Racing save" }, revision),
    tabB.remove(project.id, revision),
  ])) as PromiseSettledResult<unknown>[];
  expect(results.filter(fulfilled)).toHaveLength(1);
  expect(results.filter(rejected)).toHaveLength(1);
  const stored = await tabB.load(project.id);
  if (fulfilled(results[0])) {
    expect(stored?.project.name).toBe("Racing save");
    expect(rejected(results[1])).toBe(true);
  } else {
    expect(stored).toBeNull();
    expect(rejected(results[0])).toBe(true);
  }
});

function renderProjects(
  repository: ProjectRepository,
  initial: InitialProject,
  options?: Parameters<typeof useProjects>[3],
) {
  return renderHook(() => {
    const editor = useEditor(initial.project);
    return {
      editor,
      projects: useProjects(editor, repository, initial, options),
    };
  });
}
/** Await one IndexedDB round trip so queued callbacks have settled. */
const turn = (hook: {
  result: { current: { projects: { refresh(): Promise<void> } } };
}) =>
  act(async () => {
    await hook.result.current.projects.refresh();
  });

it("flushes the newest edit before switching and never lets the old timer overwrite it", async () => {
  useDebounceTimers();
  const a = createProject("A"),
    b = createProject("B"),
    repo = repository();
  await repo.save(b);
  const { result } = renderProjects(repo, { project: a, revision: null });
  act(() =>
    result.current.editor.dispatch({ type: "rename", name: "A edited" }),
  );
  await act(async () => {
    expect(await result.current.projects.open(b)).toBe(true);
  });
  expect(await storedName(repo, a.id)).toBe("A edited");
  expect(result.current.editor.project.id).toBe(b.id);
  // The autosave armed by the switch must not resurrect the previous project.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(await storedName(repo, a.id)).toBe("A edited");
  expect(result.current.editor.project.id).toBe(b.id);
});
it("serializes rapid edits into order and persists the newest document", async () => {
  useDebounceTimers();
  const calls: string[] = [];
  const real = repository();
  const slow: ProjectRepository = {
    ...real,
    save: async (project, expectedRevision) => {
      calls.push(`start:${project.name}`);
      await vi.advanceTimersByTimeAsync(0);
      calls.push(`end:${project.name}`);
      return real.save(project, expectedRevision);
    },
  };
  const { result } = renderProjects(slow, {
    project: createProject("Original"),
    revision: null,
  });
  act(() => result.current.editor.dispatch({ type: "rename", name: "One" }));
  await act(async () => {
    void result.current.projects.flush();
  });
  act(() => result.current.editor.dispatch({ type: "rename", name: "Two" }));
  await act(async () => {
    expect(await result.current.projects.flush()).toBe(true);
  });
  expect(calls).toEqual(["start:One", "end:One", "start:Two", "end:Two"]);
  expect(await storedName(real, result.current.editor.project.id)).toBe("Two");
});
it("recovers saving after an intermittent device failure", async () => {
  useDebounceTimers();
  const real = repository();
  let failures = 1;
  const flaky: ProjectRepository = {
    ...real,
    save: (project, expectedRevision) =>
      failures-- > 0
        ? Promise.reject(
            Object.assign(new Error("full"), { name: "QuotaExceededError" }),
          )
        : real.save(project, expectedRevision),
  };
  const { result } = renderProjects(flaky, {
    project: createProject("Original"),
    revision: null,
  });
  act(() => result.current.editor.dispatch({ type: "rename", name: "Lost" }));
  await act(async () => {
    expect(await result.current.projects.flush()).toBe(false);
  });
  expect(result.current.projects.status).toBe("Save failed");
  expect(result.current.editor.project.name).toBe("Lost");
  act(() => result.current.editor.dispatch({ type: "rename", name: "Kept" }));
  await act(async () => {
    expect(await result.current.projects.flush()).toBe(true);
  });
  expect(await storedName(real, result.current.editor.project.id)).toBe("Kept");
});
it("keeps the current document open when storage is unavailable", async () => {
  const a = createProject("A"),
    b = createProject("B"),
    repo = createProjectRepository(undefined, localStorage);
  const { result } = renderProjects(repo, { project: a, revision: null });
  await turn({ result } as never);
  await act(async () => {
    expect(await result.current.projects.open(b)).toBe(false);
  });
  expect(result.current.editor.project.id).toBe(a.id);
  expect(result.current.projects.status).toBe("Save failed");
});
it("does not autosave an uncommitted gesture preview", async () => {
  useDebounceTimers();
  const a = createProject("Original"),
    repo = repository(),
    revision = await repo.save(a);
  const { result } = renderProjects(repo, { project: a, revision });
  act(() => result.current.editor.beginGesture());
  act(() =>
    result.current.editor.previewGesture({ type: "rename", name: "Preview" }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(await storedName(repo, a.id)).toBe("Original");
  act(() => result.current.editor.commitGesture());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  await act(async () => {
    await result.current.projects.flush();
  });
  expect(await storedName(repo, a.id)).toBe("Preview");
});

async function twoTabs() {
  const repo = repository();
  const project = createProject("Shared");
  const revision = await repo.save(project);
  const initial = { project, revision };
  const hook = () => {
    const editor = useEditor(project);
    return {
      editor,
      projects: useProjects(editor, repo, initial, { channel: null }),
    };
  };
  return { repo, project, a: renderHook(hook), b: renderHook(hook) };
}
it("never lets an unchanged second tab overwrite newer saved work on pagehide", async () => {
  const { repo, project, a, b } = await twoTabs();
  act(() =>
    a.result.current.editor.dispatch({ type: "rename", name: "Latest work" }),
  );
  await act(async () => {
    await a.result.current.projects.flush();
  });
  act(() => window.dispatchEvent(new Event("pagehide")));
  await act(async () => {
    await b.result.current.projects.flush();
  });
  expect(await storedName(repo, project.id)).toBe("Latest work");
  expect(b.result.current.editor.project.name).toBe("Shared");
});
it("retains both versions and blocks switching when a stale tab has edits", async () => {
  const { repo, project, a, b } = await twoTabs();
  act(() =>
    a.result.current.editor.dispatch({
      type: "rename",
      name: "Saved elsewhere",
    }),
  );
  await act(async () => {
    await a.result.current.projects.flush();
  });
  act(() =>
    b.result.current.editor.dispatch({
      type: "rename",
      name: "My local draft",
    }),
  );
  await act(async () => {
    expect(await b.result.current.projects.flush()).toBe(false);
  });
  expect(await storedName(repo, project.id)).toBe("Saved elsewhere");
  expect(b.result.current.editor.project.name).toBe("My local draft");
  expect(b.result.current.projects.status).toBe("Save conflict");
  expect(b.result.current.projects.error).toMatch(/another tab/i);
  await act(async () => {
    expect(await b.result.current.projects.open(createProject())).toBe(false);
  });
  expect(b.result.current.editor.project.id).toBe(project.id);
});
it("opens the latest saved document even when the project list is stale", async () => {
  const repo = repository();
  const stale = createProject("Old name");
  await repo.save(stale);
  const doc = createProject();
  const { result } = renderProjects(repo, { project: doc, revision: null });
  await repo.save({ ...stale, name: "Latest name" });
  await act(async () => {
    expect(await result.current.projects.open(stale)).toBe(true);
  });
  expect(result.current.editor.project.name).toBe("Latest name");
  expect(await storedName(repo, stale.id)).toBe("Latest name");
});
it("does not adopt a newer stored revision for a stale initial document", async () => {
  const repo = repository();
  const original = createProject("Initially loaded");
  await repo.save(original);
  const initial = (await repo.load(original.id))!;
  await repo.save({
    ...original,
    name: "Saved by another tab during startup",
  });
  const { result } = renderProjects(repo, initial);
  act(() =>
    result.current.editor.dispatch({ type: "rename", name: "My local draft" }),
  );
  await act(async () => {
    expect(await result.current.projects.flush()).toBe(false);
  });
  expect(await storedName(repo, original.id)).toBe(
    "Saved by another tab during startup",
  );
  expect(result.current.editor.project.name).toBe("My local draft");
  expect(result.current.projects.status).toBe("Save conflict");
});
it("keeps the pending autosave when deleting the active project fails", async () => {
  useDebounceTimers();
  const a = createProject("A"),
    b = createProject("B"),
    repo = repository();
  await repo.save(a);
  await repo.save(b);
  const failing: ProjectRepository = {
    ...repo,
    remove: async () => {
      throw Error("Storage is unavailable");
    },
  };
  const { result } = renderProjects(failing, {
    project: a,
    revision: (await repo.load(a.id))!.revision,
  });
  act(() =>
    result.current.editor.dispatch({
      type: "rename",
      name: "Pending daily edit",
    }),
  );
  await act(async () => {
    expect(await result.current.projects.remove(a.id)).toBe(false);
  });
  expect(result.current.editor.project.id).toBe(a.id);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  await act(async () => {
    await result.current.projects.flush();
  });
  expect(await storedName(repo, a.id)).toBe("Pending daily edit");
  expect(result.current.projects.status).toBe("Saved on this device");
});
it("flushes cleanly from a freshly loaded initial document", async () => {
  const repo = repository();
  const project = createProject("Original");
  await repo.save(project);
  const { result } = renderProjects(repo, (await repo.load(project.id))!);
  act(() => result.current.editor.dispatch({ type: "rename", name: "Edited" }));
  await act(async () => {
    expect(await result.current.projects.flush()).toBe(true);
  });
  expect(await storedName(repo, project.id)).toBe("Edited");
});
it("warns before leaving while edits are unsaved and queues an early write", async () => {
  const repo = repository();
  const project = createProject("Original");
  const revision = await repo.save(project);
  const { result } = renderProjects(repo, { project, revision });
  const clean = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(clean);
  expect(clean.defaultPrevented).toBe(false);
  act(() => result.current.editor.dispatch({ type: "rename", name: "Edit" }));
  const dirty = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(dirty);
  expect(dirty.defaultPrevented).toBe(true);
  act(() => window.dispatchEvent(new Event("pagehide")));
  await act(async () => {
    await result.current.projects.flush();
  });
  expect(await storedName(repo, project.id)).toBe("Edit");
});

/** A minimal BroadcastChannel stand-in wiring hooks like same-origin tabs. */
function channelNetwork() {
  const members = new Set<BroadcastChannel>();
  return () => {
    const self = {
      onmessage: null,
      postMessage: (message: unknown) => {
        for (const member of members)
          if (member !== self && member.onmessage)
            member.onmessage({ data: message } as MessageEvent);
      },
      close: () => {},
    } as unknown as BroadcastChannel;
    members.add(self);
    return self;
  };
}
async function networkedTabs() {
  const repo = repository();
  const project = createProject("Shared");
  const revision = await repo.save(project);
  const initial = { project, revision };
  const join = channelNetwork();
  const hook = () => {
    const editor = useEditor(project);
    return {
      editor,
      projects: useProjects(editor, repo, initial, { channel: join() }),
    };
  };
  return {
    repo,
    project,
    a: renderHook(hook),
    b: renderHook(hook),
  };
}
it("clean tabs follow remote saves while dirty tabs keep their draft and block switching", async () => {
  const { repo, project, a, b } = await networkedTabs();
  act(() =>
    a.result.current.editor.dispatch({ type: "rename", name: "Latest work" }),
  );
  await act(async () => {
    await a.result.current.projects.flush();
  });
  await waitFor(() =>
    expect(b.result.current.editor.project.name).toBe("Latest work"),
  );
  act(() =>
    b.result.current.editor.dispatch({
      type: "rename",
      name: "My local draft",
    }),
  );
  act(() =>
    a.result.current.editor.dispatch({
      type: "rename",
      name: "Saved elsewhere",
    }),
  );
  await act(async () => {
    await a.result.current.projects.flush();
  });
  await waitFor(() =>
    expect(b.result.current.projects.error).toMatch(/another tab/i),
  );
  expect(b.result.current.editor.project.name).toBe("My local draft");
  expect(await storedName(repo, project.id)).toBe("Saved elsewhere");
  await act(async () => {
    expect(await b.result.current.projects.open(createProject())).toBe(false);
  });
  expect(b.result.current.editor.project.id).toBe(project.id);
});
it("keeps a remote tab's open copy when the project is deleted elsewhere", async () => {
  const { repo, project, a, b } = await networkedTabs();
  await act(async () => {
    expect(await a.result.current.projects.remove(project.id)).toBe(true);
  });
  await waitFor(() =>
    expect(b.result.current.projects.error).toMatch(/deleted in another tab/i),
  );
  expect(b.result.current.editor.project.id).toBe(project.id);
  act(() =>
    b.result.current.editor.dispatch({ type: "rename", name: "Local rescue" }),
  );
  await act(async () => {
    expect(await b.result.current.projects.flush()).toBe(false);
  });
  expect(await repo.load(project.id)).toBeNull();
  expect(b.result.current.editor.project.name).toBe("Local rescue");
});
it("defers an external reload while a live preview owns the canvas, then follows it", async () => {
  const { a, b } = await networkedTabs();
  act(() => b.result.current.editor.beginGesture());
  act(() =>
    b.result.current.editor.previewGesture({
      type: "rename",
      name: "My preview",
    }),
  );
  act(() =>
    a.result.current.editor.dispatch({ type: "rename", name: "Remote change" }),
  );
  await act(async () => {
    await a.result.current.projects.flush();
  });
  await turn(b as never);
  expect(b.result.current.editor.project.name).toBe("My preview");
  expect(b.result.current.editor.isGesturing).toBe(true);
  act(() => b.result.current.editor.cancelGesture());
  await waitFor(() =>
    expect(b.result.current.editor.project.name).toBe("Remote change"),
  );
  expect(b.result.current.editor.isGesturing).toBe(false);
});
it("refreshes a stale tab when it regains focus without a broadcast", async () => {
  const repo = repository();
  const project = createProject("Shared");
  const revision = await repo.save(project);
  const initial = { project, revision };
  const hook = () => {
    const editor = useEditor(project);
    return {
      editor,
      projects: useProjects(editor, repo, initial, { channel: null }),
    };
  };
  const a = renderHook(hook),
    b = renderHook(hook);
  act(() =>
    a.result.current.editor.dispatch({ type: "rename", name: "Focused work" }),
  );
  await act(async () => {
    await a.result.current.projects.flush();
  });
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await waitFor(() =>
    expect(b.result.current.editor.project.name).toBe("Focused work"),
  );
});

it.each(["edit", "preview"] as const)(
  "keeps a source %s made while the destination is loading",
  async (change) => {
    useDebounceTimers();
    const repo = repository(),
      a = createProject("Source"),
      b = createProject("Destination");
    const revision = await repo.save(a);
    await repo.save(b);
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const delayed: ProjectRepository = {
      ...repo,
      load: async (id) => {
        if (id === b.id) {
          entered();
          await gate;
        }
        return repo.load(id);
      },
    };
    const hook = renderProjects(
      delayed,
      { project: a, revision },
      { channel: null },
    );
    let pending!: Promise<boolean>;
    act(() => {
      pending = hook.result.current.projects.open(b);
    });
    await started;
    act(() => {
      if (change === "preview") {
        hook.result.current.editor.beginGesture();
        hook.result.current.editor.previewGesture({
          type: "rename",
          name: "Local preview",
        });
      } else {
        hook.result.current.editor.dispatch({
          type: "rename",
          name: "Local edit",
        });
      }
    });
    await act(async () => {
      release();
      expect(await pending).toBe(false);
    });
    expect(hook.result.current.editor.project.id).toBe(a.id);
    expect(hook.result.current.editor.project.name).toBe(
      change === "preview" ? "Local preview" : "Local edit",
    );
    expect(hook.result.current.editor.isGesturing).toBe(change === "preview");
    if (change === "edit") {
      await act(async () => {
        expect(await hook.result.current.projects.flush()).toBe(true);
      });
      expect(await storedName(repo, a.id)).toBe("Local edit");
      expect(hook.result.current.editor.canUndo).toBe(true);
    } else {
      expect(await storedName(repo, a.id)).toBe("Source");
      expect(hook.result.current.editor.committedProject).toBe(a);
    }
  },
);

it("does not delete an inactive project changed since the displayed listing", async () => {
  const repo = repository(),
    a = createProject("Active"),
    b = createProject("Listed version");
  const revision = await repo.save(a),
    before = await repo.save(b);
  const hook = renderProjects(
    repo,
    { project: a, revision },
    { channel: null },
  );
  await turn(hook);
  await repo.save({ ...b, name: "Newer work" }, before);
  await act(async () => {
    expect(await hook.result.current.projects.remove(b.id)).toBe(false);
  });
  expect(await storedName(repo, b.id)).toBe("Newer work");
  expect(hook.result.current.editor.project.id).toBe(a.id);
});

it("refreshes remote model metadata before parsing and adopting a custom-mounted project", async () => {
  const factory = new IDBFactory();
  const repo = createProjectRepository(factory, null);
  const models = createModelRepository(factory);
  const a = createProject("Before remote upload"),
    revision = await repo.save(a);
  const hook = renderProjects(
    repo,
    { project: a, revision },
    {
      channel: null,
      beforeRead: async () => registerModels(await models.list()),
    },
  );
  await turn(hook);
  const bytes = new ArrayBuffer(64),
    header = new DataView(bytes);
  [0x46546c67, 2, 64, 44, 0x4e4f534a].forEach((value, index) =>
    header.setUint32(index * 4, value, true),
  );
  new Uint8Array(bytes, 20).set(
    new TextEncoder().encode('{"asset":{"version":"2.0"}}'.padEnd(44, " ")),
  );
  const id = crypto.randomUUID();
  const meta = await models.restore({
    id,
    name: "Remote platform",
    kind: "vehicle",
    createdAt: new Date().toISOString(),
    bytes,
    sizeBytes: 64,
    mounts: [
      {
        id: "remote-bench",
        label: "Remote bench",
        accepts: ["camera"],
        anchor: { top: { x: 15, y: 25 }, side: { x: 15, y: 25 } },
        orientation: { top: 0, side: 0 },
        pose: { x: 0, y: 0.7, z: 0, rx: 0, ry: 0, rz: 0 },
      },
    ],
  });
  try {
    registerModel(meta);
    const vehicle = makeVehicle("custom", "top", id);
    const camera = makeComponent("camera", { x: 0, y: 0 });
    camera.mount = { hostId: vehicle.id, mountId: "remote-bench" };
    await repo.save(
      { ...a, name: "Remote custom setup", vehicle, items: [camera] },
      revision,
    );
    registerModels([]); // The receiving tab has not seen the writer's registry.
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() =>
      expect(hook.result.current.editor.project.name).toBe(
        "Remote custom setup",
      ),
    );
    expect(hook.result.current.editor.project.vehicle?.customModelId).toBe(id);
    expect(
      hook.result.current.editor.project.items[0].kind === "component" &&
        hook.result.current.editor.project.items[0].mount?.mountId,
    ).toBe("remote-bench");
    expect(modelMeta(id)?.mounts?.[0].id).toBe("remote-bench");
  } finally {
    forgetModel(id);
  }
});

it("does not turn an unsaved project's null revision into permission to delete another writer's record", async () => {
  useDebounceTimers();
  const repo = repository(),
    local = createProject("Unsaved local"),
    fallback = createProject("Fallback");
  await repo.save(fallback);
  const hook = renderProjects(
    repo,
    { project: local, revision: null },
    { channel: null },
  );
  await repo.save({ ...local, name: "Other writer's saved work" }, null);
  await act(async () => {
    expect(await hook.result.current.projects.remove(local.id)).toBe(false);
  });
  expect(await storedName(repo, local.id)).toBe("Other writer's saved work");
  expect(hook.result.current.editor.project).toBe(local);
});

it("drains a source save after edit-and-Undo before destination save ownership changes", async () => {
  useDebounceTimers();
  const repo = repository(),
    a = createProject("Source A"),
    b = createProject("Destination B");
  const revision = await repo.save(a);
  await repo.save(b);
  let releaseLoad!: () => void,
    enterLoad!: () => void,
    releaseSave!: () => void,
    enterSave!: () => void;
  const loading = new Promise<void>((resolve) => {
    enterLoad = resolve;
  });
  const loadGate = new Promise<void>((resolve) => {
    releaseLoad = resolve;
  });
  const saving = new Promise<void>((resolve) => {
    enterSave = resolve;
  });
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  const delayed: ProjectRepository = {
    ...repo,
    load: async (id) => {
      if (id === b.id) {
        enterLoad();
        await loadGate;
      }
      return repo.load(id);
    },
    save: async (project, expected) => {
      if (project.id === a.id && project.name === "A edited") {
        enterSave();
        await saveGate;
      }
      return repo.save(project, expected);
    },
  };
  const hook = renderProjects(
    delayed,
    { project: a, revision },
    { channel: null },
  );
  let opening!: Promise<boolean>, writing!: Promise<boolean>;
  act(() => {
    opening = hook.result.current.projects.open(b);
  });
  await loading;
  act(() =>
    hook.result.current.editor.dispatch({ type: "rename", name: "A edited" }),
  );
  act(() => {
    writing = hook.result.current.projects.flush();
  });
  await saving;
  act(() => hook.result.current.editor.undo());
  await act(async () => {
    releaseLoad();
    await repo.load(b.id);
  });
  expect(hook.result.current.editor.project.id).toBe(a.id);
  await act(async () => {
    releaseSave();
    expect(await writing).toBe(true);
    expect(await opening).toBe(true);
  });
  expect(await storedName(repo, a.id)).toBe("Source A");
  act(() =>
    hook.result.current.editor.dispatch({ type: "rename", name: "B edited" }),
  );
  await act(async () => {
    expect(await hook.result.current.projects.flush()).toBe(true);
  });
  expect(await storedName(repo, b.id)).toBe("B edited");
});

it("drains a deferred focus refresh when a newer active revision arrives during a write", async () => {
  const repo = repository(),
    a = createProject("Initial");
  const revision = await repo.save(a);
  const racing: ProjectRepository = {
    ...repo,
    save: async (project, expected) => {
      const own = await repo.save(project, expected);
      await repo.save({ ...project, name: "Remote after commit" }, own);
      window.dispatchEvent(new Event("focus"));
      return own;
    },
  };
  const hook = renderProjects(
    racing,
    { project: a, revision },
    { channel: null },
  );
  act(() =>
    hook.result.current.editor.dispatch({ type: "rename", name: "Local edit" }),
  );
  await act(async () => {
    expect(await hook.result.current.projects.flush()).toBe(true);
  });
  await waitFor(() =>
    expect(hook.result.current.editor.project.name).toBe("Remote after commit"),
  );
  expect(await storedName(repo, a.id)).toBe("Remote after commit");
});

it("gates saving over an unreadable record on durable preservation", async () => {
  const factory = new IDBFactory();
  const repo = createProjectRepository(factory, null);
  const project = createProject("At risk");
  await repo.save(project);
  await corrupt(factory, project.id, "{bit rot");
  // The raw original is exportable while the record stays untouched.
  expect((await repo.exportOriginal(project.id))?.data).toBe("{bit rot");
  // A lost-revision compare-and-swap may not silently replace unreadable work.
  await expect(
    repo.save({ ...project, name: "Replacement" }, null),
  ).rejects.toBeInstanceOf(SaveConflict);
  expect((await repo.exportOriginal(project.id))?.data).toBe("{bit rot");
  // When preservation itself fails, the write is cancelled with nothing
  // overwritten and the failure is distinguishable.
  const put = IDBObjectStore.prototype.put;
  const guarded = vi
    .spyOn(IDBObjectStore.prototype, "put")
    .mockImplementation(function (this: IDBObjectStore, value: unknown) {
      if (this.name === "backups")
        throw Error("simulated preservation failure");
      return put.call(this, value as never);
    });
  await expect(
    repo.save({ ...project, name: "Replacement" }),
  ).rejects.toBeInstanceOf(PreservationFailed);
  guarded.mockRestore();
  expect((await repo.exportOriginal(project.id))?.data).toBe("{bit rot");
  // Retry verifies a durable copy; only then may the record be replaced,
  // and the original it displaced stays exportable.
  expect(await repo.retryPreservation(project.id)).toBe(true);
  expect((await repo.list()).unreadable[0]?.preserved).toBe(true);
  await repo.save({ ...project, name: "Replacement" });
  const repaired = await repo.list();
  expect(repaired.projects[0]?.name).toBe("Replacement");
  expect(repaired.unreadable).toEqual([]);
  expect(repaired.preservedOriginals).toEqual([project.id]);
  expect((await repo.exportOriginal(project.id))?.data).toBe("{bit rot");
});

it("exports and explicitly deletes unreadable records without touching migration backups", async () => {
  const legacy = createProject("Legacy concept");
  const raw = JSON.stringify({ ...legacy, schemaVersion: 4 });
  localStorage.setItem(`vizio.project.${legacy.id}`, raw);
  const factory = new IDBFactory();
  const repo = createProjectRepository(factory, localStorage);
  await repo.list(); // migrate
  await corrupt(factory, legacy.id, "{rotted");
  const [record] = (await repo.list()).unreadable;
  expect(record?.id).toBe(legacy.id);
  expect(record?.preserved).toBe(false);
  expect((await repo.exportOriginal(legacy.id))?.data).toBe("{rotted");
  expect(await repo.readBackup(`vizio.project.${legacy.id}`)).toBe(raw);
  await expect(repo.discardUnreadable(legacy.id)).resolves.toBeUndefined();
  expect(await repo.load(legacy.id)).toBeNull();
  // The migration marker survives an explicit discard; nothing resurrects.
  expect(await repo.readBackup(`vizio.project.${legacy.id}`)).toBe(raw);
  expect(
    (await createProjectRepository(factory, localStorage).list()).projects,
  ).toEqual([]);
  // A record that became readable again is never deleted through recovery.
  const good = createProject("Readable again");
  await repo.save(good);
  await expect(repo.discardUnreadable(good.id)).rejects.toThrow(/read again/);
  expect((await repo.load(good.id))?.project.id).toBe(good.id);
});

it("keeps unreadable originals listed regardless of the startup fallback", async () => {
  const factory = new IDBFactory();
  const repo = createProjectRepository(factory, null);
  const only = createProject("Only concept");
  await repo.save(only);
  repo.remember(only.id);
  await corrupt(factory, only.id, "{gone");
  const start = await initialProject(repo);
  expect(start.revision).toBeNull();
  const listed = await repo.list();
  expect(listed.projects).toEqual([]);
  expect(listed.unreadable.map((r) => r.id)).toEqual([only.id]);
  expect((await repo.exportOriginal(only.id))?.data).toBe("{gone");
});

it("shows preservation failures in the banner and resumes autosave after a verified retry", async () => {
  const factory = new IDBFactory();
  const base = createProjectRepository(factory, null);
  const project = createProject("Blocked concept");
  await base.save(project);
  await corrupt(factory, project.id, "{rot");
  let failing = true;
  const repository: ProjectRepository = {
    ...base,
    save: async (p, expected) => {
      if (failing) throw new PreservationFailed("preservation failed");
      return base.save(p, expected);
    },
    retryPreservation: async (id) => !failing && base.retryPreservation(id),
  };
  const hook = renderProjects(repository, { project, revision: null });
  act(() =>
    hook.result.current.editor.dispatch({ type: "rename", name: "Local edit" }),
  );
  await act(async () => {
    expect(await hook.result.current.projects.flush()).toBe(false);
  });
  expect(hook.result.current.projects.status).toBe("Save blocked");
  expect(hook.result.current.projects.error).toMatch(/preserve/i);
  await waitFor(() =>
    expect(
      hook.result.current.projects.unreadable.map((r) => r.id),
    ).toEqual([project.id]),
  );
  // The failed write left the unreadable record untouched.
  expect((await base.exportOriginal(project.id))?.data).toBe("{rot");
  failing = false;
  await act(async () => {
    expect(
      await hook.result.current.projects.retryActivePreservation(),
    ).toBe(true);
  });
  // Preservation is verified durable and the corrupt record was never
  // replaced; the banner no longer hides the honest remaining problem.
  expect((await base.list()).unreadable[0]?.preserved).toBe(true);
  expect((await base.exportOriginal(project.id))?.data).toBe("{rot");
  await act(async () => {
    expect(await hook.result.current.projects.flush()).toBe(false);
  });
  expect(hook.result.current.projects.status).toBe("Save conflict");
});

it("prunes interface form drafts when a connection leaves the committed document", async () => {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const repo = createProjectRepository(factory, null);
  const drafts = createDraftRepository(factory);
  const project = createProject("Connected concept");
  const camera = makeComponent("microcamera", { x: 0, y: 0 });
  const mcu = makeComponent("camera", { x: 120, y: 40 });
  project.items = [camera, mcu];
  const hook = renderProjects(repo, { project, revision: null });
  act(() => {
    hook.result.current.editor.dispatch({
      type: "connect",
      source: camera.id,
      target: mcu.id,
    });
  });
  const connection =
    hook.result.current.editor.committedProject.connections[0];
  if (!connection) throw Error("expected a connection");
  await drafts.write({
    projectId: project.id,
    recordId: `interface:${connection.id}`,
    field: "form",
    content: '{"source":{"voltageMin":3}}',
    base: "{}",
  });
  // Deleting the connection through the document lifecycle — keyboard,
  // assistant, undo or restore alike — prunes its orphaned draft.
  act(() =>
    hook.result.current.editor.dispatch({ type: "delete", id: connection.id }),
  );
  await waitFor(async () =>
    expect(
      await drafts.read(project.id, `interface:${connection.id}`, "form"),
    ).toBeNull(),
  );
});
