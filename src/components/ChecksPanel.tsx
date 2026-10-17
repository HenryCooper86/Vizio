import { useMemo, useState } from "react";
import {
  ChevronDown,
  CircleAlert,
  Gauge,
  Info,
  Settings2,
  ListChecks,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import {
  runChecks,
  packOf,
  CHECK_PACKS,
  DEFAULT_MIPI_MAX,
} from "../editor/checks";
import type { AdvisorySettings } from "../model/types";
import { BudgetsDialog } from "./BudgetsDialog";

/**
 * Advisory prototype findings below the inspector. Clicking a finding
 * selects the related item; findings never block editing or export. Pack
 * and threshold preferences live in the project, so they travel with share
 * links and bundles, and every change is one undo step.
 */
export function ChecksPanel({ editor }: { editor: Editor }) {
  const findings = useMemo(() => runChecks(editor.project), [editor.project]);
  const advisories = editor.project.advisories;
  const disabled = new Set(advisories?.disabledPacks ?? []);
  const [open, setOpen] = useState(true),
    [packsOpen, setPacksOpen] = useState(false),
    [budgetsOpen, setBudgetsOpen] = useState(false);
  const hiddenCount = disabled.size
    ? // Approximate the hidden total by re-running with every pack enabled.
      runChecks({ ...editor.project, advisories: undefined }).length -
      findings.length
    : 0;
  function update(next: AdvisorySettings | undefined) {
    editor.dispatch({ type: "setAdvisories", advisories: next });
  }
  function togglePack(id: string) {
    const next = new Set(disabled);
    next.has(id) ? next.delete(id) : next.add(id);
    update(
      next.size || advisories?.mipiMaxLength !== undefined
        ? {
            ...(next.size ? { disabledPacks: [...next] } : {}),
            ...(advisories?.mipiMaxLength !== undefined
              ? { mipiMaxLength: advisories.mipiMaxLength }
              : {}),
          }
        : undefined,
    );
  }
  const packsControls = (
    <>
      <button
        className="text-button packs-toggle"
        aria-expanded={packsOpen}
        onClick={() => setPacksOpen((v) => !v)}
      >
        <Settings2 size={16} /> Advisory packs
      </button>
      {packsOpen && (
        <div className="packs-list">
          {CHECK_PACKS.map((pack) => (
            <label key={pack.id} title={pack.description}>
              <input
                type="checkbox"
                checked={!disabled.has(pack.id)}
                onChange={() => togglePack(pack.id)}
              />
              <span>{pack.label}</span>
            </label>
          ))}
          <label
            className="pack-threshold"
            title="Longest MIPI CSI-2 run (meters of 3D separation) before the advisory fires"
          >
            <span>MIPI limit (m)</span>
            <input
              type="number"
              aria-label="MIPI CSI-2 advisory limit in meters"
              min={0.2}
              max={20}
              step={0.1}
              key={advisories?.mipiMaxLength ?? "default"}
              defaultValue={advisories?.mipiMaxLength ?? DEFAULT_MIPI_MAX}
              onBlur={(e) => {
                const value = Number(e.target.value);
                if (!Number.isFinite(value)) return;
                const clamped = Math.min(20, Math.max(0.2, value));
                update({
                  ...(disabled.size ? { disabledPacks: [...disabled] } : {}),
                  mipiMaxLength:
                    clamped === DEFAULT_MIPI_MAX ? undefined : clamped,
                });
              }}
            />
          </label>
        </div>
      )}
    </>
  );
  const budgetsControls = (
    <>
      <button
        className="text-button packs-toggle"
        onClick={() => setBudgetsOpen(true)}
      >
        <Gauge size={16} /> System budgets
      </button>
      {budgetsOpen && (
        <BudgetsDialog editor={editor} onClose={() => setBudgetsOpen(false)} />
      )}
    </>
  );
  if (findings.length === 0) {
    return (
      <section className="checks-panel ok" aria-label="Prototype checks">
        <p>
          <ListChecks size={16} />{" "}
          {disabled.size
            ? `No findings in enabled packs · ${hiddenCount} hidden`
            : "No prototype findings"}
        </p>
        {budgetsControls}
        {packsControls}
        {disabled.size > 0 && (
          <button
            className="text-button packs-toggle"
            onClick={() => togglePack([...disabled][0])}
          >
            Re-enable “
            {CHECK_PACKS.find((p) => p.id === [...disabled][0])?.label}”
          </button>
        )}
        <p className="checks-note">
          Advisory — Vizio does not certify designs. Preferences are saved with
          this concept.
        </p>
      </section>
    );
  }
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return (
    <section className="checks-panel" aria-label="Prototype checks">
      <button
        className="checks-toggle"
        aria-expanded={open}
        aria-label={`${findings.length} prototype findings. ${warnings} warnings.`}
        onClick={() => setOpen((v) => !v)}
      >
        {warnings ? <CircleAlert size={16} /> : <Info size={16} />}
        <span>
          {findings.length} finding{findings.length > 1 ? "s" : ""}
          {warnings ? ` · ${warnings} warning${warnings > 1 ? "s" : ""}` : ""}
          {hiddenCount ? ` · ${hiddenCount} hidden` : ""}
        </span>
        <ChevronDown size={12} className={open ? "rotated" : ""} />
      </button>
      {open && (
        <ul>
          {findings.map((finding) => (
            <li key={finding.id} className={finding.severity}>
              <button
                onClick={() =>
                  finding.itemId
                    ? editor.setSelection(finding.itemId)
                    : finding.connectionId
                      ? editor.setSelection(finding.connectionId)
                      : undefined
                }
              >
                {finding.severity === "warning" ? (
                  <CircleAlert size={16} />
                ) : (
                  <Info size={16} />
                )}
                {finding.message}
              </button>
            </li>
          ))}
        </ul>
      )}
      {budgetsControls}
      {packsControls}
      <p className="checks-note">
        Advisory — Vizio does not certify designs. Preferences are saved with
        this concept.
      </p>
    </section>
  );
}
