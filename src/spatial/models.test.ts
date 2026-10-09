import { it, expect } from "vitest";
import { Box3, Vector3 } from "three";
import { ASSETS, VEHICLES } from "../assets/catalog";
import { componentModel, vehicleModel, disposeObject } from "./models";
it.each(VEHICLES)("renders nonempty finite geometry for $name", (v) => {
  const model = vehicleModel(v.id, "#CCD7E1");
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  expect(
    [size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0),
  ).toBe(true);
  disposeObject(model);
});
it.each(ASSETS)("renders nonempty finite geometry for $name", (a) => {
  const model = componentModel(a.id, "#246BCE");
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  expect(
    [size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0),
  ).toBe(true);
  disposeObject(model);
});
