// Test helper: the design after "Connect it for me", or as it was when there is no plan.
import type { Design } from "../design/types";
import { planConnection } from "../connect/plan";

export function applyPlan(d: Design, part: string, board: string): Design {
  const plan = planConnection(d, part, { board });
  return plan.ok ? plan.design : d;
}
