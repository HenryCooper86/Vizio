import { SpatialBoundary } from "./components/SpatialBoundary";
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { poseFor } from "./spatial/layout";
import type { SceneCapture } from "./spatial/SpatialCanvas";
import { emptyReview } from "./model/review";
const SpatialCanvas = lazy(() => import("./spatial/SpatialCanvas"));
import { makeComponent } from "./model/projects";
import {
  hostNear,
  hostWithFreeMount,
  findCompatibleMounts,
  type MountPoint,
} from "./assets/interactions";
import {
  browserModelRepository,
  registerModels,
  registerModel,
  forgetModel,
  type CustomModelKind,
  type CustomModelMeta,
  type ModelRepository,
} from "./assets/modelStore";
import type { MaterialRegion, MaterialRegionMap } from "./model/materials";
import type { ComponentAsset, Project } from "./model/types";
import { useEditor, isTypingTarget } from "./editor/useEditor";
import { allItems } from "./editor/commands";
import { screenToWorld } from "./editor/geometry";
import { TopBar } from "./components/TopBar";
import { Canvas } from "./canvas/Canvas";
import { FloatingPanel } from "./components/FloatingPanel";
import { WorkspacePanels } from "./components/WorkspacePanels";
import { PanelsMenu, focusPanelsControl } from "./components/PanelsMenu";
import { createSettings } from "./ai/settings";
import { useWorkspace } from "./workspace/useWorkspace";
import { useWorkspaceSize } from "./workspace/useWorkspaceSize";
import { useInputModality } from "./workspace/useInputModality";
import {
  FolderOpen,
  X,
  Download,
  History,
  Sparkles,
  FileText,
  ClipboardList,
} from "lucide-react";
import {
  browserProjectRepository,
  initialProject,
  parseImport,
  type InitialProject,
  type ProjectRepository,
} from "./storage/repository";
import { useProjects } from "./storage/useProjects";
import { useProjectRecovery } from "./storage/useProjectRecovery";
import { ProjectDialog } from "./components/ProjectDialog";
import { RevisionDialog } from "./components/RevisionDialog";
import {
  browserRevisionRepository,
  type RevisionRepository,
} from "./storage/revisions";
const AssistantPanel = lazy(() =>
  import("./components/AssistantPanel").then((module) => ({
    default: module.AssistantPanel,
  })),
);
const ConceptReviewDialog = lazy(
  () => import("./components/ConceptReviewDialog"),
);
const ReviewReportDialog = lazy(
  () => import("./components/ReviewReportDialog"),
);
import BehaviorDialog from "./behavior/BehaviorDialog";
import { ExportMenu } from "./components/ExportMenu";
import { Dialog } from "./components/Dialog";
import { isShareFragment, decodeShareFragment } from "./export/share";
export default function App() {
  useInputModality();
  const [repository] = useState(browserProjectRepository),
    [revisionRepository] = useState(browserRevisionRepository),
    [modelRepository] = useState(browserModelRepository),
    [boot, setBoot] = useState<InitialProject | null>(null);
  useEffect(() => {
    let cancelled = false;
    // Storage is read before the editor mounts, so autosaving always starts
    // from the document and revision actually on disk.
    void initialProject(repository).then((result) => {
      if (!cancelled) setBoot(result);
    });
    return () => {
      cancelled = true;
    };
  }, [repository]);
  if (!boot)
    return (
      <div
        role="status"
        aria-label="Opening Vizio"
        style={{
          height: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#eef3f7",
        }}
      >
        Opening Vizio…
      </div>
    );
  return (
    <Studio
      repository={repository}
      revisionRepository={revisionRepository}
      modelRepository={modelRepository}
      initial={boot}
    />
  );
}

/** Structural equality for reported region maps, so unchanged reports keep
 *  the stored state identity and skip a re-render of the panels. */
function sameMaterialRegions(
  a: MaterialRegionMap,
  b: MaterialRegionMap,
): boolean {
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((key) => {
    const av = a[key];
    const bv = b[key];
    if (!av || !bv || av.length !== bv.length) return false;
    return av.every(
      (region, i) =>
        region?.id === bv[i]?.id &&
        region?.label === bv[i]?.label &&
        region?.partId === bv[i]?.partId,
    );
  });
}
function Studio({
  repository,
  revisionRepository,
  modelRepository,
  initial,
}: {
  repository: ProjectRepository;
  revisionRepository: RevisionRepository;
  modelRepository: ModelRepository;
  initial: InitialProject;
}) {
  const [customModels, setCustomModels] = useState<CustomModelMeta[]>([]);
  const editor = useEditor(initial.project);
  const latestEditor = useRef(editor);
  latestEditor.current = editor;
  const loadModels = useCallback(async () => {
    const models = await modelRepository.list();
    registerModels(models);
    setCustomModels(models);
  }, [modelRepository]);
  const projects = useProjects(editor, repository, initial, {
    beforeRead: loadModels,
  });
  // Autosave-halt posture for the active project; the banner offers retry
  // and the raw original while preservation is blocked.
  const recovery = useProjectRecovery(projects);
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [poseAvailability, setPoseAvailability] = useState<{
    enabled: boolean;
    reason?: string;
  }>({ enabled: true });
  const poseAvailabilityChanged = useCallback(
    (enabled: boolean, reason?: string) =>
      setPoseAvailability((old) =>
        old.enabled === enabled && old.reason === reason
          ? old
          : { enabled, reason },
      ),
    [],
  );
  // Reported 3D material regions arrive from SpatialCanvas (fresh per
  // update/selection, empty on teardown). The callback stays stable and the
  // stored snapshot keeps its identity while content is unchanged.
  const [reportedMaterialRegions, setReportedMaterialRegions] =
    useState<MaterialRegionMap>({});
  const materialRegionsChanged = useCallback((regions: MaterialRegionMap) => {
    const next = regions ?? {};
    setReportedMaterialRegions((current) =>
      sameMaterialRegions(current, next) ? current : next,
    );
  }, []);
  // Scope the report to the live document and selection instead of clearing
  // it in an effect: a clearing effect could run after the renderer's own
  // initial report and wipe valid availability. Entries for items that are
  // gone (project switched, undone) or no longer selected can never enable
  // editing slots that are not on screen.
  const materialRegions = useMemo(() => {
    const selected = new Set(editor.selectedIds);
    if (!selected.size) return {};
    const present = new Set(allItems(editor.project).map((i) => i.id));
    const scoped: Record<string, readonly MaterialRegion[]> = {};
    for (const [id, regions] of Object.entries(reportedMaterialRegions)) {
      if (selected.has(id) && present.has(id) && regions?.length)
        scoped[id] = regions;
    }
    return scoped;
  }, [reportedMaterialRegions, editor.selectedIds, editor.project]);
  useEffect(() => {
    editor.cancelGesture();
  }, [mode]);
  const [assistantStore] = useState(() => {
    try {
      return createSettings(window.localStorage);
    } catch {
      return createSettings(null);
    }
  });
  const workspaceSize = useWorkspaceSize();
  const workspace = useWorkspace(workspaceSize.bounds, workspaceSize.compact);
  const assistantOpen = workspace.isVisible("assistant");
  const [assistantOpened, setAssistantOpened] = useState(false);
  useEffect(() => {
    if (assistantOpen) setAssistantOpened(true);
  }, [assistantOpen]);
  const chrome = {
    tools: workspace.prefs.chrome.tools && !workspace.focus,
    views: workspace.prefs.chrome.views && !workspace.focus,
  };
  const [revisionDialog, setRevisionDialog] = useState(false);
  const [conceptReviewOpen, setConceptReviewOpen] = useState(false);
  const [reviewReportOpen, setReviewReportOpen] = useState(false);
  const [sceneCapture, setSceneCapture] = useState<SceneCapture | null>(null);
  const sceneCaptureChanged = useCallback((capture: SceneCapture | null) => setSceneCapture(capture), []);
  const [behaviorOpen, setBehaviorOpen] = useState(false);
  const [projectDialog, setProjectDialog] = useState(false),
    [actionError, setActionError] = useState("");
  const [sharedProject, setSharedProject] = useState<Project | null>(null);
  useEffect(() => {
    const consume = () => {
      const fragment = window.location.hash;
      if (!isShareFragment(fragment)) return;
      // Clear immediately so a refresh does not re-trigger the prompt.
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
      decodeShareFragment(fragment)
        .then((p) => setSharedProject(p))
        .catch((e) =>
          setActionError(
            e instanceof Error
              ? e.message
              : "This share link could not be read.",
          ),
        );
    };
    // Fresh loads run consume directly; pasting a link into the same tab
    // arrives as a hashchange instead of a remount.
    consume();
    window.addEventListener("hashchange", consume);
    return () => window.removeEventListener("hashchange", consume);
  }, []);
  function refreshModels() {
    void loadModels().catch(() => {
      setActionError(
        "Uploaded-model metadata could not be refreshed. Your current project is still here; export a backup before reloading.",
      );
    });
  }
  async function uploadModel(file: File, kind: CustomModelKind, name: string) {
    const bytes = await file.arrayBuffer();
    const { renderModelPreview } = await import("./spatial/customModels");
    const preview = await renderModelPreview(bytes, kind);
    const meta = await modelRepository.save({
      name,
      kind,
      bytes,
      ...(preview ? { preview } : {}),
    });
    registerModel(meta);
    setCustomModels((models) => [meta, ...models]);
  }
  async function deleteModel(id: string) {
    try {
      await modelRepository.remove(id);
    } catch {
      setActionError(
        "Could not delete the uploaded model. It remains available on this device; try again when storage is working.",
      );
      return;
    }
    forgetModel(id);
    setCustomModels((models) => models.filter((m) => m.id !== id));
  }
  async function updatePlatformMounts(modelId: string, mounts: MountPoint[]) {
    try {
      const meta = await modelRepository.updateMounts(modelId, mounts);
      if (meta) registerModel(meta);
    } catch {
      setActionError("The mount layout could not be saved on this device.");
    }
    refreshModels();
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        isTypingTarget(e.target) ||
        (e.target instanceof Element && e.target.closest("[role=dialog]"))
      )
        return;
      const command = e.metaKey || e.ctrlKey;
      if (command && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? editor.redo() : editor.undo();
        return;
      }
      if (command && e.key.toLowerCase() === "y") {
        e.preventDefault();
        editor.redo();
        return;
      }
      if (e.key === "Escape") {
        return;
      }
      if (editor.isGesturing) return;
      // While a robot body part is selected, nudging, duplicating and
      // grouping stay inert; removal flows on to explain whole-asset
      // selection instead of silently deleting a posed robot.
      if (
        editor.partSelection &&
        (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) ||
          (command && ["d", "g"].includes(e.key.toLowerCase())) ||
          e.key.toLowerCase() === "m")
      ) {
        e.preventDefault();
        return;
      }

      const item = allItems(editor.project).find(
        (i) => i.id === editor.selection,
      );
      // M mounts the selected free part onto the first compatible free mount.
      if (
        e.key.toLowerCase() === "m" &&
        item?.kind === "component" &&
        !item.mount
      ) {
        e.preventDefault();
        const hosts = [
          ...(editor.project.vehicle ? [editor.project.vehicle] : []),
          ...editor.project.items.filter(
            (i): i is typeof item => i.kind === "component",
          ),
        ];
        const target = hosts
          .flatMap((host) =>
            findCompatibleMounts(editor.project, host.id, item.asset).map(
              (mount) => ({ host, mount }),
            ),
          )
          .at(0);
        if (target) {
          editor.dispatch({
            type: "mount",
            id: item.id,
            hostId: target.host.id,
            mountId: target.mount.id,
          });
        } else {
          setActionError(
            `No free mount on this concept accepts ${
              item.label || "the selected part"
            }.`,
          );
        }
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && editor.selection) {
        e.preventDefault();
        // One shared removal path: locked objects are kept with feedback,
        // selection reconciles immediately, and every path lands in one undo.
        editor.removeSelection();
        return;
      }
      if (command && e.key.toLowerCase() === "g") {
        e.preventDefault();
        editor.dispatch(
          e.shiftKey
            ? { type: "ungroup", ids: editor.selectedIds }
            : {
                type: "group",
                ids: editor.selectedIds,
                name: "Component group",
              },
        );
        return;
      }
      if (command && e.key.toLowerCase() === "d") {
        e.preventDefault();
        editor.dispatch({ type: "duplicateMany", ids: editor.selectedIds });
        return;
      }
      if (mode === "3d") return;
      if (
        item &&
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
      ) {
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1;
        editor.dispatch({
          type: "moveMany",
          ids: editor.selectedIds,
          dx: e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0,
          dy: e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0,
        });
        return;
      }
      if (command || e.altKey) return;
      const tools = { v: "select", h: "pan", c: "connect", n: "note" } as const;
      const tool = tools[e.key.toLowerCase() as keyof typeof tools];
      if (tool) editor.setTool(tool);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [editor, mode]);
  function add(asset: ComponentAsset, customModelId?: string) {
    // A live preview owns the document; adding under it would be dropped by
    // dispatch and the new selection would point at nothing.
    if (editor.isGesturing) return;
    const rect = document
        .querySelector(".drawing-surface")
        ?.getBoundingClientRect(),
      p = screenToWorld(
        { x: (rect?.width || 1000) / 2, y: (rect?.height || 700) / 2 },
        editor.viewport,
      ),
      item = makeComponent(asset, p, customModelId);
    if (mode === "3d")
      item.pose3d = { ...poseFor(item, editor.project), x: 0, z: 0 };
    if (!editor.dispatch({ type: "add", item })) return;
    editor.setSelection(item.id);
    workspace.dismissCompact("library");
    if (asset === "custom") return;
    const host =
      mode === "2d"
        ? hostNear(editor.project, p, asset)
        : hostWithFreeMount(editor.project, asset);
    if (host) editor.setMountPrompt({ itemId: item.id, hostId: host });
  }
  return (
    <div
      className={`app-shell mode-${mode} ${workspace.focus ? "focus-canvas" : ""}`}
    >
      <TopBar
        hidden={workspace.focus}
        panelAction={<PanelsMenu workspace={workspace} />}
        editor={editor}
        saveStatus={projects.status}
        modeAction={
          <div className="mode-switch" aria-label="Workspace mode">
            {(["2d", "3d"] as const).map((m) => (
              <button
                key={m}
                aria-pressed={mode === m}
                aria-label={`Open ${m.toUpperCase()} workspace`}
                className={mode === m ? "active" : ""}
                onClick={() => {
                  editor.cancelGesture();
                  if (m === "3d") editor.dispatch({ type: "initialize3d" });
                  editor.setTool("select");
                  setMode(m);
                }}
              >
                {m.toUpperCase()}
              </button>
            ))}
          </div>
        }
        projectAction={
          <button
            className="workspace-button"
            aria-label="Open projects"
            onClick={() => {
              void projects.flush();
              void projects.refresh();
              setProjectDialog(true);
            }}
          >
            <FolderOpen size={16} />
            <span>Projects</span>
          </button>
        }
        actions={
          <>
            <button
              className="revision-action workflow-action"
              aria-label="Behavior models"
              title="Executable behavior models"
              disabled={editor.isGesturing}
              onClick={() => setBehaviorOpen(true)}
            >
              <ClipboardList size={16} />
              <span>Behavior</span>
            </button>
            <button
              className="revision-action workflow-action"
              aria-label="Concept brief"
              title="Concept brief"
              disabled={editor.isGesturing}
              onClick={() => setConceptReviewOpen(true)}
            >
              <FileText size={16} />
              <span>Brief</span>
            </button>
            <button
              className="revision-action workflow-action"
              aria-label="Engineering review"
              title="Engineering review"
              disabled={editor.isGesturing}
              onClick={() => setReviewReportOpen(true)}
            >
              <ClipboardList size={16} />
              <span>Review</span>
            </button>
            <ExportMenu
              project={editor.committedProject}
              onError={setActionError}
              bundleStore={modelRepository}
            />
          </>
        }
        tools={
          <>
            <button
              className="revision-action"
              aria-label="AI assistant"
              title="Assistant"
              aria-expanded={assistantOpen}
              onClick={() => workspace.toggle("assistant")}
            >
              <Sparkles size={16} />
              <span>Assistant</span>
            </button>
            <button
              className="revision-action"
              aria-label="Revisions"
              title="Named revisions"
              disabled={editor.isGesturing}
              onClick={() => setRevisionDialog(true)}
            >
              <History size={16} />
              <span>Revisions</span>
            </button>
          </>
        }
        onLibrary={() => workspace.toggle("library")}
        onInspector={() => workspace.toggle("properties")}
      />
      {(actionError || (projects.error && !recovery.blocked)) && (
        <div className="error-banner" role="alert">
          <span>{actionError || projects.error}</span>
          {projects.error && !recovery.blocked && (
            <button
              aria-label="Download JSON backup"
              onClick={async () => {
                try {
                  // Lazy on purpose: export.tsx pulls react-dom/server and
                  // the export renderer into a separate chunk, loaded only
                  // when a download is requested.
                  const { downloadJson } = await import("./export/export");
                  downloadJson(editor.project);
                } catch {
                  setActionError(
                    "Download could not start. Try exporting again.",
                  );
                }
              }}
            >
              <Download size={17} />
            </button>
          )}
          {actionError && (
            <button
              aria-label="Dismiss error"
              onClick={() => setActionError("")}
            >
              <X size={17} />
            </button>
          )}
        </div>
      )}
      {/* While preservation is blocked the recovery banner replaces the
          generic save-error banner: same message, plus retry and the raw
          unreadable original. */}
      {recovery.blocked && (
        <div className="error-banner" role="alert">
          <span>{recovery.message}</span>
          <button onClick={() => void recovery.retry()}>
            Retry preservation
          </button>
          <button
            aria-label="Download unreadable original"
            onClick={() => void recovery.download()}
          >
            <Download size={17} />
          </button>
        </div>
      )}
      {projectDialog && (
        <ProjectDialog
          projects={projects}
          active={editor.project.id}
          modelStore={{ repository: modelRepository, refresh: refreshModels }}
          onClose={() => setProjectDialog(false)}
        />
      )}
      {sharedProject && (
        <Dialog title="Shared concept" onClose={() => setSharedProject(null)}>
          <div className="summary-body">
            <p className="summary-intro">
              “{sharedProject.name}” ·{" "}
              {sharedProject.items.filter((i) => i.kind === "component").length}{" "}
              components · {sharedProject.connections.length} connections. Open
              it as a new concept on this device. Uploaded models don't travel
              in links — import a concept bundle for those.
            </p>
            <div className="summary-actions">
              <button onClick={() => setSharedProject(null)}>Not now</button>
              <button
                className="primary-button"
                onClick={async () => {
                  try {
                    const clone = parseImport(JSON.stringify(sharedProject));
                    if (await projects.open(clone)) setSharedProject(null);
                    else
                      setActionError(
                        "The shared concept could not be saved on this device.",
                      );
                  } catch (e) {
                    setActionError(
                      e instanceof Error
                        ? e.message
                        : "The shared concept could not be read.",
                    );
                  }
                }}
              >
                Open concept
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {revisionDialog && (
        <RevisionDialog
          key={editor.committedProject.id}
          editor={editor}
          repository={revisionRepository}
          onClose={() => setRevisionDialog(false)}
        />
      )}
      {behaviorOpen && (
        <BehaviorDialog
          key={editor.project.id}
          editor={editor}
          onClose={() => setBehaviorOpen(false)}
        />
      )}
      {conceptReviewOpen && (
        <Suspense
          fallback={
            <span className="sr-only" role="status">
              Opening concept brief…
            </span>
          }
        >
          <ConceptReviewDialog
            key={editor.project.id}
            editor={editor}
            onClose={() => setConceptReviewOpen(false)}
            onPreviewReport={() => {
              setConceptReviewOpen(false);
              setReviewReportOpen(true);
            }}
          />
        </Suspense>
      )}
      {reviewReportOpen && (
        <Suspense
          fallback={
            <span className="sr-only" role="status">
              Opening engineering review…
            </span>
          }
        >
          <ReviewReportDialog
            key={editor.project.id}
            project={editor.committedProject}
            revisionRepository={revisionRepository}
            capture3d={
              mode === "3d" && poseAvailability.enabled && !editor.isGesturing &&
              sceneCapture?.projectId === editor.committedProject.id
                ? () => sceneCapture.capture(editor.committedProject)
                : undefined
            }
            onMetadataChange={(metadata) => {
              const current = latestEditor.current;
              const project = current.committedProject;
              if (project.id !== editor.committedProject.id || current.isGesturing) return false;
              const saved = current.dispatch({
                type: "setReview",
                projectId: project.id,
                expectedReview: JSON.stringify(project.review ?? null),
                review: { ...(project.review ?? emptyReview()), report: metadata },
              });
              return saved?.review?.report?.author === metadata.author &&
                saved.review.report.recipient === metadata.recipient;
            }}
            onClose={() => setReviewReportOpen(false)}
            onBack={() => {
              setReviewReportOpen(false);
              setConceptReviewOpen(true);
            }}
          />
        </Suspense>
      )}
      <main className="workspace-canvas-layout">
        {mode === "2d" ? (
          <Canvas
            editor={editor}
            chrome={chrome}
            onOpenLibrary={() => workspace.show("library")}
          />
        ) : (
          <SpatialBoundary onExit={() => setMode("2d")}>
            <Suspense
              fallback={
                <div className="spatial-loading">Opening 3D workspace…</div>
              }
            >
              <SpatialCanvas
                onPoseAvailabilityChange={poseAvailabilityChanged}
                onMaterialRegionsChange={materialRegionsChanged}
                onReportCaptureReady={sceneCaptureChanged}
                editor={editor}
                chrome={chrome}
                onExit={() => setMode("2d")}
              />
            </Suspense>
          </SpatialBoundary>
        )}
        <div
          ref={workspaceSize.ref}
          className="workspace-panel-layer"
          style={{ top: chrome.views ? 58 : 0 }}
        >
          <WorkspacePanels
            poseEnabled={mode === "2d" || poseAvailability.enabled}
            materialRegions={materialRegions}
            disabledReason={poseAvailability.reason}
            workspace={workspace}
            editor={editor}
            mode={mode}
            onPlatformMounts={updatePlatformMounts}
            library={{
              style: editor.project.visualStyle ?? "realistic",
              onAdd: add,
              vehicle: editor.project.vehicle?.asset,
              vehicleModelId: editor.project.vehicle?.customModelId,
              customModels,
              onUploadModel: uploadModel,
              onDeleteModel: deleteModel,
              onModelsChange: refreshModels,
              onVehicle: (asset, customModelId) => {
                editor.dispatch({
                  type: "setVehicle",
                  asset,
                  view: editor.project.vehicle?.view ?? "top",
                  ...(asset === "custom" && customModelId
                    ? { customModelId }
                    : {}),
                });
                workspace.dismissCompact("library");
              },
            }}
          />
          {(assistantOpen || assistantOpened) && (
            <FloatingPanel
              id="assistant"
              title="Assistant"
              icon={<Sparkles size={16} />}
              rect={workspace.rect("assistant")}
              bounds={workspace.bounds}
              snapTargets={workspace.snapTargets("assistant")}
              visible={assistantOpen}
              collapsed={workspace.prefs.panels.assistant.collapsed}
              zIndex={workspace.zIndex("assistant")}
              onRectChange={(rect) => workspace.setRect("assistant", rect)}
              onCollapse={() => workspace.collapse("assistant")}
              onBringForward={() => workspace.bringForward("assistant")}
              onHide={() => {
                workspace.hide("assistant");
                focusPanelsControl();
              }}
            >
              <Suspense
                fallback={
                  <span className="sr-only" role="status">
                    Opening assistant…
                  </span>
                }
              >
                <AssistantPanel
                  key={editor.committedProject.id}
                  editor={editor}
                  store={assistantStore}
                  embedded
                  visible={
                    assistantOpen && !workspace.prefs.panels.assistant.collapsed
                  }
                  onClose={() => {
                    workspace.hide("assistant");
                    focusPanelsControl();
                  }}
                />
              </Suspense>
            </FloatingPanel>
          )}
        </div>
        {workspace.focus && (
          <button
            className="restore-workspace"
            autoFocus
            onClick={() => {
              workspace.setFocus(false);
              requestAnimationFrame(focusPanelsControl);
            }}
          >
            Restore workspace
          </button>
        )}
      </main>
      <footer
        className="status-bar"
        hidden={workspace.focus || !workspace.prefs.chrome.statusBar}
      >
        <span>
          <i /> Mobility concept studio
        </span>
        <span>
          {editor.project.connections.length} connections
          <span className="status-separator" />
          Illustrative layout
        </span>
        <span>{projects.status}</span>
      </footer>
    </div>
  );
}
