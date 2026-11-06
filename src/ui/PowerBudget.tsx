// The power budget: one block per supply, with every load's typical and peak
// current, what the supply can give and how long a battery lasts.

import { useMemo } from "react";
import { ma } from "../checks/rules/shared";
import type { Design } from "../design/types";
import { powerBudget, type SupplyBlock } from "../tables/powerBudget";
import {
  canGiveLine,
  overPeakLine,
  POWER_EMPTY_BLOCK,
  POWER_EMPTY_DESIGN,
  POWER_ESTIMATE_FOOT,
  POWER_LOOP,
  POWER_SHARED,
  runtimeLine,
} from "../tables/powerCopy";

const star = (estimate: boolean) => (estimate ? "*" : "");

function Block({ block }: { block: SupplyBlock }) {
  const battery = block.capacityMah !== undefined;
  return (
    <section className="power-block" aria-label={block.title}>
      <h3 className="power-title">{block.title}</h3>
      {block.loads.length === 0 ? (
        <p className="panel-empty">{POWER_EMPTY_BLOCK}</p>
      ) : (
        <table className="power-table">
          <thead>
            <tr>
              <th scope="col">Load</th>
              <th scope="col" className="num">Typical (mA)</th>
              <th scope="col" className="num">Peak (mA)</th>
            </tr>
          </thead>
          <tbody>
            {block.loads.map((l, i) => (
              <tr key={`${l.part}-${i}`}>
                <th scope="row">{l.label}</th>
                <td className="num">{ma(l.typicalMa)}{star(l.estimate)}</td>
                <td className="num">{ma(l.peakMa)}{star(l.estimate)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="num total">{ma(block.typicalMa)}</td>
              <td className="num total">{ma(block.peakMa)}</td>
            </tr>
          </tfoot>
        </table>
      )}
      {block.canGiveMa !== undefined && (
        <p className="power-line">{canGiveLine(block)}</p>
      )}
      {battery && block.runtimeMin !== undefined && (
        <p className="power-line">{runtimeLine(block)}</p>
      )}
      {block.overPeak && <p className="power-line power-warn">{overPeakLine(block)}</p>}
      {block.shared && <p className="power-line">{POWER_SHARED}</p>}
      {block.loopNote && <p className="power-line">{POWER_LOOP}</p>}
      {block.estimate && <p className="power-foot">{POWER_ESTIMATE_FOOT}</p>}
    </section>
  );
}

export function PowerBudget({ design }: { design: Design }) {
  const blocks = useMemo(() => powerBudget(design), [design]);
  if (blocks.length === 0)
    return <p className="panel-empty">{POWER_EMPTY_DESIGN}</p>;
  return (
    <div className="power-view">
      {blocks.map((b) => (
        <Block key={b.supplies.join("+")} block={b} />
      ))}
    </div>
  );
}
