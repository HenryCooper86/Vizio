import { useMemo, useState } from "react";
import {
  ChevronDown,
  CircleAlert,
  Info,
  ShieldCheck,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { runChecks } from "../editor/checks";

/**
 * Advisory prototype findings below the inspector. Clicking a finding
 * selects the related item; findings never block editing or export.
 */
export function ChecksPanel({ editor }: { editor: Editor }) {
  const findings = useMemo(() => runChecks(editor.project), [editor.project]);
  const [open, setOpen] = useState(true);
  if (!findings.length)
    return (
      <section className="checks-panel ok" aria-label="Prototype checks">
        <p>
          <ShieldCheck size={15} /> No prototype findings
        </p>
      </section>
    );
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return (
    <section className="checks-panel" aria-label="Prototype checks">
      <button
        className="checks-toggle"
        aria-expanded={open}
        aria-label={`${findings.length} prototype findings. ${warnings} warnings.`}
        onClick={() => setOpen((v) => !v)}
      >
        {warnings ? <CircleAlert size={15} /> : <Info size={15} />}
        <span>
          {findings.length} finding{findings.length > 1 ? "s" : ""}
          {warnings ? ` · ${warnings} warning${warnings > 1 ? "s" : ""}` : ""}
        </span>
        <ChevronDown size={13} className={open ? "rotated" : ""} />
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
                  <CircleAlert size={13} />
                ) : (
                  <Info size={13} />
                )}
                {finding.message}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="checks-note">Advisory — Vizio does not certify designs.</p>
    </section>
  );
}
