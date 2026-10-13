import { expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Library } from "./Library";
import { registerModels, forgetModel } from "../assets/modelStore";

const componentMeta = {
  id: "pod-a",
  name: "Pod A",
  kind: "component" as const,
  createdAt: "2026-10-10T01:00:00.000Z",
  sizeBytes: 4096,
};
const vehicleMeta = {
  id: "pod-b",
  name: "Pod B",
  kind: "vehicle" as const,
  createdAt: "2026-10-10T02:00:00.000Z",
  sizeBytes: 8192,
};

function renderLibrary() {
  const onAdd = vi.fn();
  render(
    <Library onAdd={onAdd} onVehicle={vi.fn()} vehicle="car" close={vi.fn()} />,
  );
  return { user: userEvent.setup(), onAdd };
}

it("keeps camera search within the selected collection", async () => {
  const { user } = renderLibrary();
  await user.type(screen.getByRole("searchbox"), "camera");
  const collection = screen.getByRole("combobox", { name: "Asset collection" });
  await user.selectOptions(collection, "automotive");
  expect(screen.getByRole("button", { name: "Add Camera" })).toHaveTextContent(
    "Automotive",
  );
  await user.selectOptions(collection, "compact");
  expect(
    screen.queryByRole("button", { name: "Add Camera" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getAllByRole("button", { name: /Add .*camera/i }).length,
  ).toBeGreaterThan(0);
  expect(
    screen.getByRole("button", { name: "Add Micro camera" }),
  ).toHaveTextContent("Compact & wearable");
  await user.selectOptions(collection, "all");
  expect(
    screen.getByRole("button", { name: "Add Camera" }),
  ).toBeInTheDocument();
  expect(
    screen.getAllByRole("button", { name: /Add .*camera/i }).length,
  ).toBeGreaterThan(1);
});

it("finds wearable helmets and adds the chosen part", async () => {
  const { user, onAdd } = renderLibrary();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Asset collection" }),
    "compact",
  );
  await user.type(screen.getByRole("searchbox"), "helmet");
  const helmets = screen.getAllByRole("button", { name: /Add .*helmet/i });
  expect(helmets.length).toBeGreaterThanOrEqual(2);
  await user.click(helmets[0]);
  expect(onAdd).toHaveBeenCalledOnce();
  expect(onAdd.mock.calls[0][0]).toMatch(/helmet/);
});

it("finds RDK X5 by its alternate name and exposes official resources", async () => {
  const { user, onAdd } = renderLibrary();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Asset collection" }),
    "drobotics",
  );
  await user.type(screen.getByRole("searchbox"), "x5 rdk");
  await user.click(screen.getByRole("button", { name: "Add RDK X5" }));
  expect(onAdd).toHaveBeenCalledWith("rdkx5");
  expect(
    screen.getByRole("link", { name: "Official accessories" }),
  ).toHaveAttribute("href", "https://en.d-robotics.cc/accessories");
  expect(
    screen.getByRole("link", { name: "Compatibility guide" }),
  ).toHaveAttribute(
    "href",
    "https://developer.d-robotics.cc/rdk_x_doc/en/Quick_start/accessory",
  );
});

it("clears query, category and collection together after an empty result", async () => {
  const { user } = renderLibrary();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Asset collection" }),
    "compact",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Asset category" }),
    "wearables",
  );
  await user.type(screen.getByRole("searchbox"), "nonexistent part");
  expect(screen.getByText("No parts found.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(
    screen.getByRole("combobox", { name: "Asset collection" }),
  ).toHaveValue("all");
  expect(screen.getByRole("combobox", { name: "Asset category" })).toHaveValue(
    "all",
  );
  expect(
    screen.getByRole("button", { name: "Add Camera" }),
  ).toBeInTheDocument();
});

it("adds Horizon hardware from its collection and exposes official solution resources", async () => {
  const { user, onAdd } = renderLibrary();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Asset collection" }),
    "horizon",
  );
  await user.type(screen.getByRole("searchbox"), "征程6P");
  await user.click(
    screen.getByRole("button", { name: "Add Horizon Journey 6P" }),
  );
  expect(onAdd).toHaveBeenCalledWith("horizonjourney6p");
  expect(
    screen.getByRole("link", { name: "SuperDrive solution" }),
  ).toHaveAttribute(
    "href",
    "https://www.horizon.auto/en/solutions/horizon-superdrive",
  );
  expect(
    screen.queryByRole("button", { name: "Add RDK X5" }),
  ).not.toBeInTheDocument();
});

it("uploads a model, lists it, and uses it as a component or platform", async () => {
  registerModels([componentMeta, vehicleMeta]);
  const onAdd = vi.fn(),
    onVehicle = vi.fn(),
    onUpload = vi.fn().mockResolvedValue(undefined),
    onDelete = vi.fn().mockResolvedValue(undefined);
  render(
    <Library
      onAdd={onAdd}
      onVehicle={onVehicle}
      vehicle="car"
      close={vi.fn()}
      customModels={[componentMeta, vehicleMeta]}
      onUploadModel={onUpload}
      onDeleteModel={onDelete}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Models 2/ }));
  await user.click(screen.getByRole("button", { name: "Use Pod A" }));
  expect(onAdd).toHaveBeenCalledWith("custom", componentMeta.id);
  await user.click(screen.getByRole("button", { name: "Use Pod B" }));
  expect(onVehicle).toHaveBeenCalledWith("custom", vehicleMeta.id);
  await user.click(screen.getByRole("button", { name: "Delete Pod A" }));
  expect(onDelete).toHaveBeenCalledWith(componentMeta.id);
  // Uploads carry the chosen usage and the typed name (or the file's).
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Upload usage" }),
    "vehicle",
  );
  await user.type(screen.getByRole("textbox", { name: "Model name" }), "Rover");
  const file = new File([new ArrayBuffer(64)], "rover.glb");
  await user.upload(screen.getByLabelText("Upload GLB"), file);
  await waitFor(() =>
    expect(onUpload).toHaveBeenCalledWith(file, "vehicle", "Rover"),
  );
  forgetModel("pod-a");
  forgetModel("pod-b");
});

it("shows upload failures inline and lists uploads in the parts grid", async () => {
  registerModels([componentMeta]);
  const onUpload = vi
    .fn()
    .mockRejectedValue(new Error("Only binary glTF (.glb) models are supported."));
  render(
    <Library
      onAdd={vi.fn()}
      onVehicle={vi.fn()}
      vehicle="car"
      close={vi.fn()}
      customModels={[componentMeta]}
      onUploadModel={onUpload}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Models 1/ }));
  const file = new File([new ArrayBuffer(16)], "broken.glb");
  await user.upload(screen.getByLabelText("Upload GLB"), file);
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(/Only binary glTF/),
  );
  await user.click(screen.getByRole("button", { name: /^Components \d+$/ }));
  expect(
    screen.getByRole("button", { name: "Add Pod A" }),
  ).toBeInTheDocument();
  forgetModel("pod-a");
});
