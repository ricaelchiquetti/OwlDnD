// Map image pixels <-> scene coordinates (position, scale, rotation, grid dpi and grid offset of the map item).
export function mapTransform(item, sceneDpi) {
  const k = sceneDpi / item.grid.dpi;
  const radians = (item.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  const { offset } = item.grid;
  return {
    toScene: ({ x, y }) => {
      const [lx, ly] = [(x - offset.x) * k * item.scale.x, (y - offset.y) * k * item.scale.y];
      return { x: item.position.x + lx * cos - ly * sin, y: item.position.y + lx * sin + ly * cos };
    },
    toImage: (point) => {
      const [dx, dy] = [point.x - item.position.x, point.y - item.position.y];
      const [lx, ly] = [dx * cos + dy * sin, -dx * sin + dy * cos];
      return { x: lx / (k * item.scale.x) + offset.x, y: ly / (k * item.scale.y) + offset.y };
    },
  };
}
