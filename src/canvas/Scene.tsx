import { fullCircleCoverage } from "../assets/catalog";
import type { ComponentItem, Item, Project, VisualStyle } from "../model/types";
import { VehicleArt, vehicleArtViewBox } from "../assets/VehicleArt";
import { ComponentArt } from "../assets/ComponentArt";
import {
  center,
  connectionEndpoints,
  renderedHeight,
  noteLayout,
  wrapText,
} from "../editor/geometry";
export { wrapText } from "../editor/geometry";
export function itemTransform(item: Item) {
  return `translate(${item.x} ${item.y}) rotate(${item.rotation} ${item.width / 2} ${renderedHeight(item) / 2})`;
}
function ItemDrawing({ item, style }: { item: Item; style: VisualStyle }) {
  const height = renderedHeight(item);
  return (
    <g transform={itemTransform(item)} data-item-id={item.id}>
      {item.kind === "note" ? (
        <>
          <rect
            width={item.width}
            height={height}
            rx="8"
            fill={item.color}
            stroke="#D4CBAF"
            strokeWidth="1"
          />
          <path
            d={`M0 8Q0 0 8 0H${item.width - 8}Q${item.width} 0 ${item.width} 8V28H0Z`}
            fill="#FFFFFF"
            fillOpacity=".3"
          />
          <circle cx="14" cy="14" r="3" fill="#B79743" />
          <text x="24" y="18" fontSize="10" fill="#7A672E" fontWeight="600">
            Note
          </text>
          <text x="14" y="48" fontSize="13" fill="#4F493A">
            {noteLayout(item).lines.map((line, i) => (
              <tspan x="14" dy={i ? 18 : 0} key={i}>
                {line || " "}
              </tspan>
            ))}
          </text>
        </>
      ) : (
        <>
          <svg
            width={item.width}
            height={height}
            viewBox={
              item.kind === "vehicle"
                ? vehicleArtViewBox(item.asset, item.view)
                : "0 0 100 100"
            }
            preserveAspectRatio="none"
            overflow="visible"
          >
            {item.kind === "vehicle" ? (
              <VehicleArt
                style={style}
                asset={item.asset}
                view={item.view}
                color={item.color}
              />
            ) : (
              <ComponentArt
                asset={item.asset}
                color={item.color}
                style={style}
              />
            )}
          </svg>
          {item.label && (
            <text
              x={item.width / 2}
              y={height + 23}
              textAnchor="middle"
              fontSize="12"
              fill="#4D6578"
              fontWeight="500"
              paintOrder="stroke"
              stroke="#F3F6F8"
              strokeWidth="4"
              strokeLinejoin="round"
            >
              {wrapText(item.label, 22).map((line, i) => (
                <tspan key={i} x={item.width / 2} dy={i ? 16 : 0}>
                  {line}
                </tspan>
              ))}
            </text>
          )}
        </>
      )}
    </g>
  );
}
function SensorCoverage({ item }: { item: ComponentItem }) {
  const c = item.coverage;
  if (!c?.visible) return null;
  const p = center(item),
    r = c.radius,
    a = (c.angle * Math.PI) / 360;
  return (
    <g
      transform={`translate(${p.x} ${p.y}) rotate(${item.rotation})`}
      pointerEvents="none"
    >
      {fullCircleCoverage(item.asset) || c.angle === 360 ? (
        <>
          <circle
            r={r}
            fill={item.color}
            fillOpacity=".045"
            stroke={item.color}
            strokeOpacity=".3"
            strokeWidth="1"
            strokeDasharray="5 5"
          />
          <circle
            r={r * 0.66}
            fill="none"
            stroke={item.color}
            strokeOpacity=".13"
          />
        </>
      ) : (
        <>
          <path
            d={`M0 0L${-r * Math.sin(a)} ${-r * Math.cos(a)}A${r} ${r} 0 ${c.angle > 180 ? 1 : 0} 1 ${r * Math.sin(a)} ${-r * Math.cos(a)}Z`}
            fill={item.color}
            fillOpacity=".08"
            stroke={item.color}
            strokeOpacity=".35"
            strokeDasharray="5 4"
          />
          <path
            d={`M0 -${r * 0.25}V-${r}`}
            stroke={item.color}
            strokeOpacity=".15"
            strokeDasharray="3 6"
          />
        </>
      )}
    </g>
  );
}
export function Scene({
  project,
  idPrefix,
}: {
  project: Project;
  idPrefix: string;
}) {
  return (
    <g
      data-visual-style={project.visualStyle ?? "realistic"}
      fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    >
      <defs>
        {project.connections
          .filter((e) => e.arrow)
          .map((e) => (
            <marker
              key={e.id}
              id={`${idPrefix}-${e.id}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5 0 10Z" fill={e.color} />
            </marker>
          ))}
      </defs>
      {project.vehicle && (
        <ItemDrawing
          item={project.vehicle}
          style={project.visualStyle ?? "realistic"}
        />
      )}
      {project.items.map((item) =>
        item.kind === "component" ? (
          <SensorCoverage key={item.id} item={item} />
        ) : null,
      )}
      {project.connections.map((edge) => {
        const a = project.items.find((i) => i.id === edge.source),
          b = project.items.find((i) => i.id === edge.target);
        if (a?.kind !== "component" || b?.kind !== "component") return null;
        const { start, end } = connectionEndpoints(a, b);
        return (
          <g key={edge.id}>
            <path
              d={`M${start.x} ${start.y}L${end.x} ${end.y}`}
              stroke={edge.color}
              strokeWidth="1.5"
              fill="none"
              markerEnd={
                edge.arrow ? `url(#${idPrefix}-${edge.id})` : undefined
              }
            />
            {edge.label && (
              <text
                x={(start.x + end.x) / 2}
                y={(start.y + end.y) / 2 - 10}
                textAnchor="middle"
                fontSize="11"
                fill="#617583"
                stroke="#F3F6F8"
                strokeWidth="5"
                paintOrder="stroke"
              >
                {wrapText(edge.label, 22).map((line, i) => (
                  <tspan key={i} x={(start.x + end.x) / 2} dy={i ? 16 : 0}>
                    {line}
                  </tspan>
                ))}
              </text>
            )}
          </g>
        );
      })}
      {project.items.map((item) => (
        <ItemDrawing
          key={item.id}
          item={item}
          style={project.visualStyle ?? "realistic"}
        />
      ))}
    </g>
  );
}
