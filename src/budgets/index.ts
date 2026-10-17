/**
 * Stable budget API for panels, exports, and the engineering-review report:
 * pure calculation plus Markdown/CSV rendering over the same numbers.
 */
export {
  calculateBudgets,
  runtimeLabel,
  fmtNumber,
  DEFAULT_BUDGET_DURATION_HOURS,
  DEFAULT_USABLE_BATTERY_PERCENT,
  MBPS_HOUR_TO_DECIMAL_GB,
  type BudgetReport,
  type BudgetItemRow,
  type BudgetLoadRow,
  type BudgetSourceRow,
  type BudgetUnknown,
  type PowerBusReport,
  type DataLinkReport,
  type DataBoundaryReport,
  type StorageIslandReport,
  type StorageTargetRow,
} from "./budgets";
export {
  budgetMarkdown,
  budgetCsv,
  downloadBudgetMarkdown,
  downloadBudgetCsv,
} from "./exportBudget";
