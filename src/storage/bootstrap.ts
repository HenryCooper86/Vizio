import { registerModels, type ModelRepository } from "../assets/modelStore";

/** Populate synchronous mount metadata before reading saved projects. */
export async function initializeModels(
  repository: Pick<ModelRepository, "list">,
) {
  try {
    registerModels(await repository.list());
  } catch {
    // Built-in concepts remain usable without uploaded-model storage.
  }
}
