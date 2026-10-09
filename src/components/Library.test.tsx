import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Library } from "./Library";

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
