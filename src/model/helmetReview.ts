import { createId } from "./id";
import { emptyReview, type ConceptReview } from "./review";
import type { Project } from "./types";

/** A reference brief, with unselected hardware explicitly kept unknown. */
export function helmetReview(project: Project): ConceptReview {
  const camera = project.items.find(
    (i) => i.kind === "component" && i.asset === "microcamera",
  );
  const battery = project.items.find(
    (i) => i.kind === "component" && i.asset === "compactbattery",
  );
  const helmet = project.items.find(
    (i) => i.kind === "component" && i.asset === "motorcyclehelmet",
  );
  const review = emptyReview();
  review.brief = {
    targetUser: "Motorcycle riders who want to retrieve footage after a ride.",
    problem:
      "The concept must explain how a helmet camera produces a retrievable video file.",
    outcome: "Record ride footage that the rider can retrieve afterward.",
    scenario:
      "Proposed: prepare before the ride, start capture, see recording state, stop capture, then retrieve a playable file.",
    constraints:
      "Recording quality, duration, storage capacity, power demand, mass, heat and physical mounting constraints remain unknown.",
    reviewQuestion:
      "Review capture → processing → storage → retrieval. Identify missing hardware/software roles, evaluate recorder placement, and decide the next experiment.",
  };
  const requirement = (
    text: string,
    verification: string,
    itemIds: string[] = [],
  ) => ({ id: createId(), text, verification, itemIds, connectionIds: [] });
  review.requirements = [
    requirement(
      "Capture footage and retrieve a playable file after the ride.",
      "Demonstrate capture, file finalization, transfer and playback using selected hardware.",
      camera ? [camera.id] : [],
    ),
    requirement(
      "Allocate processing, storage, recording controls and retrieval to hardware/software roles.",
      "These roles are currently unallocated. Identify compute, firmware, storage, start/stop and state indication.",
    ),
    requirement(
      "Define a power path for every recording function.",
      "Select the battery and supply-management role; document required rails and endpoint limits.",
      battery ? [battery.id] : [],
    ),
    requirement(
      "Explain component placement and mounting.",
      "Review mass, packaging, intended view, heat and mounting constraints with measured dimensions.",
      helmet ? [helmet.id] : [],
    ),
  ];
  review.assumptions = [
    {
      id: createId(),
      text: "The camera's actual interface and power requirements are unknown.",
      status: "unknown",
      evidence: "Generic camera illustration; no SKU or datasheet selected.",
      itemIds: camera ? [camera.id] : [],
      connectionIds: [],
      requirementIds: [review.requirements[0].id],
    },
    {
      id: createId(),
      text: "The template's 12 V power labels are illustrative, not verified battery/camera compatibility.",
      status: "unknown",
      evidence:
        "Select actual hardware and document regulation and supply limits.",
      itemIds: battery ? [battery.id] : [],
      connectionIds: project.connections
        .filter((c) => c.kind === "power")
        .map((c) => c.id),
      requirementIds: [review.requirements[2].id],
    },
    {
      id: createId(),
      text: "Radar and IMU are optional until a recording requirement needs them.",
      status: "assumed",
      evidence:
        "The initial outcome is ride recording and retrieval. Additional sensing needs its own rationale.",
      itemIds: project.items
        .filter(
          (i) =>
            i.kind === "component" && ["compactradar", "imu"].includes(i.asset),
        )
        .map((i) => i.id),
      connectionIds: [],
      requirementIds: [],
    },
  ];
  return review;
}
