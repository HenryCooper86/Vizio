import { useMemo, useState } from "react";
import {
  ChevronDown,
  CircleAlert,
  Info,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import {
  runChecks,
  packOf,
  loadDisabledPacks,
  saveDisabledPacks,
  CHECK_PACKS,
} from "../editor/checks";

/**
 * Advisory prototype findings below the inspector. Clicking a finding
 * selects the related item; findings never block editing or export. Rule
 * families can be silenced per device from the pack settings.
 */
export function ChecksPanel({ editor }: { editor: Editor }) {
  const all = useMemo(() => runChecks(editor.project), [editor.project]);
  const [disabled, setDisabled] = useState(() => loadDisabledPacks(window.localStorage));
  const [open, setOpen] = useState(true),
    [packsOpen, setPacksOpen] = useState(false);
  const findings = all.filter((f) => !disabled.has(packOf(f) ?? ""));
  function togglePack(id: string) {
    const next = new Set(disabled);
    next.has(id) ? next.delete(id) : next.add(id);
    setDisabled(next);
    saveDisabledPacks(window.localStorage, next);
  }
  const hidden = all.length - findings.length;
  const packsControls = (
    <>
      <button
        className="text-button packs-toggle"
        aria-expanded={packsOpen}
        onClick={() => setPacksOpen((v) => !v)}
      >
        <Settings2 size={13} /> Advisory packs
      </button>
      {packsOpen && (
        <ul className="packs-list">
          {CHECK_PACKS.map((pack) => (
            <li key={pack.id}>
              <label title={pack.description}>
                <input
                  type="checkbox"
                  checked={!disabled.has(pack.id)}
                  onChange={() => togglePack(pack.id)}
                />
                <span>{pack.label}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  if (!findings.length)
    return (
      <section className="checks-panel ok" aria-label="Prototype checks">
        <p>
          <ShieldCheck size={15} />{" "}
          {disabled.size
            ? `No findings in enabled packs · ${hidden} hidden`
            : "No prototype findings"}
        </p>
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
          {hidden ? ` · ${hidden} hidden` : ""}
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
      {packsControls}
      <p className="checks-note">Advisory — Vizio does not certify designs.</p>
    </section>
  );
}
