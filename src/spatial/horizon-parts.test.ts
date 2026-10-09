import { expect, it } from "vitest";
import { Box3, Mesh, Raycaster, Vector3 } from "three";
import { componentModel } from "./parts";
import { disposeObject } from "./modeling";

it("Journey packages expose underside BGA contacts and have a chip envelope distinct from RDK boards", () => {
  const chip = componentModel("horizonjourney6p", "#246BCE");
  const rdk = componentModel("rdkx5module", "#246BCE");
  chip.updateMatrixWorld(true);
  const contact = chip.getObjectByName("bga-contact")!;
  const target = contact.getWorldPosition(new Vector3());
  const ray = new Raycaster(
    new Vector3(target.x, -1, target.z),
    new Vector3(0, 1, 0),
  );
  const hit = ray.intersectObject(chip, true)[0];
  expect(hit.object.name).toBe("bga-contact");
  const chipSize = new Box3().setFromObject(chip).getSize(new Vector3());
  const rdkSize = new Box3().setFromObject(rdk).getSize(new Vector3());
  expect(chipSize.x).toBeCloseTo(chipSize.z, 6);
  expect(chipSize.y / chipSize.x).toBeLessThan(0.1);
  expect(rdkSize.x).toBeGreaterThan(chipSize.x);
  expect(chip.getObjectByName("ceramic-package")).toBeDefined();
  expect(rdk.getObjectByName("bga-contact")).toBeUndefined();
  disposeObject(chip);
  disposeObject(rdk);
});

it("SiP modules, Matrix controller and Mono camera have their product-specific surfaces", () => {
  const sip = componentModel("horizonjourney6esip", "#246BCE");
  expect(sip.getObjectByName("sip-processor")).toBeDefined();
  expect(sip.getObjectByName("sip-passive")).toBeDefined();
  expect(sip.getObjectByName("ceramic-package")).toBeUndefined();
  const matrix = componentModel("horizonmatrix6", "#246BCE");
  const fins = matrix.children[0].children.filter(
    (part) => part.name === "cooling-fin",
  );
  const shell = matrix.getObjectByName("controller-enclosure") as Mesh;
  matrix.updateMatrixWorld(true);
  expect(fins.length).toBeGreaterThan(5);
  expect(new Box3().setFromObject(fins[0]).max.y).toBeGreaterThan(
    new Box3().setFromObject(shell).max.y,
  );
  expect(matrix.getObjectByName("controller-connector")).toBeDefined();
  const mono = componentModel("horizonmono6", "#246BCE");
  mono.updateMatrixWorld(true);
  const lens = mono.getObjectByName("optical-surface")!;
  const lensPosition = lens.getWorldPosition(new Vector3());
  const ray = new Raycaster(
    new Vector3(lensPosition.x + 0.009, lensPosition.y, -1),
    new Vector3(0, 0, 1),
  );
  expect(ray.intersectObject(mono, true)[0].object.name).toBe(
    "optical-surface",
  );
  expect(mono.getObjectByName("windshield-mount")).toBeDefined();
  [sip, matrix, mono].forEach(disposeObject);
});
