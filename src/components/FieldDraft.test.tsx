import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { IDBFactory } from "fake-indexeddb";
import { createDraftRepository } from "../storage/drafts";
import { TextField } from "./Fields";

/** Draft persistence debounces on jsdom timers; IndexedDB itself completes
 * through the real event loop (fake-indexeddb escapes jsdom timers). */
function useDebounceTimers() {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const key = { projectId: "p1", recordId: "brief", field: "problem" };

function CommittedField({ start }: { start: string }) {
  const [value, setValue] = useState(start);
  return (
    <TextField
      value={value}
      onCommit={setValue}
      label="Problem"
      multiline
      draftKey={key}
    />
  );
}

function setup(start = "committed text") {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const store = createDraftRepository(factory);
  return { store, renderField: () => render(<CommittedField start={start} />) };
}

it("offers a saved draft for explicit restore, then keeps the commit clean", async () => {
  const { store } = setup();
  await store.write({
    ...key,
    content: "rescued draft text",
    base: "committed text",
  });
  const commit = vi.fn();
  render(
    <TextField
      value="committed text"
      onCommit={commit}
      label="Problem"
      multiline
      draftKey={key}
    />,
  );
  const field = screen.getByLabelText("Problem") as HTMLTextAreaElement;
  // The stored draft is never applied automatically.
  await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
  expect(field.value).toBe("committed text");
  expect(commit).not.toHaveBeenCalled();
  expect(screen.getByRole("status").textContent).toMatch(/draft/i);
});

it("restores a draft into the field with focus kept, and cleans up on commit", async () => {
  const { store, renderField } = setup();
  await store.write({
    ...key,
    content: "rescued draft text",
    base: "committed text",
  });
  renderField();
  const field = screen.getByLabelText("Problem") as HTMLTextAreaElement;
  await waitFor(() => screen.getByRole("button", { name: "Restore draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Restore draft" }));
  // Restored text is placed for review, focused, and still uncommitted.
  expect(field.value).toBe("rescued draft text");
  expect(field).toHaveFocus();
  expect(screen.queryByRole("button", { name: "Restore draft" })).toBeNull();
  fireEvent.blur(field);
  await waitFor(() => expect(field.value).toBe("rescued draft text"));
  // The commit landed, so the stored draft is removed.
  await waitFor(() =>
    expect(
      store.read(key.projectId, key.recordId, key.field),
    ).resolves.toBeNull(),
  );
});

it("discards a saved draft explicitly", async () => {
  const { store, renderField } = setup();
  await store.write({
    ...key,
    content: "rescued draft text",
    base: "committed text",
  });
  renderField();
  const field = screen.getByLabelText("Problem");
  await waitFor(() => screen.getByRole("button", { name: "Discard draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
  expect((field as HTMLTextAreaElement).value).toBe("committed text");
  expect(screen.queryByRole("status")).toBeNull();
  await waitFor(() =>
    expect(
      store.read(key.projectId, key.recordId, key.field),
    ).resolves.toBeNull(),
  );
});

it("warns when the committed text changed after the draft was written", async () => {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  await createDraftRepository(factory).write({
    ...key,
    content: "stale draft",
    base: "old base",
  });
  render(
    <TextField
      value="newer committed text"
      onCommit={() => undefined}
      label="Problem"
      multiline
      draftKey={key}
    />,
  );
  const notice = await waitFor(() => screen.getByRole("status"));
  expect(notice.textContent).toMatch(/changed after this draft/i);
});

it("preserves typing as a draft, then removes it once committed", async () => {
  useDebounceTimers();
  const { store, renderField } = setup();
  renderField();
  const field = screen.getByLabelText("Problem") as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: "typed but not committed" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
  expect(
    await store.read(key.projectId, key.recordId, key.field),
  ).toMatchObject({
    content: "typed but not committed",
    base: "committed text",
  });
  fireEvent.blur(field);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(await store.read(key.projectId, key.recordId, key.field)).toBeNull();
});

it("removes an escape-cancelled draft", async () => {
  useDebounceTimers();
  const { store, renderField } = setup();
  renderField();
  const field = screen.getByLabelText("Problem") as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: "typing to cancel" } });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
  });
  expect(
    await store.read(key.projectId, key.recordId, key.field),
  ).toMatchObject({ content: "typing to cancel" });
  fireEvent.keyDown(field, { key: "Escape" });
  expect(field.value).toBe("committed text");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(await store.read(key.projectId, key.recordId, key.field)).toBeNull();
});

it("keeps drafts namespaced per field, with no cross-project leakage", async () => {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  const store = createDraftRepository(factory);
  render(
    <TextField
      value="committed"
      onCommit={() => undefined}
      label="Problem"
      multiline
      draftKey={{ projectId: "other", recordId: "brief", field: "problem" }}
    />,
  );
  await store.write({
    projectId: "p1",
    recordId: "brief",
    field: "problem",
    content: "p1 draft",
    base: "committed",
  });
  // Another project's draft is never offered here.
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, 0);
  await promise;
  expect(screen.queryByRole("status")).toBeNull();
  expect(await store.read("p1", "brief", "problem")).toMatchObject({
    content: "p1 draft",
  });
});

it("warns instead of claiming recovery when a draft exceeds the bound", async () => {
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  render(<CommittedField start="committed text" />);
  const field = screen.getByLabelText("Problem") as HTMLTextAreaElement;
  fireEvent.change(field, {
    target: { value: "x".repeat(32 * 1024 + 1) },
  });
  const warning = await screen.findByRole("alert", {}, { timeout: 3000 });
  expect(warning.textContent).toMatch(/too long/i);
});

it("warns when draft storage fails instead of implying a safety net", async () => {
  vi.stubGlobal("indexedDB", {
    open: () => {
      throw Error("storage gone");
    },
  });
  render(<CommittedField start="committed text" />);
  const field = screen.getByLabelText("Problem") as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: "precious text" } });
  const warning = await screen.findByRole("alert", {}, { timeout: 3000 });
  expect(warning.textContent).toMatch(/unavailable|commit this text/i);
});
