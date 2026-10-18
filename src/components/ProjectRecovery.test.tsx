import { afterEach, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { useEditor } from "../editor/useEditor";
import {
  createProjectRepository,
  PROJECT_DATABASE,
  type ProjectRepository,
} from "../storage/repository";
import { openDatabase, runTransaction } from "../storage/idb";
import { useProjects } from "../storage/useProjects";
import { createProject } from "../model/projects";
import type { Project } from "../model/types";
import { ProjectDialog } from "./ProjectDialog";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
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

function Studio({
  repository,
  project,
}: {
  repository: ProjectRepository;
  project: Project;
}) {
  const editor = useEditor(project);
  const projects = useProjects(editor, repository, {
    project,
    revision: null,
  });
  return (
    <ProjectDialog projects={projects} active={project.id} onClose={() => {}} />
  );
}

it("exports, retries, and explicitly deletes unreadable records", async () => {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const repository = createProjectRepository(factory, localStorage);
  const good = createProject("Good concept");
  await repository.save(good);
  const broken = createProject("Broken concept");
  await repository.save(broken);
  await corrupt(factory, broken.id, "{bit rot");
  const createObjectURL = vi.fn((_blob: Blob) => "blob:mock");
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectURL,
    configurable: true,
  });
  const anchorClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  render(<Studio repository={repository} project={good} />);

  // The recovery section appears regardless of which project is open.
  const recovery = await screen.findByRole("region", { name: "Recovery" });
  expect(
    within(recovery).getByRole("button", {
      name: `Retry preservation for ${broken.id}`,
    }),
  ).toBeInTheDocument();
  expect(
    within(recovery).getByRole("button", {
      name: `Download original for ${broken.id}`,
    }),
  ).toBeInTheDocument();

  // Downloading exports the unreadable record's raw original bytes.
  fireEvent.click(
    within(recovery).getByRole("button", {
      name: `Download original for ${broken.id}`,
    }),
  );
  await waitFor(() => expect(anchorClick).toHaveBeenCalled());
  const blob = createObjectURL.mock.calls.at(0)?.[0];
  expect(blob).toBeInstanceOf(Blob);
  expect(await (blob as Blob).text()).toBe("{bit rot");

  // A verified preservation removes the retry affordance.
  fireEvent.click(
    within(recovery).getByRole("button", {
      name: `Retry preservation for ${broken.id}`,
    }),
  );
  await waitFor(() =>
    expect(
      within(recovery).queryByRole("button", {
        name: `Retry preservation for ${broken.id}`,
      }),
    ).toBeNull(),
  );
  expect((await repository.list()).unreadable[0]?.preserved).toBe(true);

  // Deleting is explicit and confirmed; healthy projects are untouched.
  fireEvent.click(
    within(recovery).getByRole("button", {
      name: `Delete unreadable record ${broken.id}`,
    }),
  );
  fireEvent.click(within(recovery).getByRole("button", { name: "Yes" }));
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "Recovery" })).toBeNull(),
  );
  expect(await repository.load(broken.id)).toBeNull();
  expect((await repository.load(good.id))?.project.id).toBe(good.id);
});

it("keeps legacy originals exportable even with no unreadable records", async () => {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  localStorage.setItem("vizio.project.legacy-1", "{legacy raw}");
  const repository = createProjectRepository(factory, localStorage);
  const good = createProject("Good concept");
  await repository.save(good);
  // The migrated legacy import is corrupt; discard it so only the exportable
  // backup remains — no unreadable record is left to retry.
  await repository.discardUnreadable("legacy-1");
  const createObjectURL = vi.fn((_blob: Blob) => "blob:mock");
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: vi.fn(),
    configurable: true,
  });
  const anchorClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  render(<Studio repository={repository} project={good} />);

  // No unreadable records exist; the preserved legacy original is still
  // listed and exportable on its own.
  const recovery = await screen.findByRole("region", { name: "Recovery" });
  expect(
    within(recovery).queryByRole("button", { name: /Retry preservation/ }),
  ).toBeNull();
  fireEvent.click(
    within(recovery).getByRole("button", {
      name: "Download earlier-version original vizio.project.legacy-1",
    }),
  );
  await waitFor(() => expect(anchorClick).toHaveBeenCalled());
  const blob = createObjectURL.mock.calls.at(0)?.[0];
  expect(await (blob as Blob).text()).toBe("{legacy raw}");
});
