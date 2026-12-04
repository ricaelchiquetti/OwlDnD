import { describe, it, expect } from "vitest";
import { MAX_HOLES, greyUniforms, greyChanges } from "./greyEffect.js";

const descriptor = { id: "g", type: "EFFECT", position: { x: 1, y: 2 }, attachedTo: "t", width: 100, height: 100, holes: [{ x: 5, y: 6, radius: 7 }] };

describe("greyUniforms", () => {
  it("passes the size and pads the holes with empty ones", () => {
    const uniforms = greyUniforms(descriptor);
    expect(uniforms).toHaveLength(1 + MAX_HOLES);
    expect(uniforms[0]).toEqual({ name: "size", value: { x: 100, y: 100 } });
    expect(uniforms[1]).toEqual({ name: "hole0", value: { x: 5, y: 6, z: 7 } });
    expect(uniforms[2].value).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe("greyChanges", () => {
  it("has only what an Effect item owns: the host refuses unknown fields such as the holes list", () => {
    const changes = greyChanges(descriptor);
    expect(Object.keys(changes).sort()).toEqual(["attachedTo", "height", "position", "uniforms", "width"]);
    expect(changes.uniforms).toEqual(greyUniforms(descriptor));
  });
});
