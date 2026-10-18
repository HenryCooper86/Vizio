import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import type { Item, NoteItem, Project } from "../model/types";
import type { MaterialRegionMap } from "../model/materials";
import { Inspector } from "./Inspector";

type Prepare = (project: Project) => void;

function note(id: string): NoteItem {
  return {
    id,
    kind: "note",
    text: "Annotation",
    label: "Note",
    x: 0,
    y: 0,
    width: 60,
    height: 40,
    rotation: 0,
    color: "#246BCE",
    locked: false,
  };
}

/**
 * Mounts the real Inspector on a real editor. `select` buttons make the
 * harness deterministic: fixed item ids, explicit selection transitions, and
 * a JSON mirror of the live document for behavioral assertions.
 */
function Harness({
  mode = "3d",
  regions = {},
  prepare,
  selections,
}: {
  mode?: "2d" | "3d";
  regions?: MaterialRegionMap;
  prepare: Prepare;
  selections: Record<string, string[]>;
}) {
  const project = createProject();
  prepare(project);
  const editor = useEditor(project);
  const mirror = (): Item[] =>
    editor.project.vehicle
      ? [editor.project.vehicle, ...editor.project.items]
      : editor.project.items;
  return (
    <>
      <Inspector
        editor={editor}
        close={() => {}}
        embedded
        mode={mode}
        materialRegions={regions}
      />
      {Object.entries(selections).map(([name, ids]) => (
        <button key={name} onClick={() => editor.selectItems(ids)}>
          {name}
        </button>
      ))}
      <button onClick={editor.undo}>Undo</button>
      <output data-testid="doc">
        {JSON.stringify(
          mirror().map((item) => ({
            id: item.id,
            color: item.color,
            materials:
              item.kind === "vehicle" || item.kind === "component"
                ? (item.materials ?? null)
                : undefined,
          })),
        )}
      </output>
    </>
  );
}

function materialsOf(id: string) {
  const doc = JSON.parse(screen.getByTestId("doc").textContent ?? "[]");
  return doc.find((entry: { id: string }) => entry.id === id)?.materials;
}

function singleLidar(prepare: Prepare = () => {}): Prepare {
  return (project) => {
    project.vehicle = null;
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    lidar.id = "lidar";
    project.items = [lidar, ...project.items.filter((i) => i.id !== "lidar")];
    prepare(project);
  };
}

it("edits the body region; Original clears only the preset and keeps the color", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={singleLidar()}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  const preset = screen.getByRole("combobox", { name: "Material preset" });
  expect(preset).toHaveValue("");
  await user.selectOptions(preset, "painted-metal");
  expect(materialsOf("lidar")).toEqual({ body: { preset: "painted-metal" } });

  const color = screen.getByLabelText("Material color");
  fireEvent.change(color, { target: { value: "#ff0000" } });
  fireEvent.blur(color);
  expect(materialsOf("lidar")).toEqual({
    body: { preset: "painted-metal", color: "#ff0000" },
  });

  await user.selectOptions(preset, "");
  expect(materialsOf("lidar")).toEqual({ body: { color: "#ff0000" } });

  await user.click(
    screen.getByRole("button", { name: "Reset material color to default" }),
  );
  expect(materialsOf("lidar")).toBeNull();
});

it("clears one finish property with Default and the whole region with Reset region", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={singleLidar((project) => {
        const lidar = project.items.find((i) => i.id === "lidar");
        if (lidar?.kind === "component")
          lidar.materials = {
            body: { preset: "steel", finish: "polished", color: "#112233" },
          };
      })}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  const finish = screen.getByRole("combobox", { name: "Surface finish" });
  expect(finish).toHaveValue("polished");
  await user.selectOptions(finish, "");
  expect(materialsOf("lidar")).toEqual({
    body: { preset: "steel", color: "#112233" },
  });
  await user.click(screen.getByRole("button", { name: "Reset region" }));
  expect(materialsOf("lidar")).toBeNull();
});

it("keeps locked objects out of material editing with an explicit count", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={singleLidar((project) => {
        const lidar = project.items.find((i) => i.id === "lidar");
        if (lidar) lidar.locked = true;
      })}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  expect(
    screen.queryByRole("combobox", { name: "Material preset" }),
  ).toBeNull();
  expect(
    screen.getByText("1 locked object was skipped — unlock it to edit materials."),
  ).toBeVisible();
});

it("shows mixed bulk values and applies one atomic, undoable edit", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{
        a: [{ id: "body", label: "Body" }],
        b: [{ id: "body", label: "Body" }],
      }}
      prepare={(project) => {
        project.vehicle = null;
        const a = makeComponent("lidar", { x: 0, y: 0 });
        a.id = "a";
        a.materials = { body: { preset: "plastic" } };
        const b = makeComponent("radar", { x: 100, y: 0 });
        b.id = "b";
        b.materials = { body: { preset: "rubber", finish: "matte" } };
        project.items = [a, b];
      }}
      selections={{ Select: ["a", "b"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  const region = screen.getByRole("combobox", { name: "Material region" });
  await user.selectOptions(
    region,
    screen.getByRole("option", { name: "Body" }),
  );
  const preset = screen.getByRole("combobox", { name: "Material preset" });
  expect(preset).toHaveValue("__mixed__");
  expect(screen.getByText("Mixed values…")).toBeVisible();
  await user.selectOptions(preset, "steel");
  expect(materialsOf("a")).toEqual({ body: { preset: "steel" } });
  expect(materialsOf("b")).toEqual({
    body: { preset: "steel", finish: "matte" },
  });
  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(materialsOf("a")).toEqual({ body: { preset: "plastic" } });
  expect(materialsOf("b")).toEqual({
    body: { preset: "rubber", finish: "matte" },
  });
});

it("skips locked objects and notes in bulk edits with clear counts", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{
        platform: [{ id: "body", label: "Body" }],
        lidar: [{ id: "body", label: "Body" }],
      }}
      prepare={(project) => {
        const platform = project.vehicle!;
        platform.id = "platform";
        platform.locked = false;
        const lidar = makeComponent("lidar", { x: 0, y: 0 });
        lidar.id = "lidar";
        lidar.locked = true;
        project.items = [lidar, note("memo")];
      }}
      selections={{ Select: ["platform", "lidar", "memo"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  const region = screen.getByRole("combobox", { name: "Material region" });
  await user.selectOptions(
    region,
    screen.getByRole("option", { name: "Body" }),
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Material preset" }),
    "aluminium",
  );
  expect(materialsOf("platform")).toEqual({ body: { preset: "aluminium" } });
  expect(materialsOf("lidar")).toBeNull();
  expect(materialsOf("memo")).toBeUndefined();
});

it("reset all materials clears overrides but keeps the layout color", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={singleLidar((project) => {
        const lidar = project.items.find((i) => i.id === "lidar");
        if (lidar?.kind === "component")
          lidar.materials = {
            body: { preset: "plastic" },
            "finish:metal": { finish: "matte" },
          };
      })}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  await user.click(screen.getByRole("button", { name: "Reset all materials" }));
  expect(materialsOf("lidar")).toBeNull();
  const doc = JSON.parse(screen.getByTestId("doc").textContent ?? "[]");
  expect(doc.find((i: { id: string }) => i.id === "lidar").color).toBe(
    "#E48937",
  );
});

it("shows saved regions that are no longer available read-only and removable", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={singleLidar((project) => {
        const lidar = project.items.find((i) => i.id === "lidar");
        if (lidar?.kind === "component")
          lidar.materials = {
            body: { preset: "plastic" },
            "finish:metal": { finish: "polished" },
          };
      })}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  expect(screen.getByText("Metal finish")).toBeVisible();
  expect(screen.getByText(/Not available on the current model/)).toBeVisible();
  expect(
    screen.queryByRole("option", { name: "Metal finish" }),
  ).toBeNull();
  await user.click(
    screen.getByRole("button", { name: "Remove saved material Metal finish" }),
  );
  expect(materialsOf("lidar")).toEqual({ body: { preset: "plastic" } });
});

it("merges slot regions per uploaded model instead of conflating slot indices", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{
        a: [{ id: "slot:0", label: "Housing" }],
        b: [{ id: "slot:0", label: "Housing" }],
        c: [{ id: "slot:0", label: "Optics" }],
      }}
      prepare={(project) => {
        project.vehicle = null;
        const a = makeComponent("custom", { x: 0, y: 0 }, "model-a");
        a.id = "a";
        const b = makeComponent("custom", { x: 100, y: 0 }, "model-a");
        b.id = "b";
        const c = makeComponent("custom", { x: 200, y: 0 }, "model-b");
        c.id = "c";
        project.items = [a, b, c];
      }}
      selections={{ Select: ["a", "b", "c"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  const region = screen.getByRole("combobox", { name: "Material region" });
  expect(
    screen.getByRole("option", { name: "Housing · 2 of 3" }),
  ).toBeVisible();
  expect(
    screen.getByRole("option", { name: "Optics · 1 of 3" }),
  ).toBeVisible();
  await user.selectOptions(
    region,
    screen.getByRole("option", { name: "Housing · 2 of 3" }),
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Material preset" }),
    "plastic",
  );
  expect(materialsOf("a")).toEqual({ "slot:0": { preset: "plastic" } });
  expect(materialsOf("b")).toEqual({ "slot:0": { preset: "plastic" } });
  expect(materialsOf("c")).toBeNull();
});

it("removes an unavailable override without clearing the same region on another asset", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ a: [{ id: "body", label: "Body" }], b: [{ id: "slot:0", label: "Housing" }] }}
      prepare={(project) => {
        project.vehicle = null;
        const a = makeComponent("camera", { x: 0, y: 0 });
        const b = makeComponent("camera", { x: 100, y: 0 });
        a.id = "a";
        b.id = "b";
        a.materials = { "slot:0": { preset: "rubber" } };
        b.materials = { "slot:0": { preset: "steel" } };
        project.items = [a, b];
      }}
      selections={{ Select: ["a", "b"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  await user.click(screen.getByRole("button", { name: "Remove saved material Material 0" }));
  expect(materialsOf("a")).toBeNull();
  expect(materialsOf("b")).toEqual({ "slot:0": { preset: "steel" } });
});

it("saves an explicitly chosen placeholder shade as a real material color", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={singleLidar()}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  const color = screen.getByLabelText("Material color");
  fireEvent.change(color, { target: { value: "#112233" } });
  fireEvent.change(color, { target: { value: "#8d949c" } });
  fireEvent.blur(color);
  expect(materialsOf("lidar")).toEqual({ body: { color: "#8d949c" } });
  await user.click(screen.getByRole("button", { name: "Reset material color to default" }));
  expect(materialsOf("lidar")).toBeNull();
});

it("never rebinds a stale region when the selection changes", async () => {
  const user = userEvent.setup();
  render(
    <Harness
      regions={{
        a: [{ id: "body", label: "Body" }],
        b: [
          { id: "slot:0", label: "Housing" },
          { id: "slot:1", label: "Optics" },
        ],
      }}
      prepare={(project) => {
        project.vehicle = null;
        const a = makeComponent("lidar", { x: 0, y: 0 });
        a.id = "a";
        const b = makeComponent("custom", { x: 100, y: 0 }, "model-b");
        b.id = "b";
        project.items = [a, b];
      }}
      selections={{ "Select A": ["a"], "Select B": ["b"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select A" }));
  const region = screen.getByRole("combobox", { name: "Material region" });
  expect(region).toHaveValue(
    (screen.getByRole("option", { name: "Body" }) as HTMLOptionElement).value,
  );
  await user.click(screen.getByRole("button", { name: "Select B" }));
  expect(screen.getByRole("combobox", { name: "Material region" })).toHaveValue(
    "",
  );
  expect(
    screen.queryByRole("combobox", { name: "Material preset" }),
  ).toBeNull();
});

it("offers a 2D hint instead of controls and keeps 2D grouping separate from 3D bulk materials", async () => {
  const user = userEvent.setup();
  const prepare = singleLidar((project) => {
    const lidar = project.items.find((i) => i.id === "lidar");
    if (lidar?.kind === "component")
      lidar.materials = { body: { preset: "glass" } };
  });
  const { unmount } = render(
    <Harness
      mode="2d"
      regions={{ lidar: [{ id: "body", label: "Body" }] }}
      prepare={prepare}
      selections={{ Select: ["lidar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  expect(
    screen.queryByRole("combobox", { name: "Material preset" }),
  ).toBeNull();
  expect(screen.getByText(/has saved 3D materials/)).toBeVisible();
  unmount();

  const threeD = render(
    <Harness
      mode="3d"
      regions={{
        lidar: [{ id: "body", label: "Body" }],
        radar: [{ id: "body", label: "Body" }],
      }}
      prepare={(project) => {
        project.vehicle = null;
        const lidar = makeComponent("lidar", { x: 0, y: 0 });
        lidar.id = "lidar";
        const radar = makeComponent("radar", { x: 100, y: 0 });
        radar.id = "radar";
        project.items = [lidar, radar];
      }}
      selections={{ Select: ["lidar", "radar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  expect(
    screen.getByRole("combobox", { name: "Material region" }),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Group selection" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Align left" })).toBeNull();
  expect(
    screen.getByRole("button", { name: "Duplicate selection" }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "Delete selection" })).toBeVisible();
  threeD.unmount();


  const { unmount: unmountSecond } = render(
    <Harness
      mode="2d"
      regions={{}}
      prepare={(project) => {
        project.vehicle = null;
        const lidar = makeComponent("lidar", { x: 0, y: 0 });
        lidar.id = "lidar";
        const radar = makeComponent("radar", { x: 100, y: 0 });
        radar.id = "radar";
        project.items = [lidar, radar];
      }}
      selections={{ Select: ["lidar", "radar"] }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Select" }));
  expect(screen.getByRole("button", { name: "Group selection" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Align left" })).toBeVisible();
  expect(
    screen.queryByRole("combobox", { name: "Material region" }),
  ).toBeNull();
  unmountSecond();
});
