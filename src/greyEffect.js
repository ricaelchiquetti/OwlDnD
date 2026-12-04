// Skia shader of the grey disc (Darkvision): grey with a soft edge, blended with SATURATION so the map under it keeps its brightness
// and loses its colour. `size` is the disc's width and height in scene pixels. Each holeN is (x, y, radius) in the disc's own pixels:
// inside half the radius the colour stays, and it fades back to grey out to the radius. A radius of 0 is no hole.
export const MAX_HOLES = 8;
const HOLE_INNER_SHARE = 0.5; // the presets all have bright = dim / 2

const holeUniforms = Array.from({ length: MAX_HOLES }, (_, i) => `uniform float3 hole${i};`).join("\n");
const holeCalls = Array.from({ length: MAX_HOLES }, (_, i) => `cover = max(cover, coverAt(hole${i}, coord));`).join("\n  ");

export const GREY_DISC_SKSL = `
uniform float2 size;
${holeUniforms}
float coverAt(float3 hole, float2 coord) {
  if (hole.z <= 0.0) return 0.0;
  return 1.0 - smoothstep(${HOLE_INNER_SHARE}, 1.0, distance(coord, hole.xy) / hole.z);
}
half4 main(float2 coord) {
  float d = distance(coord, size * 0.5) / (size.x * 0.5);
  float cover = 0.0;
  ${holeCalls}
  half a = half((1.0 - smoothstep(0.9, 1.0, d)) * (1.0 - cover));
  return half4(0.5 * a, 0.5 * a, 0.5 * a, a);
}`;
export const GREY_BLEND_MODE = "SATURATION";

// The uniforms of one disc: its size and its holes, padded with empty ones.
export function greyUniforms({ width, height, holes }) {
  const filled = holes.map(({ x, y, radius }) => ({ x, y, z: radius }));
  const empty = Array.from({ length: MAX_HOLES - filled.length }, () => ({ x: 0, y: 0, z: 0 }));
  return [{ name: "size", value: { x: width, y: height } }, ...[...filled, ...empty].map((value, i) => ({ name: `hole${i}`, value }))];
}

// What changes on an existing disc. Only fields an Effect item has: the host refuses an update that carries anything else (`holes`).
export const greyChanges = (descriptor) => ({
  position: descriptor.position, attachedTo: descriptor.attachedTo, width: descriptor.width, height: descriptor.height, uniforms: greyUniforms(descriptor),
});
