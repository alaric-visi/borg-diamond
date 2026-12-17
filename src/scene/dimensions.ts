// ---------- vessel dimensions (one unit ≈ 1 m; Y is the spindle axis, X the spar, Z faces the viewer) ----------

export type Vec2 = readonly [number, number];
export type BlockMaterial = "metal" | "hull" | "dark";

export const CORE = { r: 4.3 } as const;

/** Spindle profile as [radius, height] pairs, from the core outward. */
export const SPINDLE: readonly Vec2[] = [
  [2.3, 3.6], [2.4, 7.4], [3.4, 7.8], [3.4, 8.9], [3.0, 9.3], [6.8, 15.0], [7.0, 16.2], [6.0, 17.4], [5.2, 19.5],
  [4.8, 22.6], [3.6, 23.6], [.001, 23.6],
];

export const SPAR = { r: 1.1, half: 22, tip: -24.2 } as const;

/** Blocks along the spar: [x, length, height, depth, material]. */
export const SPAR_BLOCKS: readonly (readonly [x: number, len: number, h: number, d: number, mat: BlockMaterial])[] = [
  [-20.2, 1.6, 1.9, 1.9, "metal"], [-17.6, 2.6, 2.2, 2.2, "hull"], [-14.8, 2.4, 2.4, 2.6, "hull"],
  [-7.2, 2.2, 2.6, 2.4, "metal"], [-5.6, .6, 3.2, 3.2, "dark"], [5.6, .6, 3.2, 3.2, "dark"],
  [9.4, 6.4, 2.4, 2.6, "hull"], [14.4, 1.2, 3.0, 3.0, "dark"], [16.6, 3.2, 2.2, 2.2, "metal"], [19.6, 1.4, 2.8, 2.8, "hull"],
];

export const HEX = { x: -10.5, r: 2.4, face: 1.7, depth: 2.8 } as const;

/** One quadrant plate of the diamond frame, drawn in the +X +Y quadrant and mirrored for the other three. */
export const QUAD: {
  readonly outer: readonly Vec2[];
  readonly hole: readonly Vec2[];
  readonly back: readonly Vec2[];
  readonly t: number;
  readonly rim: { readonly a: Vec2; readonly b: Vec2; readonly w: number; readonly t: number };
} = {
  outer: [[6.2, 1.5], [21.2, 1.5], [21.4, 2.2], [6.4, 19.2], [4.6, 19.2], [4.6, 15.5], [7.4, 12.6], [6.2, 7.5]],
  hole: [[9.4, 3.6], [16.6, 3.6], [17.0, 4.6], [11.6, 10.6], [9.8, 10.6], [8.8, 6.4]],
  back: [[9.0, 3.3], [13.4, 3.3], [9.4, 8.6]],
  t: 2.2,
  rim: { a: [22.6, .6], b: [3.6, 21.8], w: 2.0, t: 3.4 },
};

export const GIRDER: { readonly pts: readonly Vec2[]; readonly z: number } = {
  pts: [[-4.2, 23], [-9, 12], [-10, 2], [-9, -12], [-4.2, -23]],
  z: 2.8,
};

/** How far each quadrant plate slides out during the unfold. */
export const UNFOLD = 3.6;
