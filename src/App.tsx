import { useEffect, useState } from "react";
import { makeComponent } from "./model/projects";
import type { ComponentAsset } from "./model/types";
import { useEditor, isTypingTarget } from "./editor/useEditor";
import { allItems } from "./editor/commands";
import { screenToWorld } from "./editor/geometry";
import { TopBar } from "./components/TopBar";
import { Library } from "./components/Library";
import { Inspector } from "./components/Inspector";
import { Canvas } from "./canvas/Canvas";
import { FolderOpen, X, Download } from "lucide-react";
import { browserRepository, initialProject } from "./storage/repository";
import { useProjects } from "./storage/useProjects";
import { ProjectDialog } from "./components/ProjectDialog";
import { ExportMenu } from "./components/ExportMenu";
export default function App() {
  const [repository] = useState(browserRepository),
    [initial] = useState(() => initialProject(repository)),
    editor = useEditor(initial),
    projects = useProjects(editor, repository);
  const [projectDialog, setProjectDialog] = useState(false),
    [actionError, setActionError] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false),
    [inspectorOpen, setInspectorOpen] = useState(false);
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
        setLibraryOpen(false);
        setInspectorOpen(false);
        return;
      }
      if (editor.isGesturing) return;
      const item = allItems(editor.project).find(
        (i) => i.id === editor.selection,
      );
      if ((e.key === "Delete" || e.key === "Backspace") && editor.selection) {
        e.preventDefault();
        editor.dispatch({ type: "delete", id: editor.selection });
        return;
      }
      if (
        item &&
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
      ) {
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1;
        editor.dispatch({
          type: "patch",
          id: item.id,
          patch: {
            x:
              item.x +
              (e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0),
            y:
              item.y +
              (e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0),
          },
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
  }, [editor]);
  function add(asset: ComponentAsset) {
    const rect = document
        .querySelector(".drawing-surface")
        ?.getBoundingClientRect(),
      p = screenToWorld(
        { x: (rect?.width || 1000) / 2, y: (rect?.height || 700) / 2 },
        editor.viewport,
      ),
      item = makeComponent(asset, p);
    editor.dispatch({ type: "add", item });
    editor.setSelection(item.id);
    setLibraryOpen(false);
  }
  return (
    <div className="app-shell">
      <TopBar
        editor={editor}
        saveStatus={projects.status}
        projectAction={
          <button
            className="workspace-button"
            aria-label="Open projects"
            onClick={() => {
              projects.flush();
              projects.refresh();
              setProjectDialog(true);
            }}
          >
            <FolderOpen size={15} />
            <span>Projects</span>
          </button>
        }
        actions={
          <ExportMenu project={editor.project} onError={setActionError} />
        }
        onLibrary={() => setLibraryOpen((v) => !v)}
        onInspector={() => setInspectorOpen((v) => !v)}
      />
      {(actionError || projects.error) && (
        <div className="error-banner" role="alert">
          <span>{actionError || projects.error}</span>
          {projects.error && (
            <button
              aria-label="Download JSON backup"
              onClick={async () => {
                try {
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
      {projectDialog && (
        <ProjectDialog
          projects={projects}
          active={editor.project.id}
          onClose={() => setProjectDialog(false)}
        />
      )}
      <main
        className={`editor-layout ${libraryOpen ? "library-open" : ""} ${inspectorOpen ? "inspector-open" : ""}`}
      >
        {(libraryOpen || inspectorOpen) && (
          <button
            className="drawer-scrim"
            aria-label="Close panel"
            onClick={() => {
              setLibraryOpen(false);
              setInspectorOpen(false);
            }}
          />
        )}
        <Library
          onAdd={add}
          vehicle={editor.project.vehicle?.asset}
          onVehicle={(asset) => {
            editor.dispatch({
              type: "setVehicle",
              asset,
              view: editor.project.vehicle?.view ?? "top",
            });
            setLibraryOpen(false);
          }}
          close={() => setLibraryOpen(false)}
        />
        <Canvas editor={editor} />
        <Inspector editor={editor} close={() => setInspectorOpen(false)} />
      </main>
      <footer className="status-bar">
        <span>
          <i /> Mobility concept studio
        </span>
        <span>
          {editor.project.connections.length} connections
          <span className="status-separator" />
          Illustrative layout
        </span>
        <span aria-live="polite">{projects.status}</span>
      </footer>
    </div>
  );
}
