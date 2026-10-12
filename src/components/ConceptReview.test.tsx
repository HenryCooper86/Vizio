import { expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";
import { createTemplate } from "../model/templates";
import { createRepository } from "../storage/repository";

function setup() {
  const p = createTemplate("helmet"),
    repository = createRepository(localStorage);
  repository.save(p);
  repository.remember(p.id);
  render(<App />);
  return { p, repository, user: userEvent.setup() };
}
it("edits the brief, saves it, and undoes the committed edit", async () => {
  const { p, repository, user } = setup();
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
  await waitFor(() =>
    expect(repository.load(p.id).review?.brief.outcome).toBe(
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
  const { p, user, repository } = setup();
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
  await waitFor(() =>
    expect(repository.load(p.id).review?.requirements).toHaveLength(5),
  );
  const req = repository.load(p.id).review!.requirements[4];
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
  await waitFor(() =>
    expect(repository.load(p.id).review?.assumptions[3].requirementIds).toEqual(
      [req.id],
    ),
  );
});
it("cancels a text draft with Escape without changing the saved brief", async () => {
  const { p, user } = setup();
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
  const { p, user, repository } = setup();
  await user.click(screen.getByRole("button", { name: "Concept brief" }));
  await user.click(
    await screen.findByRole("button", { name: "Remove requirement 1" }),
  );
  await waitFor(() =>
    expect(repository.load(p.id).review?.requirements).toHaveLength(3),
  );
  expect(repository.load(p.id).review?.assumptions[0].requirementIds).toEqual(
    [],
  );
  expect(repository.load(p.id).review?.assumptions[0].text).toBe(
    p.review!.assumptions[0].text,
  );
  await user.click(screen.getByRole("button", { name: "Close dialog" }));
  await user.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(repository.load(p.id).review).toEqual(p.review));
});
