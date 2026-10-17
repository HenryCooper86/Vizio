import { useMemo } from "react";
import {
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Network,
  Zap,
} from "lucide-react";
import type { Editor } from "../editor/useEditor";
import { Dialog } from "./Dialog";
import { NumberField } from "./Fields";
import { calculateBudgets, fmtNumber, runtimeLabel } from "../budgets/budgets";
import {
  downloadBudgetCsv,
  downloadBudgetMarkdown,
} from "../budgets/exportBudget";
import "./budgets.css";

const UNKNOWN = "—";

/**
 * System budgets: honest power, data, and storage arithmetic over the
 * user-entered hardware profiles. Unknown stays unknown — partial totals are
 * labeled as bounds, unconnected loads are never pooled into runtime, and the
 * assumptions behind every number are shown next to it.
 */
export function BudgetsDialog({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const report = useMemo(
    () => calculateBudgets(editor.committedProject),
    [editor.committedProject],
  );
  const { power, data, storage } = report;
  const value = (n: number | undefined) =>
    n === undefined ? UNKNOWN : fmtNumber(n);
  return (
    <Dialog title="System budgets" onClose={onClose}>
      <div className="budget-body">
        <p className="dialog-intro">
          Calculated from the hardware profiles you entered. Unknown inputs stay
          unknown — nothing is inferred, and Vizio does not certify protocol
          compliance or load adequacy.
        </p>
        <div className="budget-actions">
          <button
            onClick={() => downloadBudgetMarkdown(editor.committedProject)}
          >
            <FileText size={15} /> Markdown
          </button>
          <button onClick={() => downloadBudgetCsv(editor.committedProject)}>
            <FileSpreadsheet size={15} /> CSV
          </button>
        </div>

        <label className="field-label budget-duration">
          Mission duration (hours)
          <NumberField
            label="Mission duration in hours"
            value={report.durationHours}
            min={0}
            max={876000}
            step={0.5}
            disabled={editor.isGesturing}
            onCommit={(durationHours) =>
              editor.dispatch({ type: "setBudget", durationHours })
            }
          />
        </label>
        {report.durationAssumed && (
          <p className="hint">
            No duration saved with this project yet — using{" "}
            {fmtNumber(report.durationHours)} h. Editing saves it with the
            concept.
          </p>
        )}

        {report.rows.length === 0 ? (
          <p className="budget-empty">
            No components yet — place hardware and enter its profile to budget
            the system.
          </p>
        ) : (
          <>
            <div className="budget-cards">
              <section aria-label="Power budget">
                <h3>
                  <Zap size={14} /> Power
                </h3>
                <dl>
                  <div>
                    <dt>Known draw</dt>
                    <dd>
                      {fmtNumber(power.totalKnownDrawW)} W
                      {power.unknownLoadCount > 0 && (
                        <span className="budget-caveat">
                          {" "}
                          · {power.unknownLoadCount} connected item
                          {power.unknownLoadCount === 1 ? "" : "s"} with no
                          power data
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Usable capacity across powered buses</dt>
                    <dd>
                      {power.totalUsableWhOutOfRange
                        ? "Outside numeric range"
                        : `${fmtNumber(power.totalUsableWh)} Wh`}
                      {power.assumedPercentSources > 0 && (
                        <span className="budget-caveat">
                          {" "}
                          · {power.assumedPercentSources} source
                          {power.assumedPercentSources === 1 ? "" : "s"} assumed
                          100 % usable
                        </span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Supported runtime</dt>
                    <dd>{runtimeLabel(report)}</dd>
                  </div>
                  {power.unconnectedDrawW > 0 && (
                    <div className="budget-warning">
                      <dt>Not fed by any source</dt>
                      <dd>
                        {fmtNumber(power.unconnectedDrawW)} W ·{" "}
                        {power.unconnectedLoads.length} load
                        {power.unconnectedLoads.length === 1 ? "" : "s"} with no
                        power path to a battery
                      </dd>
                    </div>
                  )}
                  {power.unconnectedSources.length > 0 && (
                    <div className="budget-warning">
                      <dt>Unused sources</dt>
                      <dd>
                        {power.unconnectedSources
                          .map((s) =>
                            s.usableWhOutOfRange
                              ? `${s.label} (usable outside numeric range)`
                              : `${s.label} (${fmtNumber(s.usableWh)} Wh)`,
                          )
                          .join(", ")}{" "}
                        — connected to no load
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
              <section aria-label="Data budget">
                <h3>
                  <Network size={14} /> Data
                </h3>
                <dl>
                  <div>
                    <dt>Declared rates</dt>
                    <dd>
                      {fmtNumber(data.totalRateMbps)} Mbps ·{" "}
                      {fmtNumber(data.attributedRateMbps)} Mbps on links
                    </dd>
                  </div>
                  <div>
                    <dt>Known link capacity</dt>
                    <dd>
                      {fmtNumber(data.knownCapacityMbps)} Mbps
                      {data.linksWithUnknownCapacity > 0 && (
                        <span className="budget-caveat">
                          {" "}
                          · {data.linksWithUnknownCapacity} link
                          {data.linksWithUnknownCapacity === 1 ? "" : "s"} with
                          no declared capacity
                        </span>
                      )}
                    </dd>
                  </div>
                  {data.oversubscribedLinks.length > 0 && (
                    <div className="budget-warning">
                      <dt>Oversubscribed links</dt>
                      <dd>
                        {data.oversubscribedLinks
                          .map(
                            (l) =>
                              `${l.endpointLabels.join(" ↔ ")}: ${fmtNumber(
                                l.loadMbps,
                              )} of ${fmtNumber(l.capacityMbps!)} Mbps`,
                          )
                          .join("; ")}
                      </dd>
                    </div>
                  )}
                  {data.unattributed.length > 0 && (
                    <div className="budget-warning">
                      <dt>Not on any data link</dt>
                      <dd>
                        {data.unattributed
                          .map(
                            (p) =>
                              `${p.label} (${fmtNumber(p.dataRateMbps)} Mbps)`,
                          )
                          .join(", ")}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
              <section aria-label="Storage budget">
                <h3>
                  <HardDrive size={14} /> Storage
                </h3>
                {!storage.islands.some((i) => i.capacityGB !== null) ? (
                  <p className="budget-caveat">
                    No storage capacity declared — recording volume cannot be
                    checked against storage.
                  </p>
                ) : (
                  <dl>
                    <div>
                      <dt>Recordable rate</dt>
                      <dd>
                        {fmtNumber(storage.recordableRateMbps)} Mbps reaches
                        storage on its own island
                        {storage.missingRateProducers > 0 && (
                          <span className="budget-caveat">
                            {" "}
                            · {storage.missingRateProducers} producer
                            {storage.missingRateProducers === 1 ? "" : "s"}{" "}
                            without rates
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Recording volume</dt>
                      <dd
                        className={
                          storage.fits === false ? "budget-warning" : undefined
                        }
                      >
                        {storage.volumeOutOfRange
                          ? "outside numeric range"
                          : `${storage.missingRateProducers > 0 ? "≥ " : ""}${fmtNumber(storage.volumeGB, 3)} GB`}{" "}
                        over {fmtNumber(report.durationHours)} h vs{" "}
                        {fmtNumber(storage.totalStorageGB)} GB —{" "}
                        {storage.fits === false
                          ? "exceeds capacity"
                          : storage.volumeOutOfRange
                            ? "outside numeric range — unknown"
                            : storage.fits === null
                              ? "could exceed (producer rates unknown)"
                              : "fits"}
                      </dd>
                    </div>
                    {storage.islands
                      .filter((i) => i.capacityGB !== null)
                      .map((island) => (
                        <div key={island.id}>
                          <dt>
                            {island.id.replace("storage-island-", "Island ")} ·
                            storage {fmtNumber(island.capacityGB!)} GB
                          </dt>
                          <dd
                            className={
                              island.fits === false
                                ? "budget-warning"
                                : undefined
                            }
                          >
                            {fmtNumber(island.rateMbps)} Mbps →{" "}
                            {island.volumeOutOfRange
                              ? "outside numeric range"
                              : `${fmtNumber(island.volumeGB, 3)} GB`}{" "}
                            —{" "}
                            {island.fits === false
                              ? "exceeds"
                              : island.volumeOutOfRange
                                ? "outside numeric range"
                                : island.fits === null
                                  ? "could overflow (rates unknown)"
                                  : "fits"}
                          </dd>
                        </div>
                      ))}
                  </dl>
                )}
                {storage.unreachable.length > 0 && (
                  <p className="budget-flag">
                    <AlertTriangle size={14} /> No path to storage:{" "}
                    {storage.unreachable
                      .map(
                        (p) => `${p.label} (${fmtNumber(p.dataRateMbps)} Mbps)`,
                      )
                      .join(", ")}
                  </p>
                )}
              </section>
            </div>

            {power.buses.length > 0 && (
              <div className="summary-section">
                <h3>Power buses (ideal, lossless)</h3>
                <div
                  className="summary-table-scroll"
                  role="region"
                  aria-label="Power buses table"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Bus</th>
                        <th scope="col">Members</th>
                        <th scope="col">Usable Wh</th>
                        <th scope="col">Known draw</th>
                        <th scope="col">Known-data runtime</th>
                      </tr>
                    </thead>
                    <tbody>
                      {power.buses.map((bus) => (
                        <tr key={bus.id}>
                          <td>
                            {bus.id.replace("power-bus-", "Bus ")}
                            {bus.selfPowered && " (self-powered)"}
                          </td>
                          <td>{bus.memberLabels.join(", ")}</td>
                          <td>
                            {bus.usableWhOutOfRange
                              ? "Outside numeric range"
                              : fmtNumber(bus.usableWh)}
                          </td>
                          <td>{fmtNumber(bus.drawW)} W</td>
                          <td>
                            {bus.runtimeOutOfRange
                              ? "Outside numeric range"
                              : bus.runtimeHours === null
                                ? UNKNOWN
                                : `${fmtNumber(bus.runtimeHours)} h`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {power.unconnectedLoads.length > 0 && (
              <p className="budget-flag">
                <AlertTriangle size={14} /> No power path to a source:{" "}
                {power.unconnectedLoads
                  .map((l) => `${l.label} (${fmtNumber(l.powerW)} W)`)
                  .join(", ")}
              </p>
            )}

            {data.links.length > 0 && (
              <div className="summary-section">
                <h3>Data links</h3>
                <div
                  className="summary-table-scroll"
                  role="region"
                  aria-label="Data links table"
                  tabIndex={0}
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Link</th>
                        <th scope="col">Load</th>
                        <th scope="col">Capacity</th>
                        <th scope="col">Utilization</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.links.map((link) => (
                        <tr
                          key={link.connectionId}
                          className={link.oversubscribed ? "budget-over" : ""}
                        >
                          <td>{link.endpointLabels.join(" ↔ ")}</td>
                          <td>{fmtNumber(link.loadMbps)} Mbps</td>
                          <td>
                            {link.capacityMbps === null
                              ? "unknown"
                              : link.capacityDeclaredBy === "one"
                                ? `${fmtNumber(link.capacityMbps)} Mbps (one end — upper bound)`
                                : `${fmtNumber(link.capacityMbps)} Mbps`}
                            {link.unknownRateEndpoints.length > 0 && (
                              <span className="budget-caveat">
                                {" "}
                                · rate unknown:{" "}
                                {link.unknownRateEndpoints.join(", ")}
                              </span>
                            )}
                          </td>
                          <td>
                            {link.utilizationOutOfRange
                              ? "Outside numeric range"
                              : link.utilization === null
                                ? UNKNOWN
                                : `${fmtNumber(link.utilization * 100)} %`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {data.oversubscribedBoundaries.length > 0 && (
              <p className="budget-flag">
                <AlertTriangle size={14} /> Oversubscribed item boundaries:{" "}
                {data.oversubscribedBoundaries
                  .map(
                    (b) =>
                      `${b.label} (${fmtNumber(b.ingressMbps)} Mbps in vs ${fmtNumber(
                        b.capacityMbps!,
                      )} Mbps)`,
                  )
                  .join(", ")}
              </p>
            )}

            <div className="summary-section">
              <h3>Per-item hardware</h3>
              <div
                className="summary-table-scroll"
                role="region"
                aria-label="Per-item hardware table"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Power W</th>
                      <th scope="col">Battery Wh</th>
                      <th scope="col">Usable %</th>
                      <th scope="col">Data Mbps</th>
                      <th scope="col">Link cap Mbps</th>
                      <th scope="col">Storage GB</th>
                      <th scope="col">Unknown</th>
                      <th scope="col">Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row) => (
                      <tr key={row.itemId}>
                        <td>{row.label}</td>
                        <td>{value(row.powerW)}</td>
                        <td>{value(row.batteryWh)}</td>
                        <td>
                          {row.usablePercent === undefined
                            ? row.batteryWh === undefined
                              ? UNKNOWN
                              : "100 (assumed)"
                            : fmtNumber(row.usablePercent)}
                        </td>
                        <td>{value(row.dataRateMbps)}</td>
                        <td>{value(row.linkCapacityMbps)}</td>
                        <td>{value(row.storageGB)}</td>
                        <td>
                          {row.unknownInputs.length
                            ? row.unknownInputs.join("; ")
                            : UNKNOWN}
                        </td>
                        <td>{row.sourceNote ?? UNKNOWN}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {power.unknowns.length > 0 && (
              <div className="summary-section">
                <h3>Unknown inputs</h3>
                <ul className="budget-unknowns">
                  {power.unknowns.map((u) => (
                    <li key={`${u.itemId}:${u.input}`}>
                      {u.label}: {u.input} — {u.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="summary-section">
              <h3>Assumptions</h3>
              <ul className="budget-assumptions">
                {report.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
