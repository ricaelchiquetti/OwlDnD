// Skia shader of the grey disc (Darkvision): opaque grey with a soft edge, blended with SATURATION so the map under it keeps its
// brightness and loses its colour. `size` is the disc's width and height in scene pixels.
export const GREY_DISC_SKSL = `
uniform float2 size;
half4 main(float2 coord) {
  float d = distance(coord, size * 0.5) / (size.x * 0.5);
  half a = half(1.0 - smoothstep(0.9, 1.0, d));
  return half4(0.5 * a, 0.5 * a, 0.5 * a, a);
}`;
export const GREY_BLEND_MODE = "SATURATION";
