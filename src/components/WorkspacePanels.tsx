import type { ComponentProps } from "react";
import { Box, SlidersHorizontal, ListChecks, Layers } from "lucide-react";
import type { Editor } from "../editor/useEditor";
import type { MountPoint } from "../assets/interactions";
import type { MaterialRegionMap } from "../model/materials";
import type { WorkspaceController } from "../workspace/useWorkspace";
import type { PanelId } from "../workspace/panels";
import { Library } from "./Library";
import { Inspector } from "./Inspector";
import { ChecksPanel } from "./ChecksPanel";
import { ItemList } from "./ItemList";
import { FloatingPanel } from "./FloatingPanel";
import { focusPanelsControl, PANEL_TITLES } from "./PanelsMenu";

type LibraryProps = Omit<
  ComponentProps<typeof Library>,
  "close" | "embedded" | "editor"
>;
export function WorkspacePanels({
  workspace,
  editor,
  mode,
  library,
  materialRegions,
  onPlatformMounts,
  poseEnabled = true,
  disabledReason,
}: {
  workspace: WorkspaceController;
  editor: Editor;
  mode: "2d" | "3d";
  materialRegions?: MaterialRegionMap;
  poseEnabled?: boolean;
  disabledReason?: string;
  library: LibraryProps;
  onPlatformMounts: (modelId: string, mounts: MountPoint[]) => void;
}) {
  const hide = (id: PanelId) => {
    workspace.hide(id);
    focusPanelsControl();
  };
  const panels = [
    {
      id: "library" as const,
      icon: <Box size={16} />,
      content: (
        <Library
          {...library}
          editor={editor}
          embedded
          close={() => hide("library")}
        />
      ),
    },
    {
      id: "properties" as const,
      icon: <SlidersHorizontal size={16} />,
      content: (
        <Inspector
          editor={editor}
          poseEnabled={poseEnabled}
          disabledReason={disabledReason}
          mode={mode}
          materialRegions={materialRegions}
          close={() => hide("properties")}
          embedded
          onPlatformMounts={onPlatformMounts}
        />
      ),
    },
    {
      id: "checks" as const,
      icon: <ListChecks size={16} />,
      content: <ChecksPanel editor={editor} />,
    },
    {
      id: "items" as const,
      icon: <Layers size={16} />,
      content: <ItemList editor={editor} embedded />,
    },
  ];
  return (
    <>
      {panels.map(({ id, icon, content }) => (
        <FloatingPanel
          key={id}
          id={id}
          title={PANEL_TITLES[id]}
          icon={icon}
          visible={workspace.isVisible(id)}
          collapsed={workspace.prefs.panels[id].collapsed}
          rect={workspace.rect(id)}
          bounds={workspace.bounds}
          snapTargets={workspace.snapTargets(id)}
          zIndex={workspace.zIndex(id)}
          onRectChange={(rect) => workspace.setRect(id, rect)}
          onCollapse={() => workspace.collapse(id)}
          onHide={() => hide(id)}
          onBringForward={() => workspace.bringForward(id)}
        >
          {content}
        </FloatingPanel>
      ))}
    </>
  );
}
