import { afterEach, expect, it, vi } from "vitest";
import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";
import { createTemplate } from "../model/templates";
import { sharedDraftRepository } from "../storage/drafts";
import { createProjectRepository } from "../storage/repository";

afterEach(() => vi.unstubAllGlobals());

it("keeps compact tools keyboard operable and returns dialog focus to their trigger", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: true,
    media,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  }));
  const { user } = await setup();
  const tools = screen.getByRole("button", { name: "Studio tools" });
  expect(screen.queryByRole("button", { name: "Revisions" })).toBeNull();
  await user.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "true");
  await user.keyboard("{Escape}");
  expect(tools).toHaveFocus();
  expect(tools).toHaveAttribute("aria-expanded", "false");
  await user.click(tools);
  await user.click(screen.getByRole("button", { name: "Revisions" }));
  const dialog = await screen.findByRole("dialog", { name: "Named revisions" });
  await user.click(
    within(dialog).getByRole("button", { name: "Close dialog" }),
  );
  expect(tools).toHaveFocus();
  expect(tools).toHaveAttribute("aria-expanded", "false");
});

async function setup() {
  const p = createTemplate("helmet"),
    factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const repository = createProjectRepository(factory, localStorage);
  await repository.save(p);
  repository.remember(p.id);
  render(<App />);
  // The studio mounts only after its async startup load resolves.
  await screen.findByRole("button", { name: "Open projects" });
  return { p, repository, user: userEvent.setup() };
}
it("opens the current engineering review directly and returns to the brief", async () => {
  const { p, user } = await setup();
  await user.click(screen.getByRole("button", { name: "Engineering review" }));
  const report = await screen.findByRole(
    "dialog",
    {
      name: "Engineering review report",
    },
    { timeout: 5000 },
  );
  expect(within(report).getByText(p.review!.brief.outcome)).toBeInTheDocument();
  await user.click(
    within(report).getByRole("button", { name: "Back to brief" }),
  );
  expect(
    await screen.findByRole(
      "textbox",
      { name: "Intended outcome" },
      { timeout: 5000 },
    ),
  ).toHaveValue(p.review!.brief.outcome);
}, 15000);
it("edits the brief, saves it, and undoes the committed edit", async () => {
  const { p, repository, user } = await setup();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  const outcome = await screen.findByRole(
    "textbox",
    {
      name: "Intended outcome",
    },
    { timeout: 5000 },
  );
  await user.clear(outcome);
  await user.paste("Record the commute");
  await user.tab();
  await waitFor(async () =>
    expect((await repository.load(p.id))!.project.review?.brief.outcome).toBe(
      "Record the commute",
    ),
  );
  await user.click(screen.getByRole("button", { name: "Close dialog" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  expect(
    await screen.findByRole("textbox", { name: "Intended outcome" }),
  ).toHaveValue(p.review!.brief.outcome);
}, 15000);
it("links a requirement to hardware and an assumption to that requirement, then previews the current report", async () => {
  const { p, user, repository } = await setup();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  await user.click(
    await screen.findByRole("button", { name: "Add requirement" }),
  );
  await user.type(
    screen.getByRole("textbox", { name: "Requirement 5 statement" }),
    "Camera files must play",
  );
  await user.tab();
  const camera = p.items.find(
    (i) => i.kind === "component" && i.asset === "microcamera",
  )!;
  await user.selectOptions(
    screen.getByRole("listbox", { name: "Requirement 5 linked items" }),
    camera.id,
  );
  await user.click(screen.getByRole("button", { name: "Add assumption" }));
  await user.type(
    screen.getByRole("textbox", { name: "Assumption 4 statement" }),
    "Codec remains unknown",
  );
  await user.tab();
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.requirements,
    ).toHaveLength(5),
  );
  const req = (await repository.load(p.id))!.project.review!.requirements[4];
  await user.selectOptions(
    screen.getByRole("listbox", { name: "Assumption 4 linked requirements" }),
    req.id,
  );
  await user.click(
    screen.getByRole("button", { name: "Preview review report" }),
  );
  const report = await screen.findByRole("dialog", {
    name: "Engineering review report",
  });
  expect(
    within(report).getByRole("heading", {
      name: "Requirement 5: Camera files must play",
    }),
  ).toBeInTheDocument();
  expect(
    within(report).getByRole("heading", {
      name: "Assumption 4: Codec remains unknown",
    }),
  ).toBeInTheDocument();
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.assumptions[3]
        .requirementIds,
    ).toEqual([req.id]),
  );
});
it("cancels a text draft with Escape without changing the saved brief", async () => {
  const { p, user } = await setup();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  const input = await screen.findByRole("textbox", { name: "Target user" });
  await user.clear(input);
  await user.type(input, "Discard this draft");
  await user.keyboard("{Escape}");
  // Escape cancels the field's draft and the existing dialog's Escape handler may also close it.
  if (!screen.queryByRole("textbox", { name: "Target user" }))
    await user.click(screen.getByRole("button", { name: "Concept brief" }));
  expect(
    await screen.findByRole("textbox", { name: "Target user" }),
  ).toHaveValue(p.review!.brief.targetUser);
});
it("removes a requirement's assumption links and restores both with Undo", async () => {
  const { p, user, repository } = await setup();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  await user.click(
    await screen.findByRole("button", { name: "Remove requirement 1" }),
  );
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.requirements,
    ).toHaveLength(3),
  );
  const saved = (await repository.load(p.id))!.project.review!;
  expect(saved.assumptions[0].requirementIds).toEqual([]);
  expect(saved.assumptions[0].text).toBe(p.review!.assumptions[0].text);
  await user.click(screen.getByRole("button", { name: "Close dialog" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(async () =>
    expect((await repository.load(p.id))!.project.review).toEqual(p.review),
  );
});
it("renders the interface workbench and evidence freshness under the brief", async () => {
  const { user } = await setup();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  const brief = await screen.findByRole("textbox", { name: "Target user" }, { timeout: 5000 });
  expect(
    await screen.findByRole("region", { name: "Interface workbench" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("region", { name: "Evidence freshness" }),
  ).toBeInTheDocument();
  // They sit inside the brief's fieldset and never displace the brief.
  expect(brief).toBeInTheDocument();
}, 15000);
it("recovers an unsaved brief draft with explicit Restore, focus, and cleanup", async () => {
  const { p, user } = await setup();
  const drafts = sharedDraftRepository();
  await drafts.write({
    projectId: p.id,
    recordId: "brief",
    field: "targetUser",
    content: "Rescued commuter",
    base: p.review!.brief.targetUser,
  });
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  const input = await screen.findByRole(
    "textbox",
    { name: "Target user" },
    { timeout: 5000 },
  );
  // The stored draft is offered, never applied automatically.
  expect(input).toHaveValue(p.review!.brief.targetUser);
  const restore = await screen.findByRole(
    "button",
    { name: "Restore draft" },
    { timeout: 5000 },
  );
  await user.click(restore);
  expect(input).toHaveValue("Rescued commuter");
  expect(input).toHaveFocus();
  // Committing the restored text removes the stored draft.
  await user.tab();
  await waitFor(async () =>
    expect(await drafts.read(p.id, "brief", "targetUser")).toBeNull(),
  );
}, 15000);
it("deletes a removed requirement's drafts with it", async () => {
  const { p, repository, user } = await setup();
  const drafts = sharedDraftRepository();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  await user.click(
    await screen.findByRole("button", { name: "Add requirement" }),
  );
  const statement = await screen.findByRole("textbox", {
    name: "Requirement 5 statement",
  });
  await user.type(statement, "Drafted requirement");
  await user.tab();
  await waitFor(async () =>
    expect(
      (await repository.load(p.id))!.project.review?.requirements,
    ).toHaveLength(5),
  );
  const requirement = (await repository.load(p.id))!.project.review!
    .requirements[4];
  // Committing remounts the statement field (it is keyed by text), so query
  // the current node before leaving uncommitted text behind.
  const committed = await screen.findByRole("textbox", {
    name: "Requirement 5 statement",
  });
  await user.type(committed, " never committed");
  await waitFor(async () =>
    expect(await drafts.read(p.id, requirement.id, "text")).toMatchObject({
      content: "Drafted requirement never committed",
    }),
  );
  // A direct activation removes the record without blurring a commit first,
  // so the removal itself must clean the record's drafts.
  fireEvent.click(screen.getByRole("button", { name: "Remove requirement 5" }));
  await waitFor(async () =>
    expect(await drafts.read(p.id, requirement.id, "text")).toBeNull(),
  );
}, 15000);
