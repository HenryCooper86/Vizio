import { useCallback } from "react";
import type { ProjectsController } from "./useProjects";

/** App-banner view of the storage recovery posture. Visible while autosave
 * is blocked because this project's saved record is unreadable and its
 * original could not be preserved; the actions retry the preservation
 * (verified durable before autosave resumes) and download the raw
 * original. Recovery stays reachable from Your concepts regardless of
 * which project is open. */
export function useProjectRecovery(projects: ProjectsController) {
  const blocked = projects.status === "Save blocked";
  const retry = useCallback(
    () => projects.retryActivePreservation(),
    [projects],
  );
  const download = useCallback(
    () => projects.downloadActiveOriginal(),
    [projects],
  );
  return { blocked, message: blocked ? projects.error : "", retry, download };
}
