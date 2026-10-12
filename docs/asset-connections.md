# Connecting assets

In the 2D workspace, hover over or select an asset to reveal its labeled ports. Inputs appear on the left of the asset, outputs and bidirectional ports on the right; these anchors follow the asset’s rotation.

Drag a port onto a port on another asset. A live wire follows the pointer, matching connection kinds are highlighted, and the target grows when you reach it. Release to create and select the connection. Dragging from an input toward an output still records the output as the source. Alternatively, choose two ports with taps, or focus each port and press Enter or Space. Escape cancels. Dropping a dragged wire onto empty space or a floating panel also cancels.

While choosing a target with taps or the keyboard, hold Space and drag the canvas, or use the middle mouse button, to reach another asset. Tiny assets keep their port controls separated at low zoom; short leaders connect those controls to the physical wire anchors.

The connection kind comes from the ports. Vizio only fills a medium automatically when both ports declare exactly one shared medium. Generic or incomplete capabilities leave the medium unspecified; choose a known medium in Properties when the hardware specifications support it. Direction and medium findings remain in Checks. A matching connection kind does not establish electrical compatibility.

Select a wire to reveal its two endpoint handles. Drag either handle onto another port of the same kind, or focus the handle and press Enter/Space, then choose the replacement port. Reconnection preserves the wire’s ID, label, medium and requirement links. Existing links without named ports also support reconnection.

Separate kinds, port pairs and mediums can connect the same assets. An exact duplicate is not created; drawing it again selects the existing wire. Self-connections and missing assets are rejected. Each completed connection or reconnection is one undo step; cancelled previews never enter the saved project.

The Connect components tool (C) retains the original two-component click workflow, including generic links for assets without declared ports. Change their kind, medium, ports, label and arrow in Properties.

Smooth routes and separated parallel links update as assets move, resize or rotate. Canvas hit targets, endpoint handles and 2D SVG/PNG/review drawings use the same route. Port controls and wire previews are omitted from exports. Existing saved projects and bundles use the same project schema. The 3D workspace displays the shared connections; port editing takes place in 2D.

The interaction follows [Schematica](https://github.com/HenryCooper86/Schematica/tree/5ebbeb099da51e22eb2a6b0069df2417ebf1350f). Vizio keeps its own asset definitions and advisory checks.
