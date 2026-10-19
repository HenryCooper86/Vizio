import { afterEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";
import { createTemplate } from "../model/templates";
import { createProjectRepository } from "../storage/repository";

afterEach(() => vi.unstubAllGlobals());

async function setup() {
  const p = createTemplate("helmet"),
    factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const repository = createProjectRepository(factory, localStorage);
  await repository.save(p);
  repository.remember(p.id);
  render(<App />);
  await screen.findByRole("button", { name: "Open projects" });
  return { p, repository, user: userEvent.setup() };
}

const openBrief = async (user: UserEvent) => {
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  await screen.findByRole("textbox", { name: "Target user" }, { timeout: 5000 });
};

it("authors an allocated function, keeps it through later edits, and undoes one edit", async () => {
  const { p, repository, user } = await setup();
  await openBrief(user);
  await user.click(screen.getByRole("button", { name: "Add function" }));
  await user.type(screen.getByRole("textbox", { name: "Function 1 name" }), "Record ride video");
  await user.tab();
  await user.type(screen.getByRole("textbox", { name: "Function 1 input" }), "Camera stream");
  await user.tab();
  await user.type(screen.getByRole("textbox", { name: "Function 1 action" }), "Encode to H.264");
  await user.tab();
  await user.type(screen.getByRole("textbox", { name: "Function 1 output" }), "Stored file");
  await user.tab();
  const camera = p.items.find(
    (i) => i.kind === "component" && i.asset === "microcamera",
  )!;
  await user.selectOptions(
    screen.getByRole("listbox", { name: "Function 1 linked items" }),
    camera.id,
  );
  await waitFor(async () =>
    expect((await repository.load(p.id))!.project.review?.functions).toEqual([
      {
        id: expect.any(String),
        name: "Record ride video",
        input: "Camera stream",
        action: "Encode to H.264",
        output: "Stored file",
        requirementIds: [],
        itemIds: [camera.id],
        connectionIds: [],
      },
    ]),
  );
  const requirement = p.review!.requirements[0];
  await user.selectOptions(
    screen.getByRole("listbox", { name: "Function 1 implemented requirements" }),
    requirement.id,
  );
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.functions?.[0]
        .requirementIds,
    ).toEqual([requirement.id]),
  );
  // A later edit to one field keeps the rest of the committed record.
  const action = screen.getByRole("textbox", { name: "Function 1 action" });
  await user.clear(action);
  await user.type(action, "Encode twice");
  await user.tab();
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.functions?.[0].action,
    ).toBe("Encode twice"),
  );
  const edited = (await repository.load(p.id))!.project.review!;
  expect(edited.functions![0].name).toBe("Record ride video");
  expect(edited.functions![0].itemIds).toEqual([camera.id]);
  expect(edited.functions![0].requirementIds).toEqual([requirement.id]);
  // Undo reverts only the last edit, not the whole allocation.
  await user.click(screen.getByRole("button", { name: "Close dialog" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(async () => {
    const undone = (await repository.load(p.id))!.project.review!;
    expect(undone.functions).toHaveLength(1);
    expect(undone.functions![0].action).toBe("Encode to H.264");
    expect(undone.functions![0].requirementIds).toEqual([requirement.id]);
  });
}, 15000);

it("offers functions hardware only while decisions may reference notes", async () => {
  const { p, repository, user } = await setup();
  const note = p.items.find((i) => i.kind === "note")!;
  const hardware = p.items.filter((i) => i.kind !== "note");
  await openBrief(user);
  await user.click(screen.getByRole("button", { name: "Add function" }));
  const functionItems = screen.getByRole("listbox", {
    name: "Function 1 linked items",
  });
  expect(
    within(functionItems).queryByRole("option", { name: note.label }),
  ).toBeNull();
  expect(within(functionItems).getAllByRole("option")).toHaveLength(
    hardware.length,
  );
  await user.click(screen.getByRole("button", { name: "Add decision" }));
  const decisionItems = screen.getByRole("listbox", {
    name: "Decision 1 linked items",
  });
  expect(
    within(decisionItems).getByRole("option", { name: note.label }),
  ).toBeInTheDocument();
  await user.selectOptions(decisionItems, note.id);
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.decisions?.[0].itemIds,
    ).toEqual([note.id]),
  );
}, 15000);

it("compares alternatives, records the choice, and clears it when the chosen option is removed", async () => {
  const { p, repository, user } = await setup();
  await openBrief(user);
  await user.click(screen.getByRole("button", { name: "Add decision" }));
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 question" }),
    "Wired or radio camera link?",
  );
  await user.tab();
  await user.type(screen.getByRole("textbox", { name: "Decision 1 owner" }), "Dana");
  await user.tab();
  await user.click(screen.getByRole("button", { name: "Add criterion" }));
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 criterion 1" }),
    "Cost",
  );
  await user.tab();
  await user.click(screen.getByRole("button", { name: "Add criterion" }));
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 criterion 2" }),
    "Latency",
  );
  await user.tab();
  await user.click(screen.getByRole("button", { name: "Add alternative" }));
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 alternative 1 label" }),
    "Wired harness",
  );
  await user.tab();
  await user.click(screen.getByRole("button", { name: "Add alternative" }));
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 alternative 2 label" }),
    "Radio link",
  );
  await user.tab();
  await user.type(
    screen.getByRole("textbox", {
      name: "Decision 1 alternative 1 criterion 1",
    }),
    "Low unit cost",
  );
  await user.tab();
  const chosen = screen.getByRole("combobox", { name: "Decision 1 chosen option" });
  await user.selectOptions(
    chosen,
    within(chosen).getByRole("option", { name: "1. Wired harness" }),
  );
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 rationale" }),
    "Cheap and adequate for v1",
  );
  await user.tab();
  await user.type(
    screen.getByRole("textbox", { name: "Decision 1 next action" }),
    "Bench-test cable flex",
  );
  await user.tab();
  await waitFor(async () => {
    const saved = (await repository.load(p.id))!.project.review?.decisions?.[0];
    expect(saved?.question).toBe("Wired or radio camera link?");
    expect(saved?.owner).toBe("Dana");
    expect(saved?.rationale).toBe("Cheap and adequate for v1");
    expect(saved?.nextAction).toBe("Bench-test cable flex");
    expect(saved?.criteria.map((c) => c.label)).toEqual(["Cost", "Latency"]);
    expect(saved?.alternatives.map((a) => a.label)).toEqual([
      "Wired harness",
      "Radio link",
    ]);
    expect(saved?.selectedAlternativeId).toBe(saved?.alternatives[0].id);
    expect(saved?.alternatives[0].values).toEqual({
      [saved!.criteria[0].id]: "Low unit cost",
    });
    expect(saved?.alternatives[1].values).toEqual({});
  });
  // Removing the chosen alternative clears the selection in the same commit.
  await user.click(
    screen.getByRole("button", { name: "Decision 1 remove alternative 1" }),
  );
  await waitFor(async () => {
    const saved = (await repository.load(p.id))!.project.review?.decisions?.[0];
    expect(saved?.alternatives.map((a) => a.label)).toEqual(["Radio link"]);
    expect(saved?.selectedAlternativeId).toBeUndefined();
  });
  expect(chosen).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "Close dialog" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(async () => {
    const saved = (await repository.load(p.id))!.project.review?.decisions?.[0];
    expect(saved?.alternatives).toHaveLength(2);
    expect(saved?.selectedAlternativeId).toBe(saved?.alternatives[0].id);
    expect(saved?.alternatives[0].label).toBe("Wired harness");
  });
}, 15000);

it("clears function and decision requirement links when the requirement is deleted", async () => {
  const { p, repository, user } = await setup();
  const requirement = p.review!.requirements[0];
  await openBrief(user);
  await user.click(screen.getByRole("button", { name: "Add function" }));
  await user.selectOptions(
    screen.getByRole("listbox", { name: "Function 1 implemented requirements" }),
    requirement.id,
  );
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.functions?.[0]
        .requirementIds,
    ).toEqual([requirement.id]),
  );
  await user.click(screen.getByRole("button", { name: "Add decision" }));
  await user.selectOptions(
    screen.getByRole("listbox", { name: "Decision 1 linked requirements" }),
    requirement.id,
  );
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.decisions?.[0]
        .requirementIds,
    ).toEqual([requirement.id]),
  );
  await user.click(
    screen.getByRole("button", { name: "Remove requirement 1" }),
  );
  await waitFor(async () => {
    const saved = (await repository.load(p.id))!.project.review!;
    expect(saved.requirements).toHaveLength(p.review!.requirements.length - 1);
    expect(saved.functions![0].requirementIds).toEqual([]);
    expect(saved.decisions![0].requirementIds).toEqual([]);
    // The pre-existing assumption link is cleaned in the same commit.
    expect(saved.assumptions[0].requirementIds).toEqual([]);
  });
}, 15000);
