import * as THREE from "three";
import { clamp01, phase, rng } from "../core/math";
import type { FrameState } from "../film/state";
import { CORE, GIRDER, HEX, QUAD, SPAR, SPAR_BLOCKS, SPINDLE, type Vec2 } from "./dimensions";
import { centroid, inPoly, panelTextures, triUV } from "./geometry";

/** The vessel's signature green, as linear RGB. */
export const GREEN = [.42, 1, .16] as const;

export interface Ship {
  root: THREE.Group;
  /** Poses every part and drives every light from one frame of state. */
  update(s: FrameState): void;
}

interface Spark {
  d: [number, number, number];
  r: number;
  o: number;
  v: number;
}

export function buildShip(): Ship {
  const T = panelTextures(11);
  const green = (): THREE.Color => new THREE.Color(...GREEN);
  const std = (color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness: .5, metalness: .72, flatShading: true, envMapIntensity: .55, ...o });
  const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const;
  const M = {
    hull: std("#5e6562", { map: T.map, emissiveMap: T.emi, emissive: green(), emissiveIntensity: .8 }),
    metal: std("#c4ccce", { map: T.map, roughness: .44, emissiveMap: T.emi, emissive: green(), emissiveIntensity: .4 }),
    dark: std("#1d2120", { roughness: .55 }),
    orange: std("#b86a2a", { roughness: .5, metalness: .6, emissive: new THREE.Color("#ff7a1a"), emissiveIntensity: .25 }),
    green: new THREE.MeshBasicMaterial({ color: green() }),
    dots: new THREE.MeshBasicMaterial({ color: green() }),
    hex: new THREE.MeshBasicMaterial({ color: green() }),
    tip: new THREE.MeshBasicMaterial({ color: green(), ...additive }),
    lattice: new THREE.LineBasicMaterial({ color: "#cfe0ff", transparent: true }),
    beam: new THREE.MeshBasicMaterial({ color: "#eaffd8", ...additive }),
    glow: new THREE.MeshBasicMaterial({ color: green(), ...additive, side: THREE.DoubleSide }),
    shock: new THREE.MeshBasicMaterial({ color: green(), ...additive, side: THREE.DoubleSide }),
    spark: new THREE.PointsMaterial({ color: green(), size: 3, sizeAttenuation: false, ...additive }),
  };
  const root = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = root, uv = true): THREE.Mesh => {
    const m = new THREE.Mesh(uv ? triUV(geo) : geo, mat);
    parent.add(m);
    return m;
  };
  const R = rng(42);

  // Core: a faceted sphere caged in a pale geodesic web.
  const core = new THREE.Group(); root.add(core);
  add(new THREE.IcosahedronGeometry(CORE.r, 1), M.hull, core);
  const lattice = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(CORE.r * 1.015, 1)), M.lattice);
  core.add(lattice);
  for (const [y, z] of [[1.6, 1], [-1.9, 1], [1.6, -1], [-1.9, -1]]) {
    const port = add(new THREE.TorusGeometry(.62, .2, 8, 16), M.dark, core);
    port.position.set(0, y, z * Math.sqrt(CORE.r * CORE.r - y * y) * 1.01);
  }

  // Spindles: octagonal hourglass halves, flat facet facing the viewer, counter-rotating.
  const spindle = (sign: 1 | -1): THREE.Group => {
    const g = new THREE.Group();
    const prof = (sign > 0 ? SPINDLE : [...SPINDLE].reverse()).map(([r, y]) => new THREE.Vector2(r, y * sign));
    add(new THREE.LatheGeometry(prof, 8, Math.PI / 8), M.hull, g);
    const ap = Math.cos(Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const arm = new THREE.Group(); arm.rotation.y = k * Math.PI / 4; g.add(arm);
      if (k % 2 === 0) add(new THREE.BoxGeometry(2.9, .42, .12), M.green, arm, false).position.set(0, sign * 15.6, 6.9 * ap + .06);
      add(new THREE.BoxGeometry(2.1, .26, .1), M.green, arm, false).position.set(0, sign * 21.4, 4.9 * ap + .05);
      add(new THREE.BoxGeometry(2.6, .5, .3), M.dark, arm).position.set(0, sign * 18.4, 5.6 * ap + .1);
      const rib = new THREE.Group(); rib.rotation.y = Math.PI / 8; arm.add(rib);
      const r0 = 3.0, y0 = 9.3, r1 = 6.8, y1 = 15.0, len = Math.hypot(r1 - r0, y1 - y0);
      const m = add(new THREE.BoxGeometry(.38, len, .38), M.metal, rib);
      m.position.set(0, sign * (y0 + y1) / 2, (r0 + r1) / 2 + .12); m.rotation.x = sign * Math.atan2(r1 - r0, y1 - y0);
    }
    root.add(g);
    return g;
  };
  const spinTop = spindle(1), spinBot = spindle(-1);

  // Spar: the long horizontal gun, emitter at the left (−X) tip.
  const spar = new THREE.Group(); root.add(spar);
  {
    const tube = new THREE.CylinderGeometry(SPAR.r, SPAR.r, SPAR.half * 2, 8); tube.rotateZ(Math.PI / 2);
    add(tube, M.metal, spar);
    for (const [x, len, h, d, mat] of SPAR_BLOCKS) add(new THREE.BoxGeometry(len, h, d), M[mat], spar).position.x = x;
    const hub = new THREE.CylinderGeometry(HEX.r, HEX.r, HEX.depth, 6); hub.rotateX(Math.PI / 2);
    add(hub, M.hull, spar).position.x = HEX.x;
    for (const z of [1, -1]) {
      const lip = new THREE.CylinderGeometry(HEX.face + .35, HEX.face + .35, .2, 6); lip.rotateX(Math.PI / 2);
      add(lip, M.dark, spar).position.set(HEX.x, 0, z * (HEX.depth / 2 + .08));
      const face = new THREE.CylinderGeometry(HEX.face, HEX.face, .2, 6); face.rotateX(Math.PI / 2);
      add(face, M.hex, spar, false).position.set(HEX.x, 0, z * (HEX.depth / 2 + .16));
      add(new THREE.BoxGeometry(3.2, .9, .1), M.green, spar, false).position.set(7.4, 0, z * 1.36);
      add(new THREE.BoxGeometry(.9, .5, .1), M.green, spar, false).position.set(-14.8, .4, z * 1.36);
    }
    for (const sd of [1, -1]) {
      const cone = new THREE.ConeGeometry(1.25, 2.6, 8); cone.rotateZ(sd * Math.PI / 2);
      add(cone, M.metal, spar).position.x = -sd * (SPAR.half + 1.2);
    }
    for (let i = 0; i < 6; i++) {
      const h = 2 + R() * 1.4, cone = add(new THREE.ConeGeometry(.22, h, 6), M.orange, spar);
      cone.position.set(8.2 + i * .55, 1.2 + h / 2 - .3, (R() - .5) * 1.6); cone.rotation.z = -.35 - R() * .4;
    }
  }

  // Diamond frame: four quadrant plates with open windows and a heavy rim.
  const frame = new THREE.Group(); root.add(frame);
  const quads: { g: THREE.Group; sx: number; sy: number }[] = [];
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const g = new THREE.Group(); frame.add(g);
    const mir = (pts: readonly Vec2[]): THREE.Vector2[] => pts.map(([x, y]) => new THREE.Vector2(x * sx, y * sy));
    const ccw = (v: THREE.Vector2[]): THREE.Vector2[] => THREE.ShapeUtils.isClockWise(v) ? v.reverse() : v;
    const cw = (v: THREE.Vector2[]): THREE.Vector2[] => THREE.ShapeUtils.isClockWise(v) ? v : v.reverse();
    const shape = (pts: readonly Vec2[], holes: readonly (readonly Vec2[])[] = []): THREE.Shape => {
      const s = new THREE.Shape(ccw(mir(pts)));
      for (const h of holes) s.holes.push(new THREE.Path(cw(mir(h))));
      return s;
    };
    const slab = (s: THREE.Shape, depth: number, z: number, mat: THREE.Material): THREE.Mesh => {
      const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
      geo.translate(0, 0, z - depth / 2);
      return add(geo, mat, g);
    };
    slab(shape(QUAD.outer, [QUAD.hole]), QUAD.t, 0, M.hull);
    const c = centroid(QUAD.hole), lip = QUAD.hole.map(([x, y]): Vec2 => [c[0] + (x - c[0]) * 1.16, c[1] + (y - c[1]) * 1.16]);
    for (const z of [1, -1]) slab(shape(lip, [QUAD.hole]), .5, z * (QUAD.t / 2 + .25), M.dark);
    slab(shape(QUAD.back), .4, -.5, M.dark);
    const { a, b, w, t } = QUAD.rim, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: Vec2 = [-d[1], d[0]];
    const off = (p: Vec2, k: number): Vec2 => [p[0] + n[0] * k, p[1] + n[1] * k];
    slab(shape([a, b, off(b, w), off(a, w)]), t, 0, M.hull);
    for (const z of [1, -1]) slab(shape([off(a, .55), off(b, .55), off(b, 1.45), off(a, 1.45)]), .3, z * (t / 2 + .15), M.metal);
    // Greebles and running lights, scattered over both faces of the plate.
    const keepOut = QUAD.hole.map(([x, y]): Vec2 => [c[0] + (x - c[0]) * 1.25, c[1] + (y - c[1]) * 1.25]);
    const pick = (): Vec2 => {
      for (;;) {
        const x = 5 + R() * 17, y = 1.5 + R() * 18;
        if (inPoly(x, y, QUAD.outer) && !inPoly(x, y, keepOut)) return [x, y];
      }
    };
    for (let i = 0; i < 26; i++) {
      const [x, y] = pick(), z = R() < .5 ? 1 : -1, w2 = .5 + R() * 1.6, h2 = .4 + R() * 1.4, d2 = .2 + R() * .5;
      add(new THREE.BoxGeometry(w2, h2, d2), R() < .6 ? M.dark : M.metal, g).position.set(x * sx, y * sy, z * (QUAD.t / 2 + d2 / 2));
    }
    const dots = new THREE.InstancedMesh(new THREE.BoxGeometry(.17, .17, .06), M.dots, 70);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < 70; i++) {
      const [x, y] = pick(), z = i % 2 ? 1 : -1;
      mtx.makeTranslation(x * sx, y * sy, z * (QUAD.t / 2 + .03)); dots.setMatrixAt(i, mtx);
    }
    g.add(dots);
    quads.push({ g, sx, sy });
  }

  // Bent girders sweeping past the spindle, one on each face.
  for (const side of [1, -1]) {
    const gp = GIRDER.pts.map(([x, y]): Vec2 => [x * side, y]), z = GIRDER.z * side;
    for (let i = 0; i < gp.length - 1; i++) {
      const [x0, y0] = gp[i], [x1, y1] = gp[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
      const m = add(new THREE.BoxGeometry(len + .6, 1.5, 1), M.metal);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    }
    for (const [x, y] of gp) {
      const k = new THREE.CylinderGeometry(.95, .95, 1.4, 8); k.rotateX(Math.PI / 2);
      add(k, M.dark).position.set(x, y, z);
    }
  }

  // Emitter, charge sparks, beam and shock ring at the left tip.
  const tipX = SPAR.tip;
  const tip = add(new THREE.SphereGeometry(1, 24, 16), M.tip, root, false); tip.position.x = tipX;
  const beam = new THREE.Group(); beam.position.x = tipX; root.add(beam);
  const beamCore = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true); beamCore.rotateZ(Math.PI / 2); beamCore.translate(-.5, 0, 0);
  const core1 = add(beamCore, M.beam, beam, false), core2 = add(beamCore.clone(), M.glow, beam, false);
  const ring = add(new THREE.RingGeometry(.8, 1, 64), M.shock, root, false); ring.rotation.y = Math.PI / 2; ring.position.x = tipX;
  const light = new THREE.PointLight(green(), 0, 90, 1); light.position.x = tipX + 2; root.add(light);
  const SPARKS = 220, sparkDir: Spark[] = [];
  for (let i = 0; i < SPARKS; i++) {
    const u = R() * 2 - 1, ph = R() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    sparkDir.push({ d: [u * .6 - .6, s * Math.cos(ph), s * Math.sin(ph)], r: 6 + R() * 12, o: R(), v: .8 + R() * .6 });
  }
  const sparkGeo = new THREE.BufferGeometry(), sparkPos = new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3);
  sparkGeo.setAttribute("position", sparkPos);
  const sparks = new THREE.Points(sparkGeo, M.spark); sparks.position.x = tipX; sparks.frustumCulled = false; root.add(sparks);

  const setGreen = (m: { color: THREE.Color }, k: number): void => { m.color.setRGB(GREEN[0] * k, GREEN[1] * k, GREEN[2] * k); };

  function update(s: FrameState): void {
    root.position.x = s.recoil;
    spinTop.rotation.y = s.spin; spinBot.rotation.y = -s.spin * .8;
    core.rotation.set(s.t * .05, s.coreRot, 0);
    frame.rotation.z = s.frameRot;
    for (const q of quads) q.g.position.set(q.sx * s.unfold, q.sy * s.unfold, q.sx * q.sy * s.unfold * .35);
    setGreen(M.green, s.green);
    setGreen(M.dots, s.dots);
    setGreen(M.hex, s.green * .8 + s.charge * 5 + s.beam * 3);
    M.hull.emissiveIntensity = .5 * s.dots; M.metal.emissiveIntensity = .3 * s.dots;
    M.lattice.color.setRGB(.6 * s.lattice, .75 * s.lattice, 1 * s.lattice);
    tip.scale.setScalar(.35 + .75 * s.charge + .9 * s.beam);
    M.tip.opacity = clamp01(.15 + .6 * s.charge + s.beam); setGreen(M.tip, 1 + 1.6 * s.charge + 2 * s.beam);
    beam.visible = s.beam > .001;
    const w = s.beamW;
    core1.scale.set(260, .55 * w, .55 * w); core2.scale.set(260, 1.9 * w, 1.9 * w);
    M.beam.opacity = clamp01(s.beam * 1.2); M.glow.opacity = .35 * s.beam;
    ring.visible = s.shock >= 0 && s.shock < 2.6;
    if (ring.visible) { ring.scale.setScalar(2 + 34 * Math.pow(s.shock, .6)); M.shock.opacity = .9 * (1 - phase(0, 2.6, s.shock)); }
    light.intensity = 18 * s.charge + 60 * s.beam;
    sparks.visible = s.charge > .01;
    if (sparks.visible) {
      for (let i = 0; i < SPARKS; i++) {
        const p = sparkDir[i], f = (s.t * p.v * (.6 + 1.2 * s.charge) + p.o) % 1, r = p.r * (1 - f) * (1 - f);
        sparkPos.setXYZ(i, p.d[0] * r, p.d[1] * r, p.d[2] * r);
      }
      sparkPos.needsUpdate = true;
      M.spark.opacity = .7 * s.charge; M.spark.size = 1.5 + 1.5 * s.charge;
    }
  }

  return { root, update };
}
