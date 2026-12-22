import {
  BackSide, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, MeshStandardNodeMaterial,
  RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3, type Node, type Texture,
} from "three/webgpu";
import {
  attribute, cameraPosition, cameraViewMatrix, float, Fn, fract, fwidth, hash, mix, positionLocal, positionWorld,
  smoothstep, step, texture, time, uniform, uv, vec2, vec3, vec4,
} from "three/tsl";
import { seededRandom } from "./fixture";

/** Uniforms shared by every material, driven by the lighting presets. */
export const atmosphere = {
  night: uniform(0),
  sun: uniform(new Vector3(0, 1, 0)),
  sunColor: uniform(new Color()),
  zenith: uniform(new Color()),
  horizon: uniform(new Color()),
};

/** Tileable noise with mipmaps: r broad fbm, g fine grain, b mid blotches, a streaks. Avoids aliasing at grazing angles. */
export function noiseTexture() {
  const n = 256, random = seededRandom(4021);
  function octave(cells: number, cellsY = cells) {
    const grid = Float32Array.from({ length: cells * cellsY }, random);
    return (x: number, y: number) => {
      const fx = x / n * cells, fy = y / n * cellsY, ix = Math.floor(fx), iy = Math.floor(fy);
      const s = (t: number) => t * t * (3 - 2 * t), u = s(fx - ix), v = s(fy - iy);
      const g = (a: number, b: number) => grid[b % cellsY * cells + a % cells];
      return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v;
    };
  }
  const broad = [4, 8, 16, 32, 64].map(c => octave(c)), mid = [16, 32, 64].map(c => octave(c));
  const streak = [octave(64, 4), octave(128, 8)], fine = octave(128);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let fbm = 0;
    broad.forEach((f, i) => { fbm += f(x, y) * 0.5 ** (i + 1); });
    const at = (y * n + x) * 4;
    data[at] = Math.min(255, Math.max(0, ((fbm / 0.97 - 0.5) * 1.7 + 0.5) * 255));
    data[at + 1] = (fine(x, y) * 0.45 + random() * 0.55) * 255;
    data[at + 2] = (mid[0](x, y) * 0.5 + mid[1](x, y) * 0.3 + mid[2](x, y) * 0.2) * 255;
    data[at + 3] = (streak[0](x, y) * 0.6 + streak[1](x, y) * 0.4) * 255;
  }
  const map = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

const tint = () => attribute<"vec4">("tint", "vec4").rgb.pow(2.2);
const worldNormal = (n: Node<"vec3">) => cameraViewMatrix.transformDirection(n);

export function roadMaterial(noise: Texture) {
  const material = new MeshStandardNodeMaterial();
  const p = positionWorld.xz, extra = attribute<"vec4">("extra", "vec4");
  const macro = texture(noise, p.mul(0.017)).r, mid = texture(noise, p.mul(0.11)).b, grain = texture(noise, p.mul(0.9)).g;
  const edge = extra.x.abs().div(extra.y.max(0.5));
  // Coastal dust gathers at the edges, while traffic polishes two darker wheel tracks per lane.
  const dust = edge.smoothstep(0.72, 1).mul(mid.smoothstep(0.25, 0.8)).mul(0.55);
  const patch = texture(noise, p.mul(0.035).add(0.37)).b.smoothstep(0.62, 0.66).mul(0.22);
  const base = mix(vec3(0.062, 0.062, 0.066), vec3(0.128, 0.124, 0.12), macro.mul(0.55).add(mid.mul(0.3)).add(grain.sub(0.5).mul(0.55)).clamp());
  material.colorNode = mix(base.mul(float(1).sub(patch)), vec3(0.3, 0.255, 0.195), dust);
  material.roughnessNode = float(0.93).sub(macro.smoothstep(0.55, 0.9).mul(0.13)).add(dust.mul(0.1));
  return material;
}

/** Vertex-tinted concrete, paint and planting. style.y selects paving joints (1) or grass (2). */
export function paintMaterial(noise: Texture, decal = false) {
  const material = new MeshStandardNodeMaterial({ polygonOffset: decal, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const p = positionWorld, kind = attribute<"vec4">("style", "vec4").y.mul(255);
  const mid = texture(noise, p.xz.add(p.y).mul(0.13)).b, grain = texture(noise, p.xz.add(p.y).mul(0.7)).g;
  const joint = Fn(() => {
    const cell = p.xz.mul(1 / 0.6), w = fwidth(cell).max(0.03);
    const d = fract(cell).sub(0.5).abs();
    const line = d.x.max(d.y).smoothstep(float(0.5).sub(w.x.max(w.y).mul(1.3)), 0.5);
    return line.mul(w.x.max(w.y).smoothstep(0.1, 0.5).oneMinus());
  })();
  const paved = kind.sub(1).abs().lessThan(0.5).toFloat(), grass = kind.greaterThan(1.5).toFloat();
  const wear = mid.sub(0.5).mul(0.42).add(grain.sub(0.5).mul(0.26)).add(1);
  const lawn = mix(vec3(0.115, 0.15, 0.045), vec3(0.32, 0.27, 0.13), texture(noise, p.xz.mul(0.04)).r.smoothstep(0.35, 0.75)).mul(grain.mul(0.9).add(0.55));
  material.colorNode = mix(tint().mul(wear).mul(joint.mul(paved).mul(0.4).oneMinus()), lawn, grass);
  material.roughness = 0.92;
  return material;
}

/** One shader draws every facade: openings, frames, grilles, shutters, weathering and night lighting. */
export function facadeMaterial(noise: Texture) {
  const material = new MeshStandardNodeMaterial();
  const f = attribute<"vec4">("extra", "vec4"), s = attribute<"vec4">("style", "vec4");
  const seed = s.x, kind = s.y.mul(255).round(), street = s.z.mul(255).round();
  const u = f.x, v = f.y, len = f.z, height = f.w;
  const shop = kind.equal(1).toFloat(), glassy = kind.equal(2).toFloat(), arch = kind.equal(3).toFloat();

  function surface() {
    const floors = height.div(3.1).round().max(1), storey = height.div(floors);
    const bayWidth = mix(seed.mul(1.1).add(2.7), float(1.55), glassy);
    const bays = len.div(bayWidth).floor().max(1), width = len.div(bays);
    const px = fract(u.div(width)).sub(0.5).mul(width), py = fract(v.div(storey)).mul(storey);
    const column = u.div(width).floor(), floor = v.div(storey).floor();
    const cell = hash(column.add(floor.mul(57)).add(seed.mul(9100)).add(len.mul(3).floor()));
    const fw = fwidth(u).max(0.004), fh = fwidth(v).max(0.004);
    const far = fw.max(fh).smoothstep(0.05, 0.28);
    const span = (d: Node<"float">, half: Node<"float">, w: Node<"float">) =>
      smoothstep(w.negate(), w, half.sub(d.abs()));
    const wallZone = v.lessThan(height.sub(0.12)).toFloat().mul(v.greaterThan(0.05).toFloat()).mul(len.greaterThan(1.5).toFloat());

    // Punched windows.
    const halfW = mix(seed.mul(0.28).add(0.56), float(0.62), arch).min(width.mul(0.42));
    const sill = float(0.92), head = mix(float(2.28), float(2.3), arch);
    const crown = halfW.mul(halfW).sub(px.mul(px)).max(0).sqrt().mul(arch).mul(0.95);
    const top = head.sub(halfW.mul(arch).mul(0.62)).add(crown);
    const vertical = smoothstep(fh.negate(), fh, py.sub(sill)).mul(smoothstep(fh.negate(), fh, top.sub(py)));
    const opening = span(px, halfW, fw).mul(vertical).mul(cell.greaterThan(0.09).toFloat()).mul(wallZone);
    const paneY = smoothstep(fh.negate(), fh, py.sub(sill.add(0.07))).mul(smoothstep(fh.negate(), fh, top.sub(0.07).sub(py)));
    const mullion = span(px, float(0.028), fw).max(span(py.sub(1.86), float(0.022), fh));
    const grille = span(fract(py.div(0.17)).sub(0.5).mul(0.17), float(0.011), fh).mul(far.oneMinus()).mul(seed.greaterThan(0.3).toFloat()).mul(arch.oneMinus());
    const pane = opening.mul(span(px, halfW.sub(0.07), fw)).mul(paneY).mul(mullion.max(grille.mul(0.8)).oneMinus());

    // Ground-floor shops: shutters or open, lit interiors between pillars.
    const ground = v.lessThan(storey).toFloat().mul(shop).mul(street);
    const bayHalf = width.mul(0.5).sub(0.17);
    const shopHole = span(px, bayHalf, fw).mul(smoothstep(fh.negate(), fh, float(storey).sub(1.02).sub(py))).mul(py.greaterThan(0.12).toFloat());
    const shut = cell.lessThan(0.36).toFloat();
    const ribs = fract(py.div(0.1)).sub(0.5).abs().mul(far.oneMinus()).mul(0.55).add(0.68);
    const shutterTint = mix(vec3(0.16, 0.24, 0.31), mix(vec3(0.3, 0.31, 0.3), vec3(0.13, 0.27, 0.2), cell.greaterThan(0.24).toFloat()), cell.greaterThan(0.12).toFloat());
    const goods = hash(px.mul(7).floor().add(py.mul(2.6).floor().mul(31)).add(column.mul(97)).add(seed.mul(700)));
    const goodsTint = mix(vec3(0.42, 0.13, 0.06), mix(vec3(0.1, 0.24, 0.26), vec3(0.5, 0.36, 0.1), goods.greaterThan(0.66).toFloat()), goods.greaterThan(0.33).toFloat());
    const rack = fract(py.mul(2.6)), item = fract(px.mul(7)).sub(0.5).abs();
    const stock = item.smoothstep(0.3, 0.46).oneMinus().mul(rack.smoothstep(goods.mul(0.35).add(0.45), goods.mul(0.35).add(0.5)).oneMinus());
    const shelves = mix(vec3(0.035, 0.028, 0.022), goodsTint.mul(goods.mul(0.35).add(0.12)), stock).mul(py.smoothstep(0.4, 2).oneMinus().mul(0.6).add(0.4));
    const interior = mix(shelves, vec3(0.05, 0.043, 0.036), far.mul(0.6));

    // Curtain wall for tall offices.
    const spandrel = smoothstep(fh.negate(), fh, float(0.85).sub(py));
    const fins = span(px.abs().sub(width.mul(0.5)), float(0.045), fw);
    const curtain = glassy.mul(wallZone).mul(fins.oneMinus());

    // Weathering: monsoon streaks from the parapet, splash-back at the plinth, floor bands.
    const along = u.add(seed.mul(80));
    const streaks = texture(noise, vec2(along.mul(0.045), v.mul(0.012))).a.smoothstep(0.42, 0.82);
    const stain = streaks.mul(v.sub(height.sub(3.4)).div(4).clamp().mul(0.55).add(0.13));
    const blotch = texture(noise, vec2(along, v).mul(0.09)).r;
    const grain = texture(noise, vec2(along, v).mul(0.8)).g;
    const splash = v.smoothstep(0, 1.15).oneMinus().mul(blotch.mul(0.5).add(0.12));
    const band = span(py, float(0.09), fh).mul(glassy.oneMinus()).mul(v.greaterThan(1).toFloat());
    const row = v.div(0.075);
    const mortar = smoothstep(0, 0.1, fract(u.div(0.23).add(row.floor().mod(2).mul(0.5)))).mul(smoothstep(0, 0.16, fract(row)));
    const brick = mix(float(0.72), float(1), mortar);
    const plaster = tint().mul(blotch.sub(0.5).mul(0.22).add(1)).mul(grain.sub(0.5).mul(0.13).add(1))
      .mul(mix(float(1), brick, arch.mul(far.oneMinus()))).mul(stain.mul(0.62).oneMinus());
    const surround = span(px, halfW.add(0.13), fw).mul(smoothstep(fh.negate(), fh, py.sub(sill.sub(0.11)))).mul(smoothstep(fh.negate(), fh, top.add(0.13).sub(py)))
      .mul(wallZone).mul(arch.max(seed.lessThan(0.38).toFloat())).mul(cell.greaterThan(0.09).toFloat());
    let wall: Node<"vec3"> = mix(plaster, vec3(0.2, 0.165, 0.125), splash.mul(0.55));
    wall = mix(wall, vec3(0.74, 0.7, 0.6), surround.mul(0.8));
    wall = wall.mul(band.mul(0.24).oneMinus());

    // Fake reveal shadows give the painted openings depth.
    const reveal = py.smoothstep(top.sub(0.42), top).mul(0.65).add(px.div(halfW).smoothstep(0.55, 1).mul(0.3)).clamp();
    const curtainTint = mix(vec3(0.05, 0.06, 0.066), mix(vec3(0.3, 0.27, 0.2), vec3(0.16, 0.2, 0.2), cell.greaterThan(0.85).toFloat()), cell.greaterThan(0.64).toFloat().mul(px.div(halfW).abs().smoothstep(0.35, 0.5).mul(0.8).add(0.2)));
    const glass = curtainTint.mul(reveal.oneMinus());
    const frame = mix(vec3(0.36, 0.29, 0.2), vec3(0.6, 0.6, 0.56), seed.greaterThan(0.55).toFloat()).mul(reveal.mul(0.6).oneMinus());
    const windowMask = opening.mul(ground.oneMinus()).mul(glassy.oneMinus());
    const paneMask = pane.mul(ground.oneMinus()).mul(glassy.oneMinus());
    let result: Node<"vec3"> = mix(mix(wall, frame, windowMask), glass, paneMask);
    const shopFront = shopHole.mul(ground);
    const shopTint = mix(interior, shutterTint.mul(ribs), shut);
    result = mix(result, shopTint.mul(py.smoothstep(storey.sub(1.5), storey.sub(1)).mul(0.6).oneMinus()), shopFront);
    const office = mix(mix(vec3(0.035, 0.075, 0.09), vec3(0.08, 0.13, 0.15), cell), vec3(0.17, 0.2, 0.2), spandrel);
    result = mix(result, office, curtain);
    const gloss = paneMask.max(curtain.mul(spandrel.oneMinus()));

    const lit = hash(cell.mul(811).add(3)).greaterThan(0.52).toFloat();
    const lamp = mix(vec3(1, 0.68, 0.34), vec3(0.8, 0.92, 1), hash(cell.mul(377)).greaterThan(0.68).toFloat());
    const glow = lamp.mul(gloss.mul(lit).mul(0.85)).add(vec3(1, 0.76, 0.42).mul(shopFront).mul(shut.oneMinus()).mul(goods.mul(0.45).add(0.8)));
    return { result, gloss, glow };
  }
  const parts = surface();
  material.colorNode = parts.result;
  material.roughnessNode = mix(float(0.9), float(0.13), parts.gloss);
  material.emissiveNode = parts.glow.mul(atmosphere.night);
  return material;
}

/** Terrain, sand and a sea whose waterline follows the smoothed land-cover mask. */
export function groundMaterial(noise: Texture, terrain: Texture, water: Texture) {
  const material = new MeshStandardNodeMaterial();
  const p = positionWorld.xz;
  const blotch = texture(noise, p.mul(0.031)).r, mid = texture(noise, p.mul(0.16)).b, grain = texture(noise, p.mul(0.75)).g;
  const mask = texture(water, uv()), shore = mask.r.add(texture(noise, p.mul(0.006)).r.sub(0.5).mul(0.07));
  const sandy = mask.g.smoothstep(0.3, 0.7);
  const satellite = texture(terrain, uv()).rgb;
  const luma = satellite.dot(vec3(0.3, 0.59, 0.11));
  const soil = mix(satellite, mix(vec3(0.27, 0.215, 0.145), vec3(0.4, 0.34, 0.25), luma.smoothstep(0.1, 0.45)), 0.62);
  const scrub = vec3(0.13, 0.155, 0.055).mul(mid.mul(0.8).add(0.6));
  const dirt = mix(soil, scrub, blotch.smoothstep(0.46, 0.72).mul(0.62)).mul(grain.sub(0.5).mul(0.5).add(1)).mul(mid.sub(0.5).mul(0.3).add(1));
  const footprints = texture(noise, p.mul(0.42)).b.smoothstep(0.3, 0.62);
  const sand = mix(vec3(0.5, 0.385, 0.25), vec3(0.66, 0.535, 0.37), blotch).mul(footprints.mul(0.2).add(0.84)).mul(grain.sub(0.5).mul(0.24).add(1));
  const wet = shore.smoothstep(0.435, 0.485);
  const land = mix(mix(dirt, sand, sandy), vec3(0.21, 0.165, 0.115), wet.mul(0.85));

  const wash = texture(noise, p.mul(0.021).add(vec2(0, time.mul(0.004)))).r;
  const surge = time.mul(0.42).add(wash.mul(5)).sin().mul(0.006);
  const depth = shore.sub(0.492).sub(surge);
  const sea = depth.smoothstep(0, 0.004);
  const lace = texture(noise, p.mul(0.14).add(vec2(time.mul(0.018), time.mul(0.007)))).b;
  const roller = fract(depth.mul(13).add(time.mul(0.055)).add(wash.mul(0.7)));
  const breakers = roller.smoothstep(0.8, 0.95).mul(roller.smoothstep(0.95, 1).oneMinus()).mul(depth.smoothstep(0.1, 0.27).oneMinus()).mul(lace.smoothstep(0.4, 0.62));
  const lip = depth.smoothstep(0, 0.003).mul(depth.smoothstep(0.004, 0.02).oneMinus()).mul(lace.smoothstep(0.28, 0.5));
  const foam = breakers.mul(0.8).add(lip).clamp();
  const shallow = mix(vec3(0.14, 0.24, 0.2), vec3(0.018, 0.085, 0.115), depth.smoothstep(0, 0.32));
  const w1 = texture(noise, p.mul(0.048).add(vec2(time.mul(0.012), time.mul(0.004)))).rb;
  const w2 = texture(noise, p.mul(0.19).add(vec2(time.mul(-0.016), time.mul(0.021)))).rb;
  const distant = positionWorld.sub(cameraPosition).length().smoothstep(60, 650).oneMinus().mul(0.8).add(0.2);
  const chop = w1.sub(0.5).mul(0.34).add(w2.sub(0.5).mul(0.24)).mul(distant).mul(sea);

  material.colorNode = mix(land, mix(shallow, vec3(0.78, 0.8, 0.78), foam), sea);
  material.roughnessNode = mix(mix(float(0.97), float(0.32), wet), mix(float(0.13), float(0.8), foam), sea);
  material.normalNode = worldNormal(vec3(chop.x, 1, chop.y).normalize());
  return material;
}

/** Alpha-tested leaves. uv.y drives nothing; attribute `sway` weights the sea breeze. */
export function foliageMaterial(map: Texture) {
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.72 });
  const sample = texture(map, uv()), sway = attribute<"float">("sway", "float");
  // Undo the darkening that filtering against transparent black introduces.
  const leaf = sample.rgb.div(sample.a.max(0.3));
  const phase = positionLocal.x.mul(0.21).add(positionLocal.z.mul(0.17));
  const gust = time.mul(1.15).add(phase).sin().mul(0.6).add(time.mul(2.7).add(phase.mul(2.3)).sin().mul(0.25)).add(0.35);
  material.positionNode = positionLocal.add(vec3(gust.mul(-0.17), gust.abs().mul(-0.05), gust.mul(0.11)).mul(sway));
  // Light leaking through thin leaves against the sun.
  const through = positionWorld.sub(cameraPosition).normalize().dot(atmosphere.sun).max(0).pow(4).mul(0.55);
  material.colorNode = leaf.mul(tint());
  material.emissiveNode = leaf.mul(tint()).mul(atmosphere.sunColor).mul(through.add(0.06)).mul(atmosphere.night.oneMinus()).mul(sway.min(1));
  material.opacityNode = sample.a;
  material.alphaTest = 0.42;
  return material;
}

/** Plain vertex-tinted props. style.x above half marks a lamp that glows at night. */
export function propMaterial(roughness = 0.62) {
  const material = new MeshStandardNodeMaterial({ roughness, metalness: 0.05 });
  const lamp = attribute<"vec4">("style", "vec4").x.greaterThan(0.5).toFloat();
  material.colorNode = tint();
  material.emissiveNode = tint().mul(lamp).mul(atmosphere.night.mul(5));
  return material;
}

/** Baked traffic: style.y marks bodywork that takes the instanced paint colour. */
export function trafficMaterial() {
  const material = new MeshStandardNodeMaterial({ roughness: 0.34, metalness: 0.12 });
  const style = attribute<"vec4">("style", "vec4"), base = tint();
  material.colorNode = mix(base, attribute<"vec3">("paint", "vec3"), style.y);
  material.emissiveNode = base.mul(style.x).mul(atmosphere.night.mul(5));
  return material;
}

export function skyDome(noise: Texture) {
  const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  const d = positionLocal.normalize(), rise = d.y.max(0);
  const { night, sun, sunColor, zenith, horizon } = atmosphere;
  const toSun = d.dot(sun).max(0);
  const base = mix(horizon, zenith, rise.pow(0.52).smoothstep(0.08, 0.95));
  const q = d.xz.div(rise.add(0.16)).mul(0.055).add(vec2(time.mul(0.0004), 0.13));
  const billow = texture(noise, q).r.mul(0.68).add(texture(noise, q.mul(3.1).add(0.31)).r.mul(0.32));
  const shaded = texture(noise, q.add(vec2(sun.x, sun.z).mul(0.012))).r;
  const cover = billow.smoothstep(0.53, 0.78).mul(rise.smoothstep(0.03, 0.22)).mul(0.82);
  const cloud = mix(sunColor.mul(0.35).add(horizon.mul(0.68)), horizon.mul(0.72), shaded.smoothstep(0.5, 0.8));
  const disc = toSun.smoothstep(0.99965, 0.9998).mul(14).add(toSun.pow(260).mul(0.9)).add(toSun.pow(14).mul(0.2));
  const stars = step(0.9975, hash(d.mul(190).floor().dot(vec3(1, 57, 113)).add(9000))).mul(rise.smoothstep(0.1, 0.4)).mul(night).mul(0.5);
  material.colorNode = mix(base, cloud, cover).add(sunColor.mul(disc).mul(night.mul(0.92).oneMinus()).mul(cover.mul(0.7).oneMinus())).add(stars.mul(cover.oneMinus()));
  return material;
}

/** Signal lamps share one clock with the traffic simulation. instanceAxis selects the opposing phase. */
export const signalClock = uniform(0);
export function signalMaterial() {
  const material = new MeshBasicNodeMaterial();
  const lamp = attribute<"vec4">("style", "vec4").x.mul(255).round(), axis = attribute<"float">("axis", "float");
  const t = fract(signalClock.div(SIGNAL_CYCLE).add(axis.mul(0.5)));
  const go = t.lessThan(0.42).toFloat(), slow = t.greaterThanEqual(0.42).and(t.lessThan(0.48)).toFloat(), stop = t.greaterThanEqual(0.48).toFloat();
  const on = go.mul(lamp.equal(3).toFloat()).add(slow.mul(lamp.equal(2).toFloat())).add(stop.mul(lamp.equal(1).toFloat()));
  material.colorNode = vec4(tint().mul(on.mul(2.6).add(0.06)), 1);
  return material;
}
export const SIGNAL_CYCLE = 36;
export function signalGreen(clock: number, axis: number) { return (clock / SIGNAL_CYCLE + axis * 0.5) % 1 < 0.42; }

