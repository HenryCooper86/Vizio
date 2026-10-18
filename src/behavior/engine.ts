import { assessBehaviorAssertion } from "./assertions";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { createId } from "../model/id";
import {
  BEHAVIOR_LIMITS,
  BLOCK_SPECS,
  behaviorModelSchema,
  behaviorSemanticModel,
} from "./model";
import { firstSampleAtOrAfter, sameSimulationTime } from "./time";
import type {
  AssertionResult,
  BehaviorAssertion,
  BehaviorBlock,
  BehaviorDiagnostic,
  BehaviorModel,
  BehaviorRequirement,
  BehaviorRun,
  BehaviorScenario,
  BehaviorSimulation,
  BlockKind,
} from "./types";

const TWO_PI = Math.PI * 2;
/** Blocks whose output at time t depends on their input at the same time t. */
const DIRECT_FEEDTHROUGH: Record<BlockKind, boolean> = {
  constant: false,
  step: false,
  sine: false,
  gain: true,
  sum: true,
  product: true,
  saturation: true,
  compare: true,
  switch: true,
  integrator: false,
  delay: false,
  pi: true,
  firstOrder: false,
  scope: false,
};

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, canonical(item)]),
    );
  return value;
}

function formatTime(time: number): string {
  return String(Number(time.toPrecision(6)));
}

class SimulationFailure extends Error {
  constructor(blockName: string, time: number) {
    super(
      `Simulation stopped: "${blockName}" produced a non-finite value at t = ${formatTime(time)}`,
    );
  }
}

function deepFreeze(value: unknown): void {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (const item of value) deepFreeze(item);
    return;
  }
  for (const key of Object.keys(value))
    deepFreeze((value as Record<string, unknown>)[key]);
}

type InputMap = Map<string, Map<string, string>>;

function connectedInputs(model: BehaviorModel): InputMap {
  const blocks = new Map(model.blocks.map((block) => [block.id, block]));
  const inputs: InputMap = new Map(
    model.blocks.map((block) => [block.id, new Map<string, string>()]),
  );
  for (const wire of model.wires) {
    const source = blocks.get(wire.source),
      target = blocks.get(wire.target);
    if (
      !source ||
      !target ||
      !BLOCK_SPECS[source.kind].output ||
      !BLOCK_SPECS[target.kind].inputs.includes(wire.input)
    )
      continue;
    inputs.get(wire.target)!.set(wire.input, wire.source);
  }
  return inputs;
}

/** Topological order over direct-feedthrough dependencies; unpeelable blocks form algebraic loops. */
function feedthroughScheduling(
  blocks: BehaviorBlock[],
  inputs: InputMap,
): { order: number[]; looped: number[] } {
  const index = new Map(blocks.map((block, i) => [block.id, i]));
  const isFeedthrough = (i: number) => DIRECT_FEEDTHROUGH[blocks[i].kind];
  const dependents: number[][] = blocks.map(() => []);
  const indegree = new Int32Array(blocks.length);
  blocks.forEach((block, i) => {
    if (!isFeedthrough(i)) return;
    const seen = new Set<number>();
    for (const sourceId of inputs.get(block.id)?.values() ?? []) {
      const source = index.get(sourceId);
      if (source === undefined || !isFeedthrough(source) || seen.has(source))
        continue;
      seen.add(source);
      dependents[source].push(i);
      indegree[i]++;
    }
  });
  const order: number[] = [];
  const ready: number[] = [];
  blocks.forEach((_, i) => {
    if (isFeedthrough(i) && indegree[i] === 0) ready.push(i);
  });
  for (let cursor = 0; cursor < ready.length; cursor++) {
    const current = ready[cursor];
    order.push(current);
    for (const dependent of dependents[current])
      if (--indegree[dependent] === 0) ready.push(dependent);
  }
  const looped: number[] = [];
  blocks.forEach((_, i) => {
    if (isFeedthrough(i) && indegree[i] > 0) looped.push(i);
  });
  return { order, looped };
}

/** Diagnostics that make the model unrunnable as-is, for the run context (selected scenario or baseline). */
function executableDiagnostics(
  model: BehaviorModel,
  scenario: BehaviorScenario | undefined,
): BehaviorDiagnostic[] {
  const diagnostics: BehaviorDiagnostic[] = [];
  const inputs = connectedInputs(model);
  for (const block of model.blocks)
    for (const input of BLOCK_SPECS[block.kind].inputs)
      if (!inputs.get(block.id)!.has(input))
        diagnostics.push({
          message: `Connect the "${input}" input of "${block.name}" before running`,
          blockId: block.id,
        });
  for (const index of feedthroughScheduling(model.blocks, inputs).looped)
    diagnostics.push({
      message: `Algebraic loop: "${model.blocks[index].name}" depends on its own inputs at the same step; break the loop with Integrator, Unit delay or First-order plant`,
      blockId: model.blocks[index].id,
    });
  const logged = new Set(
    model.blocks
      .filter((block) => block.kind === "scope" || block.watch)
      .map((block) => block.id),
  );
  if (scenario)
    for (const assertion of scenario.assertions)
      if (assertion.blockId) logged.add(assertion.blockId);
  if (model.blocks.length === 0)
    diagnostics.push({
      message:
        "This model has no blocks; add blocks and record a signal before running",
    });
  else if (logged.size === 0)
    diagnostics.push({
      message:
        "Nothing is recorded for this run; connect a Scope, watch a block or assign an assertion target",
    });
  if (logged.size > BEHAVIOR_LIMITS.signals)
    diagnostics.push({
      message: `This run would record ${logged.size} signals (scopes, watched blocks and assertion targets); the limit is ${BEHAVIOR_LIMITS.signals}`,
    });
  if (scenario)
    for (const assertion of scenario.assertions) {
      if (!assertion.blockId) {
        diagnostics.push({
          message: `Assertion "${assertion.name}" in scenario "${scenario.name}" is not assigned to a block`,
        });
        continue;
      }
      if (assertion.start > assertion.end || assertion.end > model.stopTime)
        continue; // already schema diagnostics
      const sample =
        firstSampleAtOrAfter(assertion.start, model.stepSize) * model.stepSize;
      if (
        (sample > assertion.end || sample > model.stopTime) &&
        !sameSimulationTime(sample, assertion.end)
      )
        diagnostics.push({
          message: `Assertion "${assertion.name}" covers t = ${formatTime(assertion.start)} to t = ${formatTime(assertion.end)}, which contains no sample times at step ${model.stepSize}`,
          blockId: assertion.blockId,
        });
    }
  return diagnostics;
}

/** Schema-invalid input can still reach validation; deeper lookups need a well-formed shape. */
function malformedShape(model: BehaviorModel): boolean {
  const objects = (value: unknown) =>
    Array.isArray(value) &&
    value.every((item) => item !== null && typeof item === "object");
  if (
    !objects(model.blocks) ||
    !objects(model.wires) ||
    !objects(model.scenarios)
  )
    return true;
  if (model.blocks.some((block) => !BLOCK_SPECS[block.kind as BlockKind]))
    return true;
  return model.scenarios.some(
    (scenario) =>
      !Array.isArray(scenario.overrides) || !Array.isArray(scenario.assertions),
  );
}

export function validateBehaviorModel(
  model: BehaviorModel,
  scenarioId?: string,
): BehaviorDiagnostic[] {
  const diagnostics: BehaviorDiagnostic[] = [];
  const parsed = behaviorModelSchema.safeParse(model);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const blockId =
        issue.path[0] === "blocks" && typeof issue.path[1] === "number"
          ? model.blocks[issue.path[1] as number]?.id
          : undefined;
      diagnostics.push(
        blockId !== undefined
          ? { message: issue.message, blockId }
          : { message: issue.message },
      );
    }
    if (malformedShape(model)) return diagnostics;
  }
  const scenario =
    scenarioId === undefined
      ? undefined
      : model.scenarios.find((item) => item.id === scenarioId);
  if (scenarioId !== undefined && scenario === undefined)
    diagnostics.push({
      message: `Scenario "${scenarioId}" does not exist in this model`,
    });
  if (scenario) {
    const blocks = new Map(model.blocks.map((block) => [block.id, block]));
    const seen = new Set<string>();
    const effective = new Map<string, Record<string, number>>();
    for (const override of scenario.overrides) {
      if (!override.blockId) {
        diagnostics.push({
          message: `Scenario "${scenario.name}" has an override for "${override.param}" that is not assigned to a block`,
        });
        continue;
      }
      const key = `${override.blockId}\u0000${override.param}`;
      if (seen.has(key)) {
        diagnostics.push({
          message: `Scenario "${scenario.name}" has duplicate overrides for "${override.param}" of one block; declare a single value per parameter`,
        });
        continue;
      }
      seen.add(key);
      const block = blocks.get(override.blockId);
      if (!block) continue; // unknown block is already a schema diagnostic
      const spec = BLOCK_SPECS[block.kind].parameters.find(
        (parameter) => parameter.key === override.param,
      );
      if (!spec) {
        diagnostics.push({
          message: `"${override.param}" is not a parameter of "${block.name}"`,
          blockId: block.id,
        });
        continue;
      }
      if (
        (spec.min !== undefined && override.value < spec.min) ||
        (spec.max !== undefined && override.value > spec.max) ||
        (spec.choices !== undefined && !spec.choices.includes(override.value))
      )
        diagnostics.push({
          message: `Override value ${override.value} for "${spec.label}" of "${block.name}" is outside its supported range`,
          blockId: block.id,
        });
      const params = effective.get(block.id) ?? { ...block.params };
      params[override.param] = override.value;
      effective.set(block.id, params);
    }
    for (const [blockId, params] of effective) {
      const block = blocks.get(blockId)!;
      if (block.kind === "saturation" && params.min > params.max)
        diagnostics.push({
          message: `Overrides invert the saturation limits of "${block.name}"; the lower limit must not exceed the upper`,
          blockId,
        });
    }
  }
  return [...diagnostics, ...executableDiagnostics(model, scenario)];
}

function captureRequirements(
  model: BehaviorModel,
  requirements: BehaviorRequirement[],
): BehaviorRequirement[] {
  const linked = new Set(
    model.scenarios.flatMap((scenario) =>
      scenario.assertions.flatMap((assertion) =>
        assertion.requirementId ? [assertion.requirementId] : [],
      ),
    ),
  );
  return requirements
    .filter((requirement) => linked.has(requirement.id))
    .map(({ id, text, verification }) => ({ id, text, verification }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function fingerprintSnapshot(
  model: BehaviorModel,
  requirements: BehaviorRequirement[],
): string {
  const byId = (a: { id: string }, b: { id: string }) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const semantic = behaviorSemanticModel(model);
  const payload = {
    version: 1,
    model: {
      ...semantic,
      blocks: [...semantic.blocks].sort(byId),
      wires: [...semantic.wires].sort(byId),
      scenarios: [...semantic.scenarios].sort(byId).map((scenario) => ({
        ...scenario,
        overrides: [...scenario.overrides].sort((a, b) => {
          const left = `${a.blockId ?? ""}\u0000${a.param}`;
          const right = `${b.blockId ?? ""}\u0000${b.param}`;
          return left < right ? -1 : left > right ? 1 : 0;
        }),
        assertions: [...scenario.assertions].sort(byId),
      })),
    },
    requirements,
  };
  return bytesToHex(
    sha256(new TextEncoder().encode(JSON.stringify(canonical(payload)))),
  );
}

export function behaviorFingerprint(
  model: BehaviorModel,
  requirements: BehaviorRequirement[] = [],
): string {
  return fingerprintSnapshot(model, captureRequirements(model, requirements));
}

type LoggedSignal = {
  block: BehaviorBlock;
  valueIndex: number;
  values: number[];
};

class BehaviorRuntime implements BehaviorSimulation {
  readonly solver: "euler" | "rk4";
  readonly stepSize: number;
  readonly stopTime: number;
  private readonly blocks: BehaviorBlock[];
  private readonly inputsOf: Int32Array[];
  private readonly evalOrder: Int32Array;
  private readonly stateSlot: Int32Array;
  private readonly stateBlocks: Int32Array;
  private readonly delayBlocks: Int32Array;
  private readonly delayPrev: Float64Array;
  private readonly delayNext: Float64Array;
  private readonly out: Float64Array;
  private readonly x: Float64Array;
  private readonly k1: Float64Array;
  private readonly k2: Float64Array;
  private readonly k3: Float64Array;
  private readonly k4: Float64Array;
  private readonly stage: Float64Array;
  private readonly times: number[];
  private readonly logged: LoggedSignal[];
  private readonly totalSteps: number;
  private readonly assertions: BehaviorAssertion[];
  private readonly fingerprint: string;
  private readonly runId: string;
  private readonly createdAt: string;
  private readonly snapshot: BehaviorModel;
  private readonly requirementSnapshot: BehaviorRequirement[];
  private readonly scenario?: BehaviorScenario;
  private readonly events: number[];
  private stepIndex = 0;
  private sampleCount = 0;
  private failure?: string;
  private cachedRun?: BehaviorRun;
  private cacheKey = "";

  constructor(
    model: BehaviorModel,
    scenarioId?: string,
    requirements: BehaviorRequirement[] = [],
  ) {
    // run.model keeps the nominal authored model; overrides live only in the execution copy so replay re-applies them unambiguously.
    const authored = structuredClone(model);
    const effective = structuredClone(authored);
    const scenario =
      scenarioId === undefined
        ? undefined
        : authored.scenarios.find((item) => item.id === scenarioId);
    if (scenarioId !== undefined && scenario === undefined)
      throw new Error(`Scenario "${scenarioId}" does not exist in this model`);
    if (scenario) BehaviorRuntime.applyOverrides(effective, scenario);
    const schema = behaviorModelSchema.safeParse(effective);
    if (!schema.success)
      throw new Error(
        `Cannot simulate this model: ${schema.error.issues.map((issue) => issue.message).join("; ")}`,
      );
    const blockers = executableDiagnostics(effective, scenario);
    if (blockers.length > 0)
      throw new Error(
        `Cannot simulate this model: ${blockers.map((diagnostic) => diagnostic.message).join("; ")}`,
      );

    const inputs = connectedInputs(effective);
    const index = new Map(effective.blocks.map((block, i) => [block.id, i]));
    this.inputsOf = effective.blocks.map((block) => {
      const sources = inputs.get(block.id)!;
      return Int32Array.from(
        BLOCK_SPECS[block.kind].inputs,
        (input) => index.get(sources.get(input) ?? "") ?? -1,
      );
    });
    this.stateSlot = new Int32Array(effective.blocks.length).fill(-1);
    const stateBlockList: number[] = [];
    effective.blocks.forEach((block, i) => {
      if (
        block.kind === "integrator" ||
        block.kind === "firstOrder" ||
        block.kind === "pi"
      ) {
        this.stateSlot[i] = stateBlockList.length;
        stateBlockList.push(i);
      }
    });
    this.stateBlocks = Int32Array.from(stateBlockList);
    this.delayBlocks = Int32Array.from(
      effective.blocks.flatMap((block, i) =>
        block.kind === "delay" ? [i] : [],
      ),
    );
    this.delayPrev = new Float64Array(effective.blocks.length);
    this.delayNext = new Float64Array(effective.blocks.length);
    for (const i of this.delayBlocks)
      this.delayPrev[i] = this.delayNext[i] =
        effective.blocks[i].params.initial;
    const scheduling = feedthroughScheduling(effective.blocks, inputs);
    const scheduled = new Set(scheduling.order);
    const evaluation: number[] = [];
    effective.blocks.forEach((block, i) => {
      if (!scheduled.has(i) && block.kind !== "scope") evaluation.push(i);
    });
    evaluation.push(...scheduling.order);
    this.evalOrder = Int32Array.from(evaluation);
    this.blocks = effective.blocks;
    this.out = new Float64Array(effective.blocks.length);
    this.x = new Float64Array(stateBlockList.length);
    effective.blocks.forEach((block, i) => {
      const slot = this.stateSlot[i];
      if (slot >= 0) this.x[slot] = block.params.initial;
    });
    this.k1 = new Float64Array(stateBlockList.length);
    this.k2 = new Float64Array(stateBlockList.length);
    this.k3 = new Float64Array(stateBlockList.length);
    this.k4 = new Float64Array(stateBlockList.length);
    this.stage = new Float64Array(stateBlockList.length);
    this.solver = effective.solver;
    this.stepSize = effective.stepSize;
    this.stopTime = effective.stopTime;
    this.totalSteps = Math.round(effective.stopTime / effective.stepSize);
    this.times = Array.from(
      { length: this.totalSteps + 1 },
      (_, n) => n * this.stepSize,
    );
    this.events = [
      ...new Set(
        effective.blocks
          .filter((block) => block.kind === "step")
          .map((block) => block.params.at),
      ),
    ].sort((a, b) => a - b);

    const loggedIds = new Set(
      effective.blocks
        .filter((block) => block.kind === "scope" || block.watch)
        .map((block) => block.id),
    );
    if (scenario)
      for (const assertion of scenario.assertions)
        if (assertion.blockId) loggedIds.add(assertion.blockId);
    this.logged = effective.blocks
      .map((block, i) =>
        loggedIds.has(block.id)
          ? {
              block,
              valueIndex: block.kind === "scope" ? this.inputsOf[i][0] : i,
              values: new Array<number>(this.totalSteps + 1).fill(0),
            }
          : undefined,
      )
      .filter((signal): signal is LoggedSignal => signal !== undefined);

    this.assertions = scenario ? scenario.assertions : [];
    this.scenario = scenario;
    this.snapshot = authored;
    this.requirementSnapshot = captureRequirements(authored, requirements);
    this.fingerprint = fingerprintSnapshot(authored, this.requirementSnapshot);
    this.runId = createId();
    this.createdAt = new Date().toISOString();
    try {
      this.recordSample(0);
    } catch (error) {
      if (!(error instanceof SimulationFailure)) throw error;
      this.failure = error.message;
    }
  }

  private static applyOverrides(
    model: BehaviorModel,
    scenario: BehaviorScenario,
  ): void {
    const blocks = new Map(model.blocks.map((block) => [block.id, block]));
    const seen = new Set<string>();
    for (const override of scenario.overrides) {
      if (!override.blockId)
        throw new Error(
          `Scenario "${scenario.name}" has an override for "${override.param}" that is not assigned to a block`,
        );
      const key = `${override.blockId}\u0000${override.param}`;
      if (seen.has(key))
        throw new Error(
          `Scenario "${scenario.name}" has duplicate overrides for "${override.param}" of one block; declare a single value per parameter`,
        );
      seen.add(key);
      const block = blocks.get(override.blockId);
      if (!block)
        throw new Error(
          `Scenario "${scenario.name}" overrides "${override.param}" on a block that no longer exists`,
        );
      const spec = BLOCK_SPECS[block.kind].parameters.find(
        (parameter) => parameter.key === override.param,
      );
      if (!spec)
        throw new Error(
          `"${override.param}" is not a parameter of "${block.name}"`,
        );
      block.params[override.param] = override.value;
    }
  }

  get time(): number {
    return this.times[this.stepIndex];
  }

  get completed(): boolean {
    return this.failure === undefined && this.stepIndex >= this.totalSteps;
  }

  step(count = 1): void {
    if (this.failure !== undefined || this.stepIndex >= this.totalSteps) return;
    const limit = Math.min(
      Math.max(0, Math.floor(count)),
      this.totalSteps - this.stepIndex,
    );
    for (let taken = 0; taken < limit; taken++) {
      try {
        this.advance();
      } catch (error) {
        if (!(error instanceof SimulationFailure)) throw error;
        this.failure = error.message;
        return;
      }
    }
  }

  result(): BehaviorRun {
    const key = `${this.sampleCount}|${this.stepIndex}|${this.failure ?? ""}`;
    if (this.cachedRun !== undefined && key === this.cacheKey)
      return this.cachedRun;
    const run: BehaviorRun = {
      id: this.runId,
      modelId: this.snapshot.id,
      modelName: this.snapshot.name,
      ...(this.scenario
        ? { scenarioId: this.scenario.id, scenarioName: this.scenario.name }
        : { scenarioName: "Baseline" }),
      createdAt: this.createdAt,
      fingerprint: this.fingerprint,
      model: this.snapshot,
      requirements: this.requirementSnapshot,
      solver: this.solver,
      stepSize: this.stepSize,
      stopTime: this.stopTime,
      times: this.times.slice(0, this.sampleCount),
      signals: this.logged.map((signal) => ({
        blockId: signal.block.id,
        name: signal.block.name,
        ...(signal.block.unit !== undefined ? { unit: signal.block.unit } : {}),
        values: signal.values.slice(0, this.sampleCount),
      })),
      assertions: this.assertions.map((assertion) => this.assess(assertion)),
      completed: this.completed,
      ...(this.failure !== undefined ? { error: this.failure } : {}),
    };
    deepFreeze(run);
    this.cachedRun = run;
    this.cacheKey = key;
    return run;
  }

  private advance(): void {
    this.integrate(); // every RK4 stage of the step must see the same unit-delay sample the step started from
    for (let n = 0; n < this.delayBlocks.length; n++) {
      const block = this.delayBlocks[n];
      this.delayPrev[block] = this.delayNext[block]; // state[n+1] = input[n], promoted only between major samples
    }
    this.recordSample(this.stepIndex + 1);
  }

  private recordSample(index: number): void {
    const time = this.times[index];
    this.evaluate(time, this.x);
    for (const signal of this.logged)
      signal.values[index] = this.out[signal.valueIndex];
    for (let n = 0; n < this.delayBlocks.length; n++) {
      const block = this.delayBlocks[n];
      this.delayNext[block] = this.out[this.inputsOf[block][0]];
    }
    this.gather(this.k1, this.x, time);
    this.stepIndex = index;
    this.sampleCount = index + 1;
  }

  private integrate(): void {
    if (this.x.length === 0) return;
    const start = this.times[this.stepIndex],
      end = this.times[this.stepIndex + 1];
    // Known Step event times strictly inside the major step split it so each event's area lands in the honest sub-interval.
    let from = start,
      to = this.nextEventAfter(start, end),
      first = true;
    while (to !== undefined) {
      this.integrateInterval(from, to, first);
      from = to;
      first = false;
      to = this.nextEventAfter(from, end);
    }
    this.integrateInterval(from, end, first);
  }

  private integrateInterval(from: number, to: number, first: boolean): void {
    const h = to - from,
      states = this.x.length,
      x = this.x;
    if (!first) {
      // Only the first sub-interval can reuse the derivatives gathered with the last recorded sample.
      this.evaluate(from, x);
      this.gather(this.k1, x, from);
    }
    if (this.solver === "euler") {
      for (let j = 0; j < states; j++) x[j] += h * this.k1[j];
      this.checkState(to);
      return;
    }
    const { k1, k2, k3, k4, stage } = this;
    const half = h * 0.5,
      middle = from + half;
    for (let j = 0; j < states; j++) stage[j] = x[j] + half * k1[j];
    this.evaluate(middle, stage);
    this.gather(k2, stage, middle);
    for (let j = 0; j < states; j++) stage[j] = x[j] + half * k2[j];
    this.evaluate(middle, stage);
    this.gather(k3, stage, middle);
    for (let j = 0; j < states; j++) stage[j] = x[j] + h * k3[j];
    this.evaluate(to, stage, to);
    this.gather(k4, stage, to);
    for (let j = 0; j < states; j++)
      x[j] += (h / 6) * (k1[j] + 2 * (k2[j] + k3[j]) + k4[j]);
    this.checkState(to);
  }

  private nextEventAfter(from: number, end: number): number | undefined {
    for (const event of this.events) {
      if (sameSimulationTime(event, from)) continue; // this sub-interval already starts post-event
      if (event >= end || sameSimulationTime(event, end)) return undefined; // sorted: nothing strictly inside remains
      if (event > from) return event; // strictly interior, at its actual event time
    }
    return undefined;
  }

  private gather(
    target: Float64Array,
    states: Float64Array,
    time: number,
  ): void {
    const out = this.out;
    for (let j = 0; j < target.length; j++) {
      const i = this.stateBlocks[j],
        block = this.blocks[i],
        input = out[this.inputsOf[i][0]],
        params = block.params;
      let derivative: number;
      if (block.kind === "integrator") derivative = input;
      else if (block.kind === "firstOrder")
        derivative = (params.gain * input - states[j]) / params.tau;
      else derivative = params.ki * input;
      if (!Number.isFinite(derivative))
        throw new SimulationFailure(block.name, time);
      target[j] = derivative;
    }
  }

  private checkState(time: number): void {
    for (let j = 0; j < this.x.length; j++)
      if (!Number.isFinite(this.x[j]))
        throw new SimulationFailure(
          this.blocks[this.stateBlocks[j]].name,
          time,
        );
  }

  private evaluate(
    time: number,
    states: Float64Array,
    leftLimitEnd = -1,
  ): void {
    const out = this.out;
    for (let n = 0; n < this.evalOrder.length; n++) {
      const i = this.evalOrder[n],
        block = this.blocks[i],
        params = block.params,
        inputs = this.inputsOf[i];
      let value: number;
      switch (block.kind) {
        case "constant":
          value = params.value;
          break;
        case "step":
          // A stage landing exactly on this block's event as a sub-interval end integrates the pre-event value,
          // so RK4's right node cannot add area the event has not produced yet.
          value =
            (time >= params.at || sameSimulationTime(time, params.at)) &&
            !(
              time === leftLimitEnd &&
              sameSimulationTime(params.at, leftLimitEnd)
            )
              ? params.after
              : params.before;
          break;
        case "sine":
          value =
            params.offset +
            params.amplitude *
              Math.sin(TWO_PI * params.frequency * time + params.phase);
          break;
        case "gain":
          value = params.gain * out[inputs[0]];
          break;
        case "sum":
          value = params.a * out[inputs[0]] + params.b * out[inputs[1]];
          break;
        case "product":
          value = out[inputs[0]] * out[inputs[1]];
          break;
        case "saturation": {
          const input = out[inputs[0]];
          value =
            input < params.min
              ? params.min
              : input > params.max
                ? params.max
                : input;
          break;
        }
        case "compare":
          value = out[inputs[0]] >= params.threshold ? 1 : 0;
          break;
        case "switch":
          value = out[inputs[1]] !== 0 ? out[inputs[0]] : out[inputs[2]];
          break;
        case "integrator":
        case "firstOrder":
          value = states[this.stateSlot[i]];
          break;
        case "delay":
          value = this.delayPrev[i];
          break;
        case "pi":
          value = params.kp * out[inputs[0]] + states[this.stateSlot[i]];
          break;
        default:
          continue;
      }
      if (!Number.isFinite(value))
        throw new SimulationFailure(block.name, time);
      out[i] = value;
    }
  }

  private assess(assertion: BehaviorAssertion): AssertionResult {
    const signal = this.logged.find(
      (item) => item.block.id === assertion.blockId,
    );
    return assessBehaviorAssertion(
      assertion,
      this.times,
      signal?.values,
      this.stepSize,
      this.sampleCount,
    );
  }
}

export function createBehaviorSimulation(
  model: BehaviorModel,
  scenarioId?: string,
  requirements?: BehaviorRequirement[],
): BehaviorSimulation {
  return new BehaviorRuntime(model, scenarioId, requirements);
}
