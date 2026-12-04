// A rectangle dragged on the map with Owlbear's interaction API, the fast path its own drawing tools use (no round trip per move).
import OBR, { buildCurve } from "@owlbear-rodeo/sdk";

export const corners = (a, b) => [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }];

export const outline = (points, color, metadata) =>
  buildCurve().points(points).closed(true).tension(0).fillOpacity(0).strokeColor(color).strokeWidth(4).layer("DRAWING").disableHit(true).metadata(metadata).build();

// Handlers for OBR.tool.createMode: `onStart()` runs when the drag begins, `onDone(from, to)` when it ends (both scene points).
export function rectangleDrag({ color, metadata = {}, guarded, onStart, onDone }) {
  let drag = null;
  return {
    onToolDragStart: guarded(async (_context, event) => {
      const start = event.pointerPosition;
      await onStart?.();
      const [update, stop] = await OBR.interaction.startItemInteraction(outline(corners(start, start), color, metadata));
      drag = { start, update, stop };
    }),
    onToolDragMove: (_context, event) =>
      drag?.update((draft) => {
        draft.points = corners(drag.start, event.pointerPosition);
      }),
    onToolDragEnd: guarded(async (_context, event) => {
      const current = drag;
      drag = null;
      if (!current) return;
      current.stop();
      await onDone(current.start, event.pointerPosition);
    }),
    onToolDragCancel: () => {
      drag?.stop();
      drag = null;
    },
  };
}
