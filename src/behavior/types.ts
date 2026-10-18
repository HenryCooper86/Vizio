export type BlockKind =
  | "constant"
  | "step"
  | "sine"
  | "gain"
  | "sum"
  | "product"
  | "saturation"
  | "compare"
  | "switch"
  | "integrator"
  | "delay"
  | "pi"
  | "firstOrder"
  | "scope";
export type BehaviorBlock = {
  id: string;
  kind: BlockKind;
  name: string;
  x: number;
  y: number;
  params: Record<string, number>;
  watch: boolean;
  unit?: string;
};
export type BehaviorWire = {
  id: string;
  source: string;
  target: string;
  input: string;
};
export type ParameterOverride = {
  blockId?: string;
  param: string;
  value: number;
};
export type BehaviorAssertion = {
  id: string;
  name: string;
  blockId?: string;
  start: number;
  end: number;
  min: number;
  max: number;
  requirementId?: string;
};
export type BehaviorScenario = {
  id: string;
  name: string;
  overrides: ParameterOverride[];
  assertions: BehaviorAssertion[];
};
export type BehaviorModel = {
  id: string;
  name: string;
  description: string;
  solver: "euler" | "rk4";
  stepSize: number;
  stopTime: number;
  blocks: BehaviorBlock[];
  wires: BehaviorWire[];
  scenarios: BehaviorScenario[];
};
export type BehaviorRequirement = {
  id: string;
  text: string;
  verification: string;
};
export type BehaviorDiagnostic = { message: string; blockId?: string };
export type AssertionResult = {
  id: string;
  name: string;
  requirementId?: string;
  status: "passed" | "failed" | "incomplete" | "unassessed";
  message: string;
  firstFailureTime?: number;
  observedMin?: number;
  observedMax?: number;
};
export type BehaviorRun = {
  id: string;
  modelId: string;
  modelName: string;
  scenarioId?: string;
  scenarioName: string;
  createdAt: string;
  fingerprint: string;
  model: BehaviorModel;
  requirements: BehaviorRequirement[];
  solver: "euler" | "rk4";
  stepSize: number;
  stopTime: number;
  times: number[];
  signals: { blockId: string; name: string; unit?: string; values: number[] }[];
  assertions: AssertionResult[];
  completed: boolean;
  error?: string;
};
export type BehaviorSimulation = {
  readonly time: number;
  readonly completed: boolean;
  step(count?: number): void;
  result(): BehaviorRun;
};
