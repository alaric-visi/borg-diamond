import * as THREE from "three";
import type { PanelMaps } from "../textures";
import { green } from "./green";
import { lampMaterial, reactorMaterial } from "./energy";

export type Materials = ReturnType<typeof createMaterials>;

export function createMaterials({ map, normalMap, orm, emissiveMap }: PanelMaps) {
  // The occlusion, roughness and metalness maps carry the variation, so the factors here only trim them.
  const surface = { map, normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm, flatShading: true } as const;
  const std = (color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, ...surface, ...o });
  return {
    hull: std("#c3ccc8", { roughness: 1, metalness: .5, envMapIntensity: 1, emissiveMap, emissive: "#ffffff" }),
    metal: std("#eef3f5", { roughness: 1, metalness: .72, envMapIntensity: 1.05, emissiveMap, emissive: "#ffffff" }),
    dark: std("#59615f", { roughness: 1, metalness: .55, envMapIntensity: .9 }),
    orange: new THREE.MeshStandardMaterial({ color: "#b86a2a", roughness: .5, metalness: .6, emissive: "#ff7a1a", emissiveIntensity: .25, flatShading: true }),
    /** Light strips on the hull. */
    green: new THREE.MeshBasicMaterial({ color: green() }),
    /** Coils around the spindle necks and the gun. */
    coil: new THREE.MeshBasicMaterial({ color: green() }),
    hex: new THREE.MeshBasicMaterial({ color: green() }),
    lamps: lampMaterial(),
    reactor: reactorMaterial(),
    lattice: new THREE.LineBasicMaterial({ color: "#cfe0ff" }),
    node: new THREE.MeshBasicMaterial({ color: "#cfe0ff" }),
  };
}
