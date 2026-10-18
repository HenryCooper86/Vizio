import { describe, expect, it } from "vitest";
import { createId } from "../model/id";
import {
  behaviorFingerprint,
  createBehaviorSimulation,
  validateBehaviorModel,
} from "./engine";
import { createBehaviorBlock, createBehaviorModel } from "./model";
import type {
  BehaviorBlock,
  BehaviorModel,
  BehaviorRequirement,
  BehaviorRun,
  BehaviorSimulation,
  BehaviorWire,
} from "./types";

const link = (
  source: BehaviorBlock,
  target: BehaviorBlock,
  input = "in",
): BehaviorWire => ({
  id: createId(),
  source: source.id,
  target: target.id,
  input,
});

function makeModel(
  blocks: BehaviorBlock[],
  wires: BehaviorWire[],
  extra: Partial<BehaviorModel> = {},
): BehaviorModel {
  return {
    id: createId(),
    name: "Engine test",
    description: "",
    solver: "rk4",
    stepSize: 0.01,
    stopTime: 5,
    blocks,
    wires,
    scenarios: [],
    ...extra,
  };
}

function runToCompletion(
  simulation: BehaviorSimulation,
  chunk = 100,
): BehaviorRun {
  while (!simulation.completed) {
    const before = simulation.time;
    simulation.step(chunk);
    if (!simulation.completed && simulation.time === before) break; // a numerical failure stops stepping; fail on its result
  }
  return simulation.result();
}

describe("behavior engine", () => {
  it("evaluates decimal-grid Step events consistently with event splitting", () => {
    for (const solver of ["euler", "rk4"] as const) {
      const source = createBehaviorBlock("step");
      source.params.at = 0.9;
      source.watch = true;
      const integral = createBehaviorBlock("integrator");
      const scope = createBehaviorBlock("scope");
      const model = makeModel(
        [source, integral, scope],
        [link(source, integral), link(integral, scope)],
        { solver, stepSize: 0.3, stopTime: 1.2 },
      );
      const session = createBehaviorSimulation(model);
      session.step(10);
      const run = session.result();
      expect(
        run.signals.find((signal) => signal.blockId === source.id)!.values[3],
      ).toBe(1);
      expect(
        run.signals.find((signal) => signal.blockId === scope.id)!.values[3],
      ).toBe(0);
      expect(
        run.signals
          .find((signal) => signal.blockId === scope.id)!
          .values.at(-1),
      ).toBeCloseTo(0.3, 12);
    }
  });
  it("integrates a first-order plant to its closed form under RK4 and within truncation error under Euler", () => {
    const source = createBehaviorBlock("step");
    source.params = { before: 0, after: 2, at: 0 };
    const plant = createBehaviorBlock("firstOrder");
    plant.params = { gain: 2, tau: 0.5, initial: 0 };
    const scope = createBehaviorBlock("scope");
    const model = makeModel(
      [source, plant, scope],
      [link(source, plant), link(plant, scope)],
      { stopTime: 2 },
    );
    const exact = (t: number) => 4 * (1 - Math.exp(-t / 0.5)); // step amplitude 2 × plant gain 2

    const rk4Run = runToCompletion(createBehaviorSimulation(model), 200);
    expect(rk4Run.completed).toBe(true);
    expect(rk4Run.times).toHaveLength(201);
    let worst = 0;
    rk4Run.signals[0].values.forEach((value, i) => {
      worst = Math.max(worst, Math.abs(value - exact(rk4Run.times[i])));
    });
    expect(worst).toBeLessThan(1e-7);

    const eulerRun = runToCompletion(
      createBehaviorSimulation({ ...model, solver: "euler" }),
      200,
    );
    eulerRun.signals[0].values.forEach((value, index) => {
      const discreteExact =
        4 * (1 - (1 - model.stepSize / plant.params.tau) ** index);
      expect(value).toBeCloseTo(discreteExact, 12);
    });
  });

  it("solves the PI feedback loop analytically and removes steady-state error", () => {
    const buildLoop = (kp: number, ki: number) => {
      const source = createBehaviorBlock("step");
      source.params = { before: 0, after: 1, at: 0 };
      const sum = createBehaviorBlock("sum");
      sum.params = { a: 1, b: -1 };
      const pi = createBehaviorBlock("pi");
      pi.params = { kp, ki, initial: 0 };
      pi.watch = true;
      const plant = createBehaviorBlock("firstOrder");
      plant.params = { gain: 1, tau: 1, initial: 0 };
      const scope = createBehaviorBlock("scope");
      return makeModel(
        [source, sum, pi, plant, scope],
        [
          link(source, sum, "a"),
          link(plant, sum, "b"),
          link(sum, pi),
          link(pi, plant),
          link(plant, scope),
        ],
        { stopTime: 10 },
      );
    };

    const trackingRun = runToCompletion(
      createBehaviorSimulation(buildLoop(1, 1)),
      500,
    );
    const plantSignal = trackingRun.signals.find(
      (signal) => signal.name === "Scope",
    )!;
    const controlSignal = trackingRun.signals.find(
      (signal) => signal.name === "PI controller",
    )!;
    let worst = 0;
    plantSignal.values.forEach((value, i) => {
      worst = Math.max(
        worst,
        Math.abs(value - (1 - Math.exp(-trackingRun.times[i]))),
      );
    });
    expect(worst).toBeLessThan(1e-7);
    for (const value of controlSignal.values)
      expect(Math.abs(value - 1)).toBeLessThan(1e-7); // kp·error + integral stays exactly 1 here
    expect(Math.abs(plantSignal.values.at(-1)! - 1)).toBeLessThan(0.02);

    const proportionalRun = runToCompletion(
      createBehaviorSimulation(buildLoop(2, 0)),
      500,
    );
    const proportionalPlant = proportionalRun.signals.find(
      (signal) => signal.name === "Scope",
    )!;
    const proportionalControl = proportionalRun.signals.find(
      (signal) => signal.name === "PI controller",
    )!;
    expect(proportionalPlant.values[0]).toBe(0); // the plant itself starts at its initial state
    expect(proportionalControl.values[0]).toBe(2); // direct feedthrough of kp onto the initial error
    expect(Math.abs(proportionalPlant.values.at(-1)! - 2 / 3)).toBeLessThan(
      1e-5,
    ); // proportional-only steady-state error 1/(1+kp)
  });

  it("accumulates integrator state exactly and holds unit-delay samples for whole steps", () => {
    const ramp = createBehaviorBlock("constant");
    ramp.params = { value: 2 };
    const integrator = createBehaviorBlock("integrator");
    integrator.params = { initial: 1 };
    const rampScope = createBehaviorBlock("scope");
    const held = createBehaviorBlock("constant");
    held.params = { value: 3 };
    const delay = createBehaviorBlock("delay");
    delay.params = { initial: 5 };
    const delayScope = createBehaviorBlock("scope");
    const model = makeModel(
      [ramp, integrator, rampScope, held, delay, delayScope],
      [
        link(ramp, integrator),
        link(integrator, rampScope),
        link(held, delay),
        link(delay, delayScope),
      ],
      { solver: "euler", stepSize: 0.25, stopTime: 1 },
    );

    const eulerRun = runToCompletion(createBehaviorSimulation(model), 4);
    const rk4Run = runToCompletion(
      createBehaviorSimulation({ ...model, solver: "rk4" }),
      4,
    );
    expect(eulerRun.times).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(eulerRun.signals[0].values).toEqual([1, 1.5, 2, 2.5, 3]);
    expect(eulerRun.signals[1].values).toEqual([5, 3, 3, 3, 3]);
    expect(rk4Run.signals[0].values).toEqual(eulerRun.signals[0].values);
    expect(rk4Run.signals[1].values).toEqual(eulerRun.signals[1].values);
  });

  it("promotes unit-delay state only between major samples", () => {
    const source = createBehaviorBlock("constant");
    source.params = { value: 1 };
    const delay = createBehaviorBlock("delay");
    delay.params = { initial: 0 };
    const integrator = createBehaviorBlock("integrator");
    integrator.params = { initial: 0 };
    const scope = createBehaviorBlock("scope");
    const model = makeModel(
      [source, delay, integrator, scope],
      [link(source, delay), link(delay, integrator), link(integrator, scope)],
      { stepSize: 1, stopTime: 2 },
    );
    for (const solver of ["euler", "rk4"] as const) {
      const run = runToCompletion(
        createBehaviorSimulation({ ...model, solver }),
        2,
      );
      expect(run.signals[0].values).toEqual([0, 0, 1]); // all RK4 stages see the delay sample the step started from
    }
  });

  it("holds delayed signals across RK4 minor stages while integrating continuous states", () => {
    const source = createBehaviorBlock("sine");
    const delay = createBehaviorBlock("delay");
    delay.params = { initial: 0 };
    const delayedScope = createBehaviorBlock("scope");
    const integrator = createBehaviorBlock("integrator");
    integrator.params = { initial: 0 };
    const integralScope = createBehaviorBlock("scope");
    const accumulated = createBehaviorBlock("integrator");
    accumulated.params = { initial: 0 };
    const accumulatedScope = createBehaviorBlock("scope");
    const model = makeModel(
      [
        source,
        delay,
        delayedScope,
        integrator,
        integralScope,
        accumulated,
        accumulatedScope,
      ],
      [
        link(source, delay),
        link(delay, delayedScope),
        link(source, integrator),
        link(integrator, integralScope),
        link(delay, accumulated),
        link(accumulated, accumulatedScope),
      ],
      { stopTime: 2 },
    );

    const run = runToCompletion(createBehaviorSimulation(model), 200);
    const times = run.times;
    run.signals[0].values.forEach((value, i) => {
      expect(value).toBeCloseTo(
        i === 0 ? 0 : Math.sin(2 * Math.PI * times[i - 1]),
        12,
      ); // one global tick of delay, held through stages
    });
    run.signals[1].values.forEach((value, i) => {
      expect(
        Math.abs(
          value - (1 - Math.cos(2 * Math.PI * times[i])) / (2 * Math.PI),
        ),
      ).toBeLessThan(1e-5);
    });
    let area = 0;
    run.signals[2].values.forEach((value, i) => {
      expect(value).toBeCloseTo(0.01 * area, 10); // integrates the previously recorded delay sample, held for the whole step
      if (i >= 1) area += Math.sin(2 * Math.PI * times[i - 1]);
    });
  });

  it("feeds back through a unit delay without algebraic-loop diagnostics", () => {
    const source = createBehaviorBlock("constant");
    source.params = { value: 1 };
    const sum = createBehaviorBlock("sum");
    sum.params = { a: 1, b: -1 };
    const delay = createBehaviorBlock("delay");
    delay.params = { initial: 0 };
    const scope = createBehaviorBlock("scope");
    const model = makeModel(
      [source, sum, delay, scope],
      [
        link(source, sum, "a"),
        link(delay, sum, "b"),
        link(sum, delay),
        link(sum, scope),
      ],
      { solver: "euler", stepSize: 0.5, stopTime: 3 },
    );

    expect(validateBehaviorModel(model)).toEqual([]);
    const run = runToCompletion(createBehaviorSimulation(model), 6);
    expect(run.completed).toBe(true);
    expect(run.signals[0].values).toEqual([1, 0, 1, 0, 1, 0, 1]);
  });

  it("splits known step events so integrated area stays honest at, between and near grid points", () => {
    const stepInto = (
      at: number,
      solver: "euler" | "rk4",
      stepSize: number,
      stopTime: number,
    ) => {
      const source = createBehaviorBlock("step");
      source.params = { before: 0, after: 1, at };
      const integrator = createBehaviorBlock("integrator");
      integrator.params = { initial: 0 };
      const integratorScope = createBehaviorBlock("scope");
      const sourceScope = createBehaviorBlock("scope");
      return makeModel(
        [source, integrator, integratorScope, sourceScope],
        [
          link(source, integrator),
          link(integrator, integratorScope),
          link(source, sourceScope),
        ],
        { solver, stepSize, stopTime },
      );
    };

    for (const solver of ["euler", "rk4"] as const) {
      const onGrid = runToCompletion(
        createBehaviorSimulation(stepInto(1, solver, 0.1, 2)),
        20,
      );
      expect(onGrid.signals[0].values[10]).toBe(0); // no artificial h/6 from RK4's right endpoint
      onGrid.signals[0].values.forEach((value, i) =>
        expect(value).toBeCloseTo(Math.max(0, onGrid.times[i] - 1), 12),
      );

      const midInterval = runToCompletion(
        createBehaviorSimulation(stepInto(0.35, solver, 0.1, 2)),
        20,
      );
      expect(midInterval.signals[0].values[4]).toBeCloseTo(0.05, 12); // half a step of post-event area, event not shifted
      midInterval.signals[0].values.forEach((value, i) =>
        expect(value).toBeCloseTo(Math.max(0, midInterval.times[i] - 0.35), 12),
      );

      const sampled = runToCompletion(
        createBehaviorSimulation(stepInto(0.5, solver, 0.1, 2)),
        20,
      );
      expect(sampled.signals[0].values[5]).toBe(0); // the event contributes no area before it happens
      expect(sampled.signals[0].values[6]).toBeCloseTo(0.1, 12);
      expect(sampled.signals[1].values[5]).toBe(1); // the sample at the event still reads the post-event value

      const tiny = runToCompletion(
        createBehaviorSimulation(stepInto(5e-10, solver, 1, 1)),
        1,
      );
      expect(tiny.signals[0].values[1]).toBeCloseTo(0.9999999995, 12); // a real tiny event is split, never dropped
    }
  });

  it("diagnoses direct-feedthrough algebraic loops, including PI, but accepts plant feedback", () => {
    const constant = createBehaviorBlock("constant");
    const gainA = createBehaviorBlock("gain");
    const gainB = createBehaviorBlock("gain");
    const gainLoop = makeModel(
      [constant, gainA, gainB],
      [link(gainB, gainA), link(gainA, gainB)],
    );
    const loopDiagnostics = validateBehaviorModel(gainLoop);
    expect(
      loopDiagnostics.some(
        (diagnostic) =>
          /algebraic loop/i.test(diagnostic.message) &&
          diagnostic.blockId === gainA.id,
      ),
    ).toBe(true);
    expect(() => createBehaviorSimulation(gainLoop)).toThrow(/algebraic loop/i);

    const source = createBehaviorBlock("step");
    const sum = createBehaviorBlock("sum");
    sum.params = { a: 1, b: -1 };
    const pi = createBehaviorBlock("pi");
    const piLoop = makeModel(
      [source, sum, pi],
      [link(source, sum, "a"), link(pi, sum, "b"), link(sum, pi)],
    );
    expect(
      validateBehaviorModel(piLoop).some((diagnostic) =>
        /algebraic loop/i.test(diagnostic.message),
      ),
    ).toBe(true);

    const example = createBehaviorModel("pi");
    expect(validateBehaviorModel(example)).toEqual([]);
    expect(validateBehaviorModel(example, example.scenarios[0].id)).toEqual([]);
  });

  it("requires every declared input and still allows one output to branch", () => {
    const constant = createBehaviorBlock("constant");
    constant.params = { value: 7 };
    const gain = createBehaviorBlock("gain");
    const unconnected = makeModel([constant, gain], []);
    const missing = validateBehaviorModel(unconnected);
    expect(
      missing.some(
        (diagnostic) =>
          /Connect the "in" input of "Gain"/.test(diagnostic.message) &&
          diagnostic.blockId === gain.id,
      ),
    ).toBe(true);
    expect(() => createBehaviorSimulation(unconnected)).toThrow(
      /Connect the "in" input/,
    );

    const scopeA = createBehaviorBlock("scope");
    const scopeB = createBehaviorBlock("scope");
    const branched = makeModel(
      [constant, scopeA, scopeB],
      [link(constant, scopeA), link(constant, scopeB)],
    );
    expect(validateBehaviorModel(branched)).toEqual([]);
    const run = runToCompletion(createBehaviorSimulation(branched), 500);
    expect(run.signals).toHaveLength(2);
    for (const signal of run.signals) {
      expect(signal.values).toHaveLength(501);
      expect(signal.values.every((value) => value === 7)).toBe(true);
    }
  });

  it("validates scenario overrides, applies them per scenario and keeps the authored model nominal", () => {
    const source = createBehaviorBlock("step");
    source.params = { before: 0, after: 2, at: 0 };
    const plant = createBehaviorBlock("firstOrder");
    plant.params = { gain: 2, tau: 0.5, initial: 0 };
    const scope = createBehaviorBlock("scope");
    const model = makeModel(
      [source, plant, scope],
      [link(source, plant), link(plant, scope)],
      { stopTime: 2 },
    );
    model.scenarios = [
      {
        id: createId(),
        name: "Faster plant",
        overrides: [{ blockId: plant.id, param: "tau", value: 0.25 }],
        assertions: [],
      },
      {
        id: createId(),
        name: "Unassigned",
        overrides: [{ param: "tau", value: 1 }],
        assertions: [
          {
            id: createId(),
            name: "Steady value",
            start: 1,
            end: 2,
            min: 3.9,
            max: 4.1,
          },
        ],
      },
      {
        id: createId(),
        name: "Bad parameter",
        overrides: [{ blockId: plant.id, param: "damping", value: 1 }],
        assertions: [],
      },
      {
        id: createId(),
        name: "Out of range",
        overrides: [{ blockId: plant.id, param: "tau", value: 0 }],
        assertions: [],
      },
    ];

    expect(validateBehaviorModel(model)).toEqual([]); // scenario authoring never blocks the baseline run
    const diagnosticsFor = (index: number) =>
      validateBehaviorModel(model, model.scenarios[index].id);
    expect(
      diagnosticsFor(1).some(
        (diagnostic) =>
          /Scenario "Unassigned"/.test(diagnostic.message) &&
          /not assigned to a block/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(
      diagnosticsFor(2).some((diagnostic) =>
        /"damping" is not a parameter/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(
      diagnosticsFor(3).some((diagnostic) =>
        /outside its supported range/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() =>
      createBehaviorSimulation(model, model.scenarios[1].id),
    ).toThrow(/not assigned to a block/);

    const scenarioRun = runToCompletion(
      createBehaviorSimulation(model, model.scenarios[0].id),
      200,
    );
    expect(scenarioRun.scenarioName).toBe("Faster plant");
    expect(
      scenarioRun.model.blocks.find((block) => block.id === plant.id)!.params
        .tau,
    ).toBe(0.5); // nominal value retained
    expect(scenarioRun.model.scenarios[0].overrides[0]).toEqual({
      blockId: plant.id,
      param: "tau",
      value: 0.25,
    });
    let worst = 0;
    scenarioRun.signals[0].values.forEach((value, i) => {
      worst = Math.max(
        worst,
        Math.abs(value - 4 * (1 - Math.exp(-scenarioRun.times[i] / 0.25))),
      );
    });
    expect(worst).toBeLessThan(2e-6);

    const baselineRun = runToCompletion(createBehaviorSimulation(model), 200);
    expect(baselineRun.scenarioName).toBe("Baseline");
    expect(
      baselineRun.model.blocks.find((block) => block.id === plant.id)!.params
        .tau,
    ).toBe(0.5);
    expect(
      Math.abs(
        baselineRun.signals[0].values[100] -
          4 * (1 - Math.exp(-baselineRun.times[100] / 0.5)),
      ),
    ).toBeLessThan(1e-6);
    expect(
      Math.abs(
        scenarioRun.signals[0].values[100] - baselineRun.signals[0].values[100],
      ),
    ).toBeGreaterThan(0.1);
  });

  it("rejects duplicate and cross-field-invalid overrides", () => {
    const source = createBehaviorBlock("constant");
    source.params = { value: 1 };
    const plant = createBehaviorBlock("firstOrder");
    plant.params = { gain: 1, tau: 1, initial: 0 };
    const saturation = createBehaviorBlock("saturation");
    saturation.params = { min: 0, max: 1 };
    const scope = createBehaviorBlock("scope");
    const base = makeModel(
      [source, plant, saturation, scope],
      [link(source, plant), link(plant, saturation), link(saturation, scope)],
      { stopTime: 1 },
    );
    const withScenario = (
      overrides: { blockId?: string; param: string; value: number }[],
    ) => {
      const tuned = structuredClone(base);
      tuned.scenarios = [
        { id: createId(), name: "Tuned", overrides, assertions: [] },
      ];
      return tuned;
    };

    const duplicate = withScenario([
      { blockId: plant.id, param: "tau", value: 0.5 },
      { blockId: plant.id, param: "tau", value: 0.25 },
    ]);
    expect(
      validateBehaviorModel(duplicate, duplicate.scenarios[0].id).some(
        (diagnostic) => /duplicate overrides/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() =>
      createBehaviorSimulation(duplicate, duplicate.scenarios[0].id),
    ).toThrow(/duplicate overrides/);

    const inverted = withScenario([
      { blockId: saturation.id, param: "max", value: -1 },
    ]);
    expect(
      validateBehaviorModel(inverted, inverted.scenarios[0].id).some(
        (diagnostic) => /invert the saturation limits/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() =>
      createBehaviorSimulation(inverted, inverted.scenarios[0].id),
    ).toThrow(/saturation/i);
  });

  it("diagnoses unassigned assertions and the eight-signal logging cap", () => {
    const source = createBehaviorBlock("sine");
    const scopes = Array.from({ length: 9 }, () =>
      createBehaviorBlock("scope"),
    );
    const nine = makeModel(
      [source, ...scopes],
      scopes.map((scope) => link(source, scope)),
    );
    expect(
      validateBehaviorModel(nine).some(
        (diagnostic) =>
          /9 signals/.test(diagnostic.message) &&
          /limit is 8/.test(diagnostic.message),
      ),
    ).toBe(true);

    const eightScopes = scopes.slice(0, 8);
    const capped = makeModel(
      [source, ...eightScopes],
      eightScopes.map((scope) => link(source, scope)),
    );
    expect(validateBehaviorModel(capped)).toEqual([]);

    const watched = createBehaviorBlock("gain");
    const dense = makeModel(
      [source, watched, ...eightScopes],
      [
        link(source, watched),
        ...eightScopes.map((scope) => link(source, scope)),
      ],
    );
    watched.watch = true;
    expect(
      validateBehaviorModel(dense).some((diagnostic) =>
        /limit is 8/.test(diagnostic.message),
      ),
    ).toBe(true);

    const checked: BehaviorModel = {
      ...capped,
      scenarios: [
        {
          id: createId(),
          name: "Checks",
          overrides: [],
          assertions: [
            { id: createId(), name: "Peak", start: 0, end: 1, min: 0, max: 1 },
          ],
        },
      ],
    };
    const diagnostics = validateBehaviorModel(checked, checked.scenarios[0].id);
    expect(
      diagnostics.some(
        (diagnostic) =>
          /Assertion "Peak"/.test(diagnostic.message) &&
          /not assigned to a block/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() =>
      createBehaviorSimulation(checked, checked.scenarios[0].id),
    ).toThrow(/not assigned to a block/);
    expect(validateBehaviorModel(checked)).toEqual([]); // an unselected scenario's authoring cannot block the baseline
    const baselineRun = runToCompletion(createBehaviorSimulation(checked), 100);
    expect(baselineRun.signals).toHaveLength(8);
    expect(baselineRun.assertions).toEqual([]);
  });

  it("requires runnable output: models without blocks or recorded signals are rejected", () => {
    const empty = createBehaviorModel("empty");
    expect(
      validateBehaviorModel(empty).some((diagnostic) =>
        /no blocks/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() => createBehaviorSimulation(empty)).toThrow(/no blocks/);

    const source = createBehaviorBlock("constant");
    source.params = { value: 1 };
    const gain = createBehaviorBlock("gain");
    const unrecorded = makeModel([source, gain], [link(source, gain)]);
    expect(
      validateBehaviorModel(unrecorded).some((diagnostic) =>
        /Nothing is recorded/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() => createBehaviorSimulation(unrecorded)).toThrow(
      /Nothing is recorded/,
    );

    const targeted = structuredClone(unrecorded);
    targeted.scenarios = [
      {
        id: createId(),
        name: "Watch gain",
        overrides: [],
        assertions: [
          {
            id: createId(),
            name: "Output reaches 1",
            blockId: gain.id,
            start: 0,
            end: 5,
            min: 0.9,
            max: 1.1,
          },
        ],
      },
    ];
    expect(validateBehaviorModel(targeted, targeted.scenarios[0].id)).toEqual(
      [],
    ); // the assertion target is recorded for that run
    expect(
      validateBehaviorModel(targeted).some((diagnostic) =>
        /Nothing is recorded/.test(diagnostic.message),
      ),
    ).toBe(true);
    const run = runToCompletion(
      createBehaviorSimulation(targeted, targeted.scenarios[0].id),
      100,
    );
    expect(run.signals).toHaveLength(1);
    expect(run.signals[0].values.every((value) => value === 1)).toBe(true);
    expect(run.assertions[0].status).toBe("passed");
  });

  it("evaluates assertion windows inclusively and never passes empty or uncovered windows", () => {
    const source = createBehaviorBlock("step");
    source.params = { before: 0, after: 1, at: 1 };
    const scope = createBehaviorBlock("scope");
    const runnable = makeModel([source, scope], [link(source, scope)], {
      stepSize: 0.5,
      stopTime: 2,
      scenarios: [
        {
          id: createId(),
          name: "Windows",
          overrides: [],
          assertions: [
            {
              id: createId(),
              name: "End inclusive fails",
              blockId: scope.id,
              start: 0,
              end: 1,
              min: 0,
              max: 0,
            },
            {
              id: createId(),
              name: "Beyond end excluded",
              blockId: scope.id,
              start: 0,
              end: 0.99,
              min: 0,
              max: 0,
            },
            {
              id: createId(),
              name: "Start inclusive fails",
              blockId: scope.id,
              start: 0.5,
              end: 1.5,
              min: 1,
              max: 1,
            },
            {
              id: createId(),
              name: "Observed range",
              blockId: scope.id,
              start: 0.5,
              end: 2,
              min: 0,
              max: 1,
            },
            {
              id: createId(),
              name: "Partial failure",
              blockId: scope.id,
              start: 0,
              end: 2,
              min: -1,
              max: 0.5,
            },
            {
              id: createId(),
              name: "Coverage",
              blockId: scope.id,
              start: 0,
              end: 2,
              min: 0,
              max: 1,
            },
          ],
        },
      ],
    });

    expect(validateBehaviorModel(runnable, runnable.scenarios[0].id)).toEqual(
      [],
    );
    const statusOf = (run: BehaviorRun, name: string) =>
      run.assertions.find((assertion) => assertion.name === name)!.status;
    const partial = createBehaviorSimulation(
      runnable,
      runnable.scenarios[0].id,
    );
    partial.step(2);
    const partialRun = partial.result();
    expect(partialRun.completed).toBe(false);
    expect(statusOf(partialRun, "Partial failure")).toBe("failed"); // known failing samples fail a partial run
    expect(statusOf(partialRun, "Coverage")).toBe("incomplete");
    expect(
      partialRun.assertions.find((assertion) => assertion.name === "Coverage")!
        .message,
    ).toMatch(/reached t = 1/);

    partial.step(2);
    const run = partial.result();
    expect(run.completed).toBe(true);
    expect(run.times).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(run.signals[0].values).toEqual([0, 0, 1, 1, 1]);
    expect(statusOf(run, "End inclusive fails")).toBe("failed");
    expect(
      run.assertions.find(
        (assertion) => assertion.name === "End inclusive fails",
      )!.firstFailureTime,
    ).toBe(1);
    expect(statusOf(run, "Beyond end excluded")).toBe("passed");
    expect(statusOf(run, "Start inclusive fails")).toBe("failed");
    expect(
      run.assertions.find(
        (assertion) => assertion.name === "Start inclusive fails",
      )!.firstFailureTime,
    ).toBe(0.5);
    expect(statusOf(run, "Observed range")).toBe("passed");
    const observed = run.assertions.find(
      (assertion) => assertion.name === "Observed range",
    )!;
    expect(observed.observedMin).toBe(0);
    expect(observed.observedMax).toBe(1);
    expect(statusOf(run, "Partial failure")).toBe("failed");
    expect(statusOf(run, "Coverage")).toBe("passed");

    const blocked = makeModel([source, scope], [link(source, scope)], {
      stepSize: 0.5,
      stopTime: 2,
      scenarios: [
        {
          id: createId(),
          name: "Broken",
          overrides: [],
          assertions: [
            {
              id: createId(),
              name: "Empty window",
              blockId: scope.id,
              start: 0.75,
              end: 0.75,
              min: 0,
              max: 1,
            },
            {
              id: createId(),
              name: "Unassigned check",
              start: 0,
              end: 1,
              min: 0,
              max: 1,
            },
            {
              id: createId(),
              name: "Tiny window",
              blockId: scope.id,
              start: 1e-10,
              end: 2e-10,
              min: 1,
              max: 1,
            },
          ],
        },
      ],
    });
    const diagnostics = validateBehaviorModel(blocked, blocked.scenarios[0].id);
    expect(
      diagnostics.some(
        (diagnostic) =>
          /Assertion "Empty window"/.test(diagnostic.message) &&
          /no sample times/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (diagnostic) =>
          /Assertion "Unassigned check"/.test(diagnostic.message) &&
          /not assigned to a block/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (diagnostic) =>
          /Assertion "Tiny window"/.test(diagnostic.message) &&
          /no sample times/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() =>
      createBehaviorSimulation(blocked, blocked.scenarios[0].id),
    ).toThrow(/no sample times|not assigned/);

    const singlePoint = makeModel([source, scope], [link(source, scope)], {
      stepSize: 0.1,
      stopTime: 1,
      scenarios: [
        {
          id: createId(),
          name: "Grid tolerant",
          overrides: [],
          assertions: [
            {
              id: createId(),
              name: "Binary .3 sample",
              blockId: scope.id,
              start: 0.3,
              end: 0.3,
              min: 0,
              max: 0,
            },
          ],
        },
      ],
    });
    expect(
      validateBehaviorModel(singlePoint, singlePoint.scenarios[0].id),
    ).toEqual([]);
    const singleRun = runToCompletion(
      createBehaviorSimulation(singlePoint, singlePoint.scenarios[0].id),
      10,
    );
    expect(singleRun.assertions[0].status).toBe("passed"); // 3 × 0.1 is the sample at binary 0.30000000000000004
  });

  it("stops fail-closed on non-finite values instead of clamping or passing", () => {
    const source = createBehaviorBlock("constant");
    source.params = { value: 1 };
    const plant = createBehaviorBlock("firstOrder");
    plant.params = { gain: 1, tau: 0.000001, initial: 0 };
    const scope = createBehaviorBlock("scope");
    const unstable = makeModel(
      [source, plant, scope],
      [link(source, plant), link(plant, scope)],
      { solver: "euler", stepSize: 0.001, stopTime: 0.2 },
    );
    const diverging = createBehaviorSimulation(unstable);
    diverging.step(200);
    const divergingRun = diverging.result();
    expect(divergingRun.completed).toBe(false);
    expect(divergingRun.error).toMatch(/First-order plant/);
    expect(divergingRun.error).toMatch(/t = 0\.10/);
    expect(divergingRun.times.length).toBeGreaterThan(10);
    expect(divergingRun.times.length).toBeLessThan(201);
    for (const signal of divergingRun.signals)
      for (const value of signal.values)
        expect(Number.isFinite(value)).toBe(true);

    const head = createBehaviorBlock("constant");
    head.params = { value: 1e12 };
    head.watch = true;
    const blocks: BehaviorBlock[] = [head];
    const wires: BehaviorWire[] = [];
    let previous = head;
    for (let stage = 0; stage < 13; stage++) {
      const product = createBehaviorBlock("product");
      const gain = createBehaviorBlock("gain");
      gain.params = { gain: 1e12 };
      blocks.push(product, gain);
      wires.push(
        link(head, product, "a"),
        link(previous, product, "b"),
        link(product, gain),
      );
      previous = gain;
    }
    const immediateRun = createBehaviorSimulation(
      makeModel(blocks, wires),
    ).result();
    expect(immediateRun.completed).toBe(false);
    expect(immediateRun.times).toEqual([]);
  });

  it("fingerprints semantics only: layout moves stay fresh while requirements and parameters stale", () => {
    const model = createBehaviorModel("response");
    const requirementA: BehaviorRequirement = {
      id: "req-a",
      text: "Settles",
      verification: "Analysis",
    };
    const requirementB: BehaviorRequirement = {
      id: "req-b",
      text: "Unrelated",
      verification: "Test",
    };
    model.scenarios[0].assertions[0].requirementId = "req-a";

    const base = behaviorFingerprint(model, [requirementA, requirementB]);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(behaviorFingerprint(model)).not.toBe(base);
    expect(behaviorFingerprint(model, [requirementA])).toBe(base); // dropping an unreferenced requirement changes nothing
    expect(behaviorFingerprint(model, [requirementB])).not.toBe(base); // losing a linked requirement snapshot must stale the run

    const moved = {
      ...model,
      blocks: model.blocks.map((block) => ({
        ...block,
        x: block.x + 250,
        y: block.y + 130,
      })),
    };
    expect(behaviorFingerprint(moved, [requirementA, requirementB])).toBe(base);
    const reordered = structuredClone(model);
    reordered.blocks = [...reordered.blocks].reverse();
    expect(behaviorFingerprint(reordered, [requirementA, requirementB])).toBe(
      base,
    ); // array order is not semantics

    const retitledRequirement = {
      ...requirementA,
      text: "Settles within two percent",
    };
    expect(
      behaviorFingerprint(model, [retitledRequirement, requirementB]),
    ).not.toBe(base);
    const relinked = structuredClone(model);
    relinked.scenarios[0].assertions[0].requirementId = "req-b";
    expect(
      behaviorFingerprint(relinked, [requirementA, requirementB]),
    ).not.toBe(base);
    const reparameterized = structuredClone(model);
    reparameterized.blocks[0].params.after = 2;
    expect(
      behaviorFingerprint(reparameterized, [requirementA, requirementB]),
    ).not.toBe(base);
    const resampled = structuredClone(model);
    resampled.solver = "euler";
    expect(
      behaviorFingerprint(resampled, [requirementA, requirementB]),
    ).not.toBe(base);
    const renamedScenario = structuredClone(model);
    renamedScenario.scenarios[0].name = "Tighter";
    expect(
      behaviorFingerprint(renamedScenario, [requirementA, requirementB]),
    ).not.toBe(base);
    const retuned = structuredClone(model);
    retuned.scenarios[0].assertions[0].min = 0.99;
    expect(behaviorFingerprint(retuned, [requirementA, requirementB])).not.toBe(
      base,
    );
    const retitled = structuredClone(model);
    retitled.name = "Renamed";
    expect(
      behaviorFingerprint(retitled, [requirementA, requirementB]),
    ).not.toBe(base);
  });

  it("resets deterministically, replays its own snapshot and never mutates the source model", () => {
    const model = createBehaviorModel("pi");
    const before = structuredClone(model);
    const scenarioId = model.scenarios[0].id;

    const first = createBehaviorSimulation(model, scenarioId);
    const run = runToCompletion(first, 50);
    expect(run.assertions).toHaveLength(1);
    expect(run.assertions[0].status).toBe("passed");
    expect(run.fingerprint).toBe(behaviorFingerprint(model));
    expect(behaviorFingerprint(run.model)).toBe(run.fingerprint); // the snapshot keeps the authored semantics
    expect(first.result()).toEqual(run);
    expect(Object.isFrozen(run)).toBe(true);
    expect(Object.isFrozen(run.times)).toBe(true);
    expect(Object.isFrozen(run.signals[0].values)).toBe(true);
    expect(Object.isFrozen(run.model)).toBe(true);
    first.step(10);
    expect(first.time).toBe(5);
    expect(first.completed).toBe(true);
    expect(first.result()).toEqual(run);

    const replay = createBehaviorSimulation(
      run.model,
      run.scenarioId,
      run.requirements,
    );
    const replayRun = runToCompletion(replay, 250);
    expect(replayRun.fingerprint).toBe(run.fingerprint);
    expect(replayRun.signals).toEqual(run.signals);
    expect(replayRun.assertions).toEqual(run.assertions);

    const second = createBehaviorSimulation(model, scenarioId);
    const rerun = runToCompletion(second, 1);
    expect({ ...rerun, id: run.id, createdAt: run.createdAt }).toEqual(run);
    expect(model).toEqual(before);

    const mid = createBehaviorSimulation(model);
    mid.step(10);
    expect(mid.result().times).toHaveLength(11);
    mid.step(10);
    expect(mid.result().times).toHaveLength(21);
  });

  it("records t=0 in the constructor and samples through stopTime inclusively", () => {
    const simulation = createBehaviorSimulation(
      createBehaviorModel("response"),
    );
    expect(simulation.time).toBe(0);
    expect(simulation.completed).toBe(false);
    const initial = simulation.result();
    expect(initial.times).toEqual([0]);
    expect(initial.signals[0].values).toEqual([0]); // the first-order plant starts at its initial state

    simulation.step(499);
    expect(simulation.time).toBeCloseTo(4.99, 10);
    expect(simulation.completed).toBe(false);
    simulation.step(1);
    expect(simulation.completed).toBe(true);
    const run = simulation.result();
    expect(run.times).toHaveLength(501);
    expect(run.times[500]).toBeCloseTo(5, 10);
    expect(run.signals[0].values).toHaveLength(501);
    simulation.step(3);
    expect(simulation.time).toBe(5);
    expect(simulation.result()).toEqual(run);
  });

  it("keeps stop time on the sample grid, representation-aware in both directions", () => {
    const source = createBehaviorBlock("constant");
    source.params = { value: 1 };
    source.watch = true;

    const offGrid = makeModel([source], [], {
      stepSize: 1,
      stopTime: 1.00000005,
    });
    const offGridDiagnostics = validateBehaviorModel(offGrid);
    expect(
      offGridDiagnostics.some((diagnostic) =>
        /whole number of steps/.test(diagnostic.message),
      ),
    ).toBe(true);
    expect(() => createBehaviorSimulation(offGrid)).toThrow(
      /whole number of steps/,
    );

    const onGrid = makeModel([source], [], {
      stepSize: 0.1,
      stopTime: 0.30000000000000004,
    }); // 3 × 0.1 in binary
    expect(validateBehaviorModel(onGrid)).toEqual([]);
    const onGridRun = runToCompletion(createBehaviorSimulation(onGrid), 10);
    expect(onGridRun.completed).toBe(true);
    expect(onGridRun.times).toHaveLength(4);
    expect(onGridRun.signals[0].values.every((value) => value === 1)).toBe(
      true,
    );
  });
});
