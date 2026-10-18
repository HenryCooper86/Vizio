import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { createBehaviorModel } from "./model";
import { behaviorFingerprint, createBehaviorSimulation } from "./engine";
import { BehaviorRunInvalid, createBehaviorRunRepository } from "./storage";
import { behaviorRunCsv, behaviorRunJson } from "./export";
import { createProject } from "../model/projects";
import { emptyReview } from "../model/review";

beforeEach(() => vi.stubGlobal("IDBKeyRange", IDBKeyRange));
afterEach(() => vi.unstubAllGlobals());

it("rejects a claimed pass contradicted by retained full-grid values", async () => {
  const model = createBehaviorModel();
  const session = createBehaviorSimulation(model, model.scenarios[0].id);
  session.step(10000);
  const corrupted = structuredClone(session.result());
  corrupted.signals[0].values.fill(0);
  const repository = createBehaviorRunRepository(new IDBFactory());
  await expect(repository.save("project", corrupted)).rejects.toBeInstanceOf(
    BehaviorRunInvalid,
  );
  expect(() => behaviorRunJson(corrupted)).toThrow(BehaviorRunInvalid);
  expect(() => behaviorRunCsv(corrupted)).toThrow(BehaviorRunInvalid);
});

it("retains known negative evidence even before the full assertion window finishes", async () => {
  const model = createBehaviorModel();
  Object.assign(model.scenarios[0].assertions[0], {
    start: 0,
    end: 5,
    min: 1,
    max: 2,
  });
  const run = createBehaviorSimulation(model, model.scenarios[0].id).result();
  expect(run.assertions[0].status).toBe("failed");
  expect(run.completed).toBe(false);
  const repository = createBehaviorRunRepository(new IDBFactory());
  await repository.save("project", run);
  const { runs } = await repository.list("project");
  expect(runs[0].assertions[0].firstFailureTime).toBe(0);
  expect(runs[0].completed).toBe(false);
  const exported = JSON.parse(behaviorRunJson(runs[0]));
  expect(exported.assertions[0].status).toBe("failed");
  expect(exported.completed).toBe(false);
});

it("archives actual review requirements without leaking unrelated records or losing freshness", async () => {
  const project = createProject();
  project.review = emptyReview();
  project.review.requirements = [
    {
      id: "linked",
      text: "The response settles",
      verification: "Sampled range",
      itemIds: [],
      connectionIds: [],
    },
    {
      id: "unrelated",
      text: "Unrelated private review note",
      verification: "Inspection",
      itemIds: [],
      connectionIds: [],
    },
  ];
  const model = createBehaviorModel();
  model.scenarios[0].assertions[0].requirementId = "linked";
  const session = createBehaviorSimulation(
    model,
    model.scenarios[0].id,
    project.review.requirements,
  );
  session.step(10000);
  const repository = createBehaviorRunRepository(new IDBFactory());
  await repository.save(project.id, session.result());
  const saved = (await repository.list(project.id)).runs[0];
  expect(saved.assertions[0].status).toBe("passed");
  expect(saved.fingerprint).toBe(
    behaviorFingerprint(model, project.review.requirements),
  );
  const portable = JSON.parse(behaviorRunJson(saved));
  expect(
    portable.requirements.map((record: { id: string }) => record.id),
  ).toEqual(["linked"]);
});
