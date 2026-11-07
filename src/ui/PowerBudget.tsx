// The power budget: one block per supply, with every load's typical and peak
// current, what the supply can give and how long a battery lasts.

import { useId, useMemo } from "react";
import { ma } from "../checks/rules/shared";
import type { Design } from "../design/types";
import { useLang } from "../i18n/LangProvider";
import { useUi } from "../i18n/ui";
import { powerBudget, type SupplyBlock } from "../tables/powerBudget";
import {
  canGiveLine,
  estimateFoot,
  hasStars,
  overPeakLine,
  powerEmptyBlock,
  powerEmptyDesign,
  powerLoop,
  powerShared,
  runtimeLine,
  star,
  typicalOver,
  typicalOverLine,
} from "../tables/powerCopy";

/** A "*" with the word for screen readers. */
function Star({ on }: { on: boolean }) {
  const ui = useUi();
  return on ? (
    <>
      {star(true)}
      <span className="sr-only">{ui.power.estimate}</span>
    </>
  ) : null;
}

function Block({ block }: { block: SupplyBlock }) {
  const ui = useUi();
  const { lang } = useLang();
  const battery = block.capacityMah !== undefined;
  const titleId = useId();
  const stars = hasStars(block);
  return (
    <section className="power-block" aria-labelledby={titleId}>
      <h3 className="power-title" id={titleId}>{block.title}</h3>
      {block.loads.length === 0 ? (
        <p className="panel-empty">{powerEmptyBlock(lang)}</p>
      ) : (
        <div className="table-scroll">
        <table className="power-table">
          <thead>
            <tr>
              <th scope="col">{ui.power.load}</th>
              <th scope="col" className="num">{ui.power.typical}</th>
              <th scope="col" className="num">{ui.power.peak}</th>
            </tr>
          </thead>
          <tbody>
            {block.loads.map((l, i) => (
              <tr key={`${l.part}-${i}`}>
                <th scope="row">{l.label}</th>
                <td className="num">{ma(l.typicalMa)}<Star on={l.estimate} /></td>
                <td className="num">{ma(l.peakMa)}<Star on={l.estimate} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{ui.power.total}</th>
              <td className="num total">{ma(block.typicalMa)}<Star on={stars} /></td>
              <td className="num total">{ma(block.peakMa)}<Star on={stars} /></td>
            </tr>
          </tfoot>
        </table>
        </div>
      )}
      {block.canGiveMa !== undefined && (
        <p className="power-line">{canGiveLine(block, lang)}</p>
      )}
      {battery && block.runtimeMin !== undefined && (
        <p className="power-line">{runtimeLine(block, lang)}</p>
      )}
      {typicalOver(block) && <p className="power-line power-warn">{typicalOverLine(block, lang)}</p>}
      {block.overPeak && <p className="power-line power-warn">{overPeakLine(block, lang)}</p>}
      {block.shared && <p className="power-line">{powerShared(lang)}</p>}
      {block.loopNote && <p className="power-line">{powerLoop(lang)}</p>}
      {stars && <p className="power-foot">{estimateFoot(lang)}</p>}
    </section>
  );
}

export function PowerBudget({ design }: { design: Design }) {
  const { lang } = useLang();
  const blocks = useMemo(() => powerBudget(design, lang), [design, lang]);
  if (blocks.length === 0)
    return <p className="panel-empty">{powerEmptyDesign(lang)}</p>;
  return (
    <div className="power-view">
      {blocks.map((b) => (
        <Block key={b.supplies.join("+")} block={b} />
      ))}
    </div>
  );
}
