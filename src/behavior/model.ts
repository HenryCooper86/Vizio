import { z } from "zod";
import { createId } from "../model/id";
import type { Project } from "../model/types";
import type { BehaviorBlock, BehaviorModel, BlockKind } from "./types";
import { sameSimulationTime } from "./time";

export const BEHAVIOR_LIMITS = {
  models: 10,
  blocks: 80,
  wires: 160,
  scenarios: 12,
  assertions: 32,
  signals: 8,
  samples: 10001,
} as const;
export type ParameterSpec = {
  key: string;
  label: string;
  initial: number;
  min?: number;
  max?: number;
  choices?: number[];
};
export type BlockSpec = {
  name: string;
  category: string;
  inputs: string[];
  output: boolean;
  parameters: ParameterSpec[];
  help: string;
};
const parameter = (
  key: string,
  label: string,
  initial: number,
  extra: Partial<ParameterSpec> = {},
): ParameterSpec => ({ key, label, initial, ...extra });
export const BLOCK_SPECS: Record<BlockKind, BlockSpec> = {
  constant: {
    name: "Constant",
    category: "Sources",
    inputs: [],
    output: true,
    parameters: [parameter("value", "Value", 1)],
    help: "A constant scalar signal.",
  },
  step: {
    name: "Step",
    category: "Sources",
    inputs: [],
    output: true,
    parameters: [
      parameter("before", "Before", 0),
      parameter("after", "After", 1),
      parameter("at", "Step time (s)", 0, { min: 0, max: 3600 }),
    ],
    help: "Changes from Before to After at the declared simulation time.",
  },
  sine: {
    name: "Sine",
    category: "Sources",
    inputs: [],
    output: true,
    parameters: [
      parameter("amplitude", "Amplitude", 1),
      parameter("frequency", "Frequency (Hz)", 1, { min: 0, max: 1000000 }),
      parameter("phase", "Phase (rad)", 0),
      parameter("offset", "Offset", 0),
    ],
    help: "offset + amplitude × sin(2π × frequency × time + phase).",
  },
  gain: {
    name: "Gain",
    category: "Math",
    inputs: ["in"],
    output: true,
    parameters: [parameter("gain", "Gain", 1)],
    help: "Multiplies its input by Gain.",
  },
  sum: {
    name: "Sum",
    category: "Math",
    inputs: ["a", "b"],
    output: true,
    parameters: [
      parameter("a", "Input a sign", 1, { choices: [-1, 1] }),
      parameter("b", "Input b sign", 1, { choices: [-1, 1] }),
    ],
    help: "Signed sum of the two inputs. Choose b = −1 for feedback error.",
  },
  product: {
    name: "Product",
    category: "Math",
    inputs: ["a", "b"],
    output: true,
    parameters: [],
    help: "Multiplies its two scalar inputs.",
  },
  saturation: {
    name: "Saturation",
    category: "Math",
    inputs: ["in"],
    output: true,
    parameters: [
      parameter("min", "Lower limit", 0),
      parameter("max", "Upper limit", 1),
    ],
    help: "Clamps its input to the inclusive declared limits.",
  },
  compare: {
    name: "Compare",
    category: "Logic",
    inputs: ["in"],
    output: true,
    parameters: [parameter("threshold", "Threshold", 0)],
    help: "Outputs 1 when input ≥ Threshold; otherwise 0.",
  },
  switch: {
    name: "Switch",
    category: "Logic",
    inputs: ["on", "control", "off"],
    output: true,
    parameters: [],
    help: "Outputs on when control is nonzero; otherwise off. Logic uses numeric 0/1 signals.",
  },
  integrator: {
    name: "Integrator",
    category: "State",
    inputs: ["in"],
    output: true,
    parameters: [parameter("initial", "Initial state", 0)],
    help: "Continuous state: derivative = input. Integrated with the model's Euler or RK4 solver.",
  },
  delay: {
    name: "Unit delay",
    category: "State",
    inputs: ["in"],
    output: true,
    parameters: [parameter("initial", "Initial output", 0)],
    help: "Outputs the previous global-step input. One sample of delay, not a continuous integrator.",
  },
  pi: {
    name: "PI controller",
    category: "Control",
    inputs: ["in"],
    output: true,
    parameters: [
      parameter("kp", "Proportional gain", 1),
      parameter("ki", "Integral gain", 1),
      parameter("initial", "Initial integral", 0),
    ],
    help: "output = kp × error + integral; integral derivative = ki × error. No derivative term or anti-windup.",
  },
  firstOrder: {
    name: "First-order plant",
    category: "Plants",
    inputs: ["in"],
    output: true,
    parameters: [
      parameter("gain", "Plant gain", 1),
      parameter("tau", "Time constant (s)", 1, { min: 0.000001, max: 1000000 }),
      parameter("initial", "Initial output", 0),
    ],
    help: "τ × output derivative = gain × input − output. An explicit mathematical plant, not a measured hardware model.",
  },
  scope: {
    name: "Scope",
    category: "Results",
    inputs: ["in"],
    output: false,
    parameters: [],
    help: "Records and plots its input. Scope values and checked signals count toward the logging limit.",
  },
};
const id = z.string().min(1).max(100);
const number = z.number().finite().min(-1e12).max(1e12);
const blockSchema = z
  .strictObject({
    id,
    kind: z.enum(Object.keys(BLOCK_SPECS) as [BlockKind, ...BlockKind[]]),
    name: z.string().trim().min(1).max(80),
    x: z.number().min(0).max(10000),
    y: z.number().min(0).max(10000),
    params: z.record(z.string(), number),
    watch: z.boolean(),
    unit: z.string().max(24).optional(),
  })
  .superRefine((block, ctx) => {
    const specs = BLOCK_SPECS[block.kind].parameters;
    if (
      Object.keys(block.params).length !== specs.length ||
      Object.keys(block.params).some(
        (key) => !specs.some((spec) => spec.key === key),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Block parameters must match its declared kind",
      });
    for (const spec of specs) {
      const value = block.params[spec.key];
      if (
        !Object.hasOwn(block.params, spec.key) ||
        !Number.isFinite(value) ||
        (spec.min !== undefined && value < spec.min) ||
        (spec.max !== undefined && value > spec.max) ||
        (spec.choices && !spec.choices.includes(value))
      )
        ctx.addIssue({
          code: "custom",
          message: `${spec.label} is outside its supported range`,
        });
    }
    if (block.kind === "saturation" && block.params.min > block.params.max)
      ctx.addIssue({
        code: "custom",
        message: "Lower saturation limit must not exceed upper limit",
      });
  });
export const behaviorAssertionSchema = z
  .strictObject({
    id,
    name: z.string().trim().min(1).max(160),
    blockId: id.optional(),
    start: z.number().min(0).max(3600),
    end: z.number().min(0).max(3600),
    min: number,
    max: number,
    requirementId: id.optional(),
  })
  .refine(
    (a) => a.start <= a.end && a.min <= a.max,
    "Assertion time and value limits must be ordered",
  );
export const behaviorModelSchema = z
  .strictObject({
    id,
    name: z.string().trim().min(1).max(80),
    description: z.string().max(2000),
    solver: z.enum(["euler", "rk4"]),
    stepSize: z.number().min(0.0001).max(10),
    stopTime: z.number().min(0.0001).max(3600),
    blocks: z.array(blockSchema).max(BEHAVIOR_LIMITS.blocks),
    wires: z
      .array(
        z.strictObject({
          id,
          source: id,
          target: id,
          input: z.string().min(1).max(40),
        }),
      )
      .max(BEHAVIOR_LIMITS.wires),
    scenarios: z
      .array(
        z.strictObject({
          id,
          name: z.string().trim().min(1).max(80),
          overrides: z
            .array(
              z.strictObject({
                blockId: id.optional(),
                param: z.string().min(1).max(40),
                value: number,
              }),
            )
            .max(80),
          assertions: z
            .array(behaviorAssertionSchema)
            .max(BEHAVIOR_LIMITS.assertions),
        }),
      )
      .max(BEHAVIOR_LIMITS.scenarios),
  })
  .superRefine((model, ctx) => {
    const count = Math.round(model.stopTime / model.stepSize);
    if (
      !Number.isFinite(count) ||
      count < 1 ||
      count >= BEHAVIOR_LIMITS.samples ||
      !sameSimulationTime(model.stopTime, count * model.stepSize)
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Stop time must be a whole number of steps, with at most 10,000 steps",
      });
    const ids = [
      model.id,
      ...model.blocks.map((b) => b.id),
      ...model.wires.map((w) => w.id),
      ...model.scenarios.flatMap((s) => [
        s.id,
        ...s.assertions.map((a) => a.id),
      ]),
    ];
    if (new Set(ids).size !== ids.length)
      ctx.addIssue({
        code: "custom",
        message: "Model objects must have unique IDs",
      });
    const blocks = new Map(model.blocks.map((b) => [b.id, b]));
    const destinations = new Set<string>();
    for (const wire of model.wires) {
      const source = blocks.get(wire.source),
        target = blocks.get(wire.target),
        key = `${wire.target}\u0000${wire.input}`;
      if (
        !source ||
        !BLOCK_SPECS[source.kind].output ||
        !target ||
        !BLOCK_SPECS[target.kind].inputs.includes(wire.input)
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Wires must join an output to an existing input in this model",
        });
      if (destinations.has(key))
        ctx.addIssue({
          code: "custom",
          message: "Each input accepts one signal; outputs may branch",
        });
      destinations.add(key);
    }
    for (const scenario of model.scenarios) {
      for (const override of scenario.overrides)
        if (override.blockId && !blocks.has(override.blockId))
          ctx.addIssue({
            code: "custom",
            message: "Overrides must reference a block in this model",
          });
      for (const assertion of scenario.assertions)
        if (
          (assertion.blockId && !blocks.has(assertion.blockId)) ||
          assertion.end > model.stopTime
        )
          ctx.addIssue({
            code: "custom",
            message:
              "Assertions must reference this model and fit within its stop time",
          });
    }
  });
export const behaviorSchema = z.strictObject({
  models: z.array(behaviorModelSchema).max(BEHAVIOR_LIMITS.models),
});
export function behaviorObjectIds(model: BehaviorModel): string[] {
  return [
    model.id,
    ...model.blocks.map((b) => b.id),
    ...model.wires.map((w) => w.id),
    ...model.scenarios.flatMap((s) => [s.id, ...s.assertions.map((a) => a.id)]),
  ];
}
export function behaviorSemanticModel(model: BehaviorModel) {
  return {
    ...model,
    blocks: model.blocks.map(({ x: _x, y: _y, ...block }) => block),
  };
}
export function createBehaviorBlock(
  kind: BlockKind,
  x = 40,
  y = 80,
): BehaviorBlock {
  const spec = BLOCK_SPECS[kind];
  return {
    id: createId(),
    kind,
    name: spec.name,
    x,
    y,
    params: Object.fromEntries(spec.parameters.map((p) => [p.key, p.initial])),
    watch: false,
  };
}
export function createBehaviorModel(
  example: "response" | "pi" | "empty" = "response",
): BehaviorModel {
  const model: BehaviorModel = {
    id: createId(),
    name:
      example === "pi"
        ? "PI feedback loop"
        : example === "empty"
          ? "Untitled model"
          : "First-order response",
    description:
      "Illustrative dimensionless model. Parameters are assumptions, not calibrated product specifications. Fixed-step results are not hardware certification.",
    solver: "rk4",
    stepSize: 0.01,
    stopTime: 5,
    blocks: [],
    wires: [],
    scenarios: [],
  };
  if (example === "empty") return model;
  const source = createBehaviorBlock("step", 30, 100),
    plant = createBehaviorBlock(
      "firstOrder",
      example === "pi" ? 690 : 280,
      100,
    ),
    scope = createBehaviorBlock("scope", example === "pi" ? 910 : 530, 100);
  const wire = (a: BehaviorBlock, b: BehaviorBlock, input = "in") => ({
    id: createId(),
    source: a.id,
    target: b.id,
    input,
  });
  model.blocks = [source, plant, scope];
  model.wires = [wire(plant, scope)];
  if (example === "pi") {
    const sum = createBehaviorBlock("sum", 250, 100),
      pi = createBehaviorBlock("pi", 470, 100);
    sum.params.b = -1;
    model.blocks = [source, sum, pi, plant, scope];
    model.wires.push(
      wire(source, sum, "a"),
      wire(plant, sum, "b"),
      wire(sum, pi),
      wire(pi, plant),
    );
  } else model.wires.push(wire(source, plant));
  model.scenarios = [
    {
      id: createId(),
      name: "Settles after 4 seconds",
      overrides: [],
      assertions: [
        {
          id: createId(),
          name: "Output settles within 2%",
          blockId: scope.id,
          start: 4,
          end: 5,
          min: 0.98,
          max: 1.02,
        },
      ],
    },
  ];
  return model;
}
export function pruneBehaviorRequirements(project: Project): Project {
  if (!project.behavior) return project;
  const requirements = new Set(
    project.review?.requirements.map((r) => r.id) ?? [],
  );
  if (
    !project.behavior.models.some((model) =>
      model.scenarios.some((scenario) =>
        scenario.assertions.some(
          (assertion) =>
            assertion.requirementId &&
            !requirements.has(assertion.requirementId),
        ),
      ),
    )
  )
    return project;
  const models = project.behavior.models.map((model) => ({
    ...model,
    scenarios: model.scenarios.map((scenario) => ({
      ...scenario,
      assertions: scenario.assertions.map((assertion) => {
        if (
          !assertion.requirementId ||
          requirements.has(assertion.requirementId)
        )
          return assertion;
        const { requirementId: _removed, ...rest } = assertion;
        return rest;
      }),
    })),
  }));
  return { ...project, behavior: { models } };
}
