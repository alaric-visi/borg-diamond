import * as THREE from "three";

/** The vessel's signature green, as linear RGB. */
const GREEN = [.42, 1, .16] as const;

/** The same colour as a GLSL expression. */
export const GREEN_GLSL = `vec3(${GREEN.map(v => v.toFixed(2)).join()})`;

export const green = (): THREE.Color => new THREE.Color(...GREEN);

/** Sets a light's colour to the signature green at brightness `k`. */
export const setGreen = (m: { color: THREE.Color }, k: number): void => { m.color.setRGB(GREEN[0] * k, GREEN[1] * k, GREEN[2] * k); };
