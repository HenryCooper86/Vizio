import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createBehaviorModel } from "./model";
import type {
  BehaviorModel,
  BehaviorRequirement,
  BehaviorScenario,
} from "./types";
import { useBehaviorRunSession } from "./useBehaviorRunSession";
import { behaviorFingerprint } from "./engine";

const NO_REQUIREMENTS: BehaviorRequirement[] = [];

/**
 * Lifecycle regressions for the live run session, exercised against the real
 * fixed-step engine (no mocked echoes). Step/Reset are synchronous; only
 * run-to-completion is awaited. The owned behaviors under test are:
 *   - Step advances exactly one sample and holds the authoring lock (active)
 *     until Reset releases it;
 *   - a model or scenario swap aborts an in-flight/paused session so a stale
 *     run can never attach to the new selection;
 *   - startOrResume drains through bounded slices to a completed, frozen run.
 */
describe("useBehaviorRunSession", () => {
  it("steps exactly one sample at a time and holds the authoring lock until Reset", () => {
    const model = createBehaviorModel("response");
    const { result } = renderHook(
      ({ model, scenarioId, requirements }) =>
        useBehaviorRunSession(model, scenarioId, requirements),
      {
        initialProps: {
          model,
          scenarioId: null as string | null,
          requirements: NO_REQUIREMENTS,
        },
      },
    );

    expect(result.current.status).toBe("idle");
    expect(result.current.active).toBe(false);
    expect(result.current.run).toBeNull();

    act(() => result.current.stepOnce());
    expect(result.current.status).toBe("paused");
    expect(result.current.active).toBe(true);
    expect(result.current.run?.times).toHaveLength(2);
    expect(result.current.run?.times[0]).toBe(0);
    expect(result.current.run?.times.at(-1)).toBeCloseTo(0.01, 6);

    act(() => result.current.stepOnce());
    expect(result.current.run?.times).toHaveLength(3);
    expect(result.current.run?.times.at(-1)).toBeCloseTo(0.02, 6);

    act(() => result.current.reset());
    expect(result.current.status).toBe("idle");
    expect(result.current.run).toBeNull();
    expect(result.current.active).toBe(false);
  });

  it("runs to completion in bounded slices and releases the authoring lock", async () => {
    const model = createBehaviorModel("response");
    const { result } = renderHook(() =>
      useBehaviorRunSession(model, null, NO_REQUIREMENTS),
    );

    act(() => result.current.startOrResume());
    expect(result.current.status).toBe("running");
    expect(result.current.active).toBe(true);

    await waitFor(() => expect(result.current.status).toBe("completed"));
    expect(result.current.active).toBe(false);
    expect(result.current.run?.completed).toBe(true);
    expect(result.current.run?.times).toHaveLength(501);
    expect(result.current.run?.times.at(-1)).toBeCloseTo(5, 6);
  });

  it("aborts an in-flight run when the model changes so a stale run cannot attach", () => {
    const first = createBehaviorModel("response");
    const second = createBehaviorModel("response");
    const { result, rerender } = renderHook(
      ({ model }: { model: BehaviorModel }) =>
        useBehaviorRunSession(model, null, NO_REQUIREMENTS),
      { initialProps: { model: first } },
    );

    act(() => result.current.startOrResume());
    expect(result.current.status).toBe("running");

    rerender({ model: second });
    expect(result.current.status).toBe("idle");
    expect(result.current.run).toBeNull();
    expect(result.current.active).toBe(false);
  });

  it("aborts a paused session when the selected scenario changes", () => {
    const model = createBehaviorModel("response");
    const alternate: BehaviorScenario = {
      id: "scenario-alternate",
      name: "Alternate",
      overrides: [],
      assertions: [
        { ...model.scenarios[0].assertions[0], id: "assertion-alternate" },
      ],
    };
    const withTwo: BehaviorModel = {
      ...model,
      scenarios: [model.scenarios[0], alternate],
    };
    const { result, rerender } = renderHook(
      ({ scenarioId }: { scenarioId: string | null }) =>
        useBehaviorRunSession(withTwo, scenarioId, NO_REQUIREMENTS),
      { initialProps: { scenarioId: withTwo.scenarios[0].id } },
    );

    act(() => result.current.stepOnce());
    expect(result.current.status).toBe("paused");

    rerender({ scenarioId: alternate.id });
    expect(result.current.status).toBe("idle");
    expect(result.current.run).toBeNull();
    expect(result.current.active).toBe(false);
  });
  it("retains completed same-model evidence as stale but clears it when its owner changes", async () => {
    const model = createBehaviorModel();
    const { result, rerender } = renderHook(
      ({ model }: { model: BehaviorModel }) =>
        useBehaviorRunSession(model, null, NO_REQUIREMENTS),
      { initialProps: { model } },
    );
    act(() => result.current.startOrResume());
    await waitFor(() => expect(result.current.status).toBe("completed"));
    const tuned = structuredClone(model);
    tuned.blocks.find((block) => block.kind === "firstOrder")!.params.tau = 2;
    rerender({ model: tuned });
    expect(result.current.run?.fingerprint).not.toBe(
      behaviorFingerprint(tuned),
    );
    expect(
      result.current.run?.model.blocks.find(
        (block) => block.kind === "firstOrder",
      )?.params.tau,
    ).toBe(1);
    rerender({ model: createBehaviorModel() });
    expect(result.current.run).toBeNull();
    expect(result.current.status).toBe("idle");
  });
});
