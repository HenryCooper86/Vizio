import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { CollisionFinding, CollisionTarget } from "./collisions";
import "./collision.css";

const MAX_LISTED_FINDINGS = 100;

/**
 * Opt-in collision readout for the 3D workspace. The panel only reports
 * possible collisions from approximate mesh bounds; it never claims a design
 * is safe, and it hides stale results whenever checking is paused or meshes
 * are still loading.
 */
export function CollisionPanel({
  enabled,
  onEnabledChange,
  findings,
  suspended,
  loading,
  onSelect,
  onFocus,
  onIsolate,
  isolatedId,
  showBounds,
  onBoundsChange,
  selectionDisabled,
}: {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  findings: readonly CollisionFinding[];
  suspended: boolean;
  loading: boolean;
  onSelect: (target: CollisionTarget) => void;
  onFocus: (finding: CollisionFinding) => void;
  onIsolate: (finding: CollisionFinding | null) => void;
  isolatedId: string | null;
  showBounds: boolean;
  onBoundsChange: (show: boolean) => void;
  selectionDisabled: boolean;
}) {
  const [open, setOpen] = useState(true);
  const listId = useId();
  const total = findings.length;
  const listed =
    enabled && open && !loading && !suspended
      ? findings.slice(0, MAX_LISTED_FINDINGS)
      : [];
  // Results are only presentable when they are current; loading meshes or a
  // suspended assembled view (explosion, recording, presentation) make even
  // non-empty findings stale, so nothing actionable is rendered then.
  const current = enabled && !loading && !suspended;

  return (
    <section className="collision-panel" aria-label="Collision checking">
      <div className="collision-head">
        <label className="collision-toggle">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onEnabledChange(event.target.checked)}
          />
          Collision checking
        </label>
        {current && (
          <button
            type="button"
            className="collision-count"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
          >
            {total} possible {total === 1 ? "pair" : "pairs"}
            <ChevronDown size={12} aria-hidden="true" />
          </button>
        )}
      </div>
      {isolatedId && (
        <div className="collision-isolation" role="status">
          Isolating a pair; checks still cover the whole design.
          <button type="button" onClick={() => onIsolate(null)}>
            Show full scene
          </button>
        </div>
      )}
      {enabled ? (
        <>
          {loading && (
            <p className="collision-status" role="status">
              Checking the assembled model for possible collisions…
            </p>
          )}
          {!loading && suspended && (
            <p className="collision-status is-paused" role="status">
              Paused for the assembled view. Possible collisions resume when you
              return to your design.
            </p>
          )}
          {current && (
            <>
              {(total > 0 || isolatedId) && (
                <label className="collision-bounds-toggle">
                  <input
                    type="checkbox"
                    checked={showBounds}
                    onChange={(e) => onBoundsChange(e.target.checked)}
                  />
                  Show collision volumes
                </label>
              )}
              <div className="collision-findings" id={listId} hidden={!open}>
                {total === 0 ? (
                  <p className="collision-clear">
                    No possible collisions detected.
                  </p>
                ) : (
                  <>
                    <ul className="collision-list">
                      {listed.map((finding, index) => (
                        <li className="collision-item" key={finding.id}>
                          <span className="collision-index" aria-hidden="true">
                            {index + 1}
                          </span>
                          <span className="collision-pair">
                            <button
                              type="button"
                              disabled={selectionDisabled}
                              onClick={() => onSelect(finding.a)}
                            >
                              {finding.a.label}
                            </button>
                            <span className="collision-sep" aria-hidden="true">
                              ×
                            </span>
                            <button
                              type="button"
                              disabled={selectionDisabled}
                              onClick={() => onSelect(finding.b)}
                            >
                              {finding.b.label}
                            </button>
                          </span>
                          <div className="collision-actions">
                            <button
                              type="button"
                              aria-label={`Focus collision ${index + 1}`}
                              onClick={() => onFocus(finding)}
                            >
                              Focus
                            </button>
                            <button
                              type="button"
                              aria-label={`Isolate collision ${index + 1}`}
                              aria-pressed={isolatedId === finding.id}
                              onClick={() =>
                                onIsolate(
                                  isolatedId === finding.id ? null : finding,
                                )
                              }
                            >
                              Isolate
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {total > listed.length && (
                      <p className="collision-truncated">
                        Showing first {listed.length} of {total} possible pairs.
                      </p>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          <p className="collision-note">
            Approximate check using mesh bounding volumes; amber lines show
            those bounds, not exact surfaces. Adjacent robot joints and direct
            mounted-host contact are ignored. Not a safety certification.
          </p>
        </>
      ) : (
        <p className="collision-note">
          Turn on to flag possible collisions between placed components, the
          vehicle and the robot while you edit. Approximate mesh bounding
          volumes only; adjacent robot joints and direct mount contact are
          ignored. Not a safety certification.
        </p>
      )}
    </section>
  );
}
