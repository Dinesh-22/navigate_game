import {
  ACESFilmicToneMapping, InstancedMesh, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, SpotLight,
  Texture, Vector3, WebGPURenderer, type BufferGeometry, type Material,
} from "three/webgpu";
import { createAudio } from "./audio";
import { createDriver, stepControls, type DriverInput } from "./driving";
import { buildEnvironment } from "./environment";
import { buildFixture } from "./fixture";
import { GARAGE, machine, type Machine } from "./garage";
import { attachInput, type Action, type Touch } from "./input";
import { createPhysics, initializePhysics } from "./physics";
import { contactMaterial } from "./surfaces";
import { makeVehicle } from "./vehicle-model";
import { createCityStream, loadCity } from "./city-stream";
import { bakeTraffic, createModelLoader, loadCityVehicle, loadStreetParts, loadTrafficParts, type VehicleModel } from "./city-vehicles";
import { createCityTraffic, type TrafficKind, type TrafficPart } from "./city-traffic";
import { createCameraRig, type CameraMode } from "./camera-rig";
import { atmosphere } from "./city-materials";
import { createPedestrians } from "./pedestrians";
import { bakeFigure, createFigure, loadPeople, riderMaterial } from "./people";
import { helmetGeometry, SKULL, stanceOf } from "./rider";
import { createPilot } from "./pilot";
import { createPipeline, QUALITY, type Quality } from "./quality";
import { createLiveTraffic } from "./live-traffic";
import type { TimeOfDay } from "./coastal-light";
import { tileId, type Point, type Spawn } from "../world/chennai";
import { type Arrival, facing, findArrival, findClearing } from "../world/arrival";
import { approach, landmarkAt, LANDMARKS, replaced } from "../world/landmarks";

export type Backend = "WebGPU" | "WebGL 2";
type Model = Omit<VehicleModel, "eye" | "size" | "firstPerson" | "setPaint" | "dispose" | "licensed"> & Partial<VehicleModel>;
const TIMES: { id: TimeOfDay; label: string }[] = [{ id: "morning", label: "Early morning" }, { id: "midday", label: "Midday" }, { id: "golden", label: "Golden hour" }, { id: "night", label: "Night" }];
const BAKED: [TrafficKind, string][] = [["car", "hatchback"], ["sedan", "family-sedan"], ["van", "kei-van"], ["coach", "city-bus"]];
export type Telemetry = { speed: number; heading: number; x: number; z: number; traffic?: "live" | "simulated" | "unavailable" };
type Mode = "garage" | "driving" | "paused";

const STEP = 1 / 60;
const angularDeg = 180 / Math.PI;

type Callbacks = {
  telemetry(value: Telemetry): void;
  pause(): void;
  map?(): void;
  notice?(text: string): void;
  vehicle?(id: string): void;
  time?(value: TimeOfDay): void;
  photo?(): void;
  loading?(stage: string): void;
  error(message: string): void;
};

function releaseScene(scene: Scene) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    if (object instanceof InstancedMesh) object.dispose();
    geometries.add(object.geometry);
    const entries: Material[] = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of entries) {
      materials.add(material);
      if ("map" in material && material.map instanceof Texture) textures.add(material.map);
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
  scene.clear();
}

export async function createEngine(
  host: HTMLDivElement,
  options: { forceWebGL: boolean; signal: AbortSignal; fixture?: boolean; quality?: Quality; adaptive?: boolean },
  callbacks: Callbacks,
) {
  const { signal, forceWebGL } = options;
  const [city] = await Promise.all([
    options.fixture ? null : loadCity(signal),
    initializePhysics(),
    document.fonts.load('600 20px "Noto Sans Tamil"', "மெரினா").catch(() => []),
  ]);
  signal.throwIfAborted();
  // Each attempt owns a fresh canvas. A canvas that initialized one backend cannot change context type.
  const canvas = document.createElement("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Driving canvas");
  const renderer = new WebGPURenderer({ canvas, forceWebGL, antialias: true });
  const scene = new Scene();
  let rendererReady = false;
  let resize: ResizeObserver | undefined;
  let input: ReturnType<typeof attachInput> | undefined;
  let physics: ReturnType<typeof createPhysics> | undefined;
  let cityStream: Awaited<ReturnType<typeof createCityStream>> | undefined;
  let traffic: ReturnType<typeof createCityTraffic> | undefined;
  let people: ReturnType<typeof createPedestrians> | undefined;
  let rig: ReturnType<typeof createCameraRig> | undefined;
  let pipeline: ReturnType<typeof createPipeline>;
  let loader: ReturnType<typeof createModelLoader> | undefined;
  const audio = createAudio();
  let removeZoneSign: (()=>void) | undefined;
  let disposed = false;
  let failed = false;

  function dispose() {
    if (disposed) return;
    disposed = true;
    signal.removeEventListener("abort", dispose);
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onContextLost);
    resize?.disconnect();
    input?.dispose();
    removeZoneSign?.();
    traffic?.dispose();
    people?.dispose();
    rig?.dispose();
    audio.dispose();
    pipeline?.dispose();
    cityStream?.dispose();
    loader?.dispose();
    physics?.dispose();
    releaseScene(scene);
    canvas.remove();
    if (rendererReady) void renderer.dispose().catch(() => {});
  }

  function fail(message: string) {
    if (disposed || failed) return;
    failed = true;
    void renderer.setAnimationLoop(null);
    input?.clear();
    callbacks.error(message);
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    fail("The graphics connection was lost. Restart the renderer to continue.");
  }

  let mode: Mode = "garage";
  let previousTime = 0;
  let accumulator = 0;
  function onVisibility() {
    previousTime = 0;
    accumulator = 0;
    input?.clear();
    if (document.hidden && mode === "driving") callbacks.pause();
  }

  try {
    await renderer.init();
    rendererReady = true;
    signal.throwIfAborted();
    signal.addEventListener("abort", dispose, { once: true });
    renderer.onDeviceLost = () => fail("The graphics device stopped responding. Restart the renderer to continue.");
    canvas.addEventListener("webglcontextlost", onContextLost);
    document.addEventListener("visibilitychange", onVisibility);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.enabled = Boolean(city);

    const vehicles = loader = createModelLoader(renderer);
    const backend: Backend = "isWebGPUBackend" in renderer.backend ? "WebGPU" : "WebGL 2";
    const fixture = city ? null : buildFixture();
    const world = createPhysics(fixture ? [...fixture.buildings, ...fixture.walls] : []);
    physics = world;
    callbacks.loading?.(city ? "Preparing Chennai streets" : "Preparing driving fixture");
    if (city) cityStream = await createCityStream(scene, city, world.addWalls, signal);
    let spawn: Spawn | undefined = city?.spawns[0];
    const sky = cityStream?.view.sky ?? buildEnvironment(scene, fixture?.buildings ?? []);
    const live = city ? createLiveTraffic(city, signal) : undefined;
    // The crowd, riders and drivers all share this one download. Streets still work without it.
    const folk = city ? await loadPeople().catch(() => undefined) : undefined;
    signal.throwIfAborted();
    if (live) {
      traffic = createCityTraffic(scene, live.speed);
      if (folk) people = createPedestrians(scene, folk);
    }
    const pilot = createPilot();
    let piloting = false, quality: Quality = options.quality ?? "high", resolution = 1, slow = 0, steady = 0;
    let lastRoadRevision = -1;
    let introAge = 0;
    let fixedView = false;
    let clock = 0;
    let intro = false;
    const controls: DriverInput = { throttle: 0, brake: false, steer: 0, boost: false };
    const shown = { x: 0, z: 0, heading: 0, speed: 0, top: 1, boost: false };
    let time: TimeOfDay = "morning", lamps: boolean | undefined, trip = 0, bound: Point | undefined, showroom = 0;
    let resting = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const camera = new PerspectiveCamera(63, 1, city ? 0.2 : 0.1, city ? 1500 : 610);
    rig = createCameraRig(camera, canvas, (...ray) => world.cameraFraction(...ray));
    const view = rig;
    const headlight = new SpotLight(0xffe7c0, 0, 70, 0.5, 0.65, 1.4);
    if (city) scene.add(headlight, headlight.target);
    let pitch = 0, pitchSpeed = 0, lastSpeed = 0;
    const desired = new Vector3();
    const target = new Vector3();
    const focus = new Vector3();
    const driver = createDriver();
    const previous = createDriver();
    const allows = cityStream ? (x: number, z: number) => cityStream!.ready(x,z) &&
      (!traffic || traffic.obstructs(driver.x,driver.z) || !traffic.obstructs(x-Math.sin(driver.heading)*nose(),z-Math.cos(driver.heading)*nose())) : undefined;
    // Test the leading bumper, not the centre, against other vehicles.
    const nose = () => Math.sign(driver.speed) * Math.max(0, (model.size?.z ?? 2) / 2 - 0.7);
    const models = new Map<string, Model>();
    const paints = new Map<string, number>();
    async function prepare(id: string) {
      const known = models.get(id);
      if (known) return known;
      const spec = machine(id);
      const made: Model = city ? await loadCityVehicle(spec, vehicles, folk).catch(() => makeVehicle(spec.kind)) : makeVehicle(spec.kind);
      if (disposed) { made.dispose?.(); signal.throwIfAborted(); }
      const raced = models.get(id);
      if (raced) { made.dispose?.(); return raced; }
      models.set(id, made);
      made.group.visible = false;
      made.group.traverse(child => { if (city && child instanceof Mesh) child.castShadow = child.receiveShadow = true; });
      scene.add(made.group);
      return made;
    }
    let spec: Machine = GARAGE[0], model = await prepare(spec.id), wanted = spec.id;
    if (spawn && cityStream) {
      await cityStream.warm(spawn.x, spawn.z);
      cityStream.view.animate(spawn.x,spawn.z,0);
      removeZoneSign = cityStream.view.showSign(spawn.name,spawn.tamil,spawn.x,spawn.z,spawn.heading);
    }
    const contact = new Mesh(new PlaneGeometry(1, 1), contactMaterial());
    contact.rotation.x = -Math.PI / 2;
    scene.add(contact);

    let telemetryTime = 0;
    let dirty = true;
    let collisions = 0;
    let frames = 0, cpuMs = 0;

    function report() {
      callbacks.telemetry({
        speed: Math.round(Math.abs(driver.speed) * 3.6),
        heading: ((Math.round(-driver.heading * angularDeg) % 360) + 360) % 360,
        x: driver.x,
        z: driver.z,
        traffic: live?.label(),
      });
    }

    function updateView(alpha: number, dt: number, snap = false) {
      const x = previous.x + (driver.x - previous.x) * alpha;
      const z = previous.z + (driver.z - previous.z) * alpha;
      const heading = previous.heading + (driver.heading - previous.heading) * alpha;
      const elevation = previous.elevation + (driver.elevation - previous.elevation) * alpha;
      model.group.position.set(x, elevation + 0.02, z);
      model.group.rotation.y = heading;
      const wheelTravel = previous.wheelTravel + (driver.wheelTravel - previous.wheelTravel) * alpha;
      const lean = previous.lean + (driver.lean - previous.lean) * alpha, steering = previous.steering + (driver.steering - previous.steering) * alpha;
      const speed = previous.speed + (driver.speed - previous.speed) * alpha;
      if (dt > 0) {
        // Sprung body: squats under power, dives under braking, then settles.
        const acceleration = Math.max(-14, Math.min(9, (speed - lastSpeed) / dt));
        const step = Math.min(dt, 1 / 30);
        pitchSpeed += ((acceleration * 0.0042 - pitch) * 90 - pitchSpeed * 11) * step;
        pitch += pitchSpeed * step;
      }
      lastSpeed = speed;
      shown.x = x; shown.z = z; shown.heading = heading; shown.speed = speed; shown.top = spec.handling.topSpeed; shown.boost = Boolean(controls.boost);
      const bounce = Math.sin(wheelTravel * 1.7) * Math.sin(wheelTravel * 0.63) * Math.min(Math.abs(speed) / 25, 1) * 0.008;
      model.animate(lean, -wheelTravel / 0.35, steering * 0.5 / (1 + Math.abs(speed) * 0.06), pitch, bounce);
      if (city) {
        const fx = Math.sin(heading), fz = Math.cos(heading);
        headlight.position.set(x - fx * 1.7, elevation + 0.85, z - fz * 1.7);
        headlight.target.position.set(x - fx * 16, elevation + 0.1, z - fz * 16);
        headlight.intensity = lamps ?? atmosphere.night.value > 0.5 ? 260 : 0;
      }
      contact.position.set(x, elevation + 0.012, z);
      contact.rotation.z = heading;
      if (mode === "garage" && city) {
        // Showroom shot: a slow front three-quarter drift with the vehicle clear of the menu.
        const portrait = camera.aspect < 0.85, bike = spec.kind === "motorcycle", length = model.size?.z ?? 4;
        const yaw = heading + Math.PI - 0.62 + Math.sin(showroom * 0.22) * 0.3, reach = (bike ? 2.2 : 2.6) + length * (portrait ? 1.35 : 0.95);
        const sx = Math.sin(yaw), sz = Math.cos(yaw), shift = portrait ? 0 : reach * 0.27;
        desired.set(x + sx * reach, elevation + (bike ? 1.15 : 1.35), z + sz * reach);
        target.set(x - sz * shift, elevation + (portrait ? 0.1 : bike ? 0.8 : 0.72), z + sx * shift);
      } else if (mode === "garage") {
        const portrait = camera.aspect < 0.85;
        desired.set(x + (portrait ? 4.5 : -2.2), portrait ? 4.2 : 3.55, z + 11);
        target.set(x - (portrait ? 2 : 9.5), portrait ? 1.1 : 1.9, z - 16);
      } else {
        let lift = 0;
        if (intro && mode === "driving") {
          introAge += dt;
          const ratio = Math.min(1, introAge / 2.6);
          lift = (1 - ratio) ** 3;
          intro = ratio < 1;
        }
        const bike = spec.kind === "motorcycle";
        focus.copy(view.update({ x, y: elevation, z, heading, speed, steering, lean }, bike, model.eye ?? [0, bike ? 1.5 : 1.25, bike ? -0.1 : -0.4], dt, snap, lift, input?.lookBack));
        const inside = view.inside && lift < 0.02;
        model.group.visible = !inside || Boolean(model.firstPerson);
        model.firstPerson?.(inside);
        sky.position.copy(camera.position);
        return;
      }
      model.group.visible = true;
      model.firstPerson?.(false);
      const lens = city && mode === "garage" ? 44 : 63;
      if (camera.fov !== lens) { camera.fov = lens; camera.updateProjectionMatrix(); }
      camera.position.lerp(desired, snap ? 1 : 1 - Math.exp(-7.5 * dt));
      focus.lerp(target, snap ? 1 : 1 - Math.exp(-9 * dt));
      camera.lookAt(focus);
      sky.position.copy(camera.position);
    }

    function reset(instantView = true) {
      fixedView = false;
      Object.assign(driver, createDriver());
      if (spawn) {
        driver.x = spawn.x;
        driver.z = spawn.z;
        driver.heading = spawn.heading;
      }
      Object.assign(previous, driver);
      world.reset(spec.handling.radius, spawn);
      accumulator = 0;
      collisions = 0;
      pilot.reset();
      pitch = pitchSpeed = lastSpeed = 0;
      input?.clear();
      updateView(1, 0, instantView);
      report();
      dirty = true;
    }

    /** Swaps the vehicle. On the road it keeps its place, otherwise it returns to the start. */
    async function select(id: string) {
      wanted = id;
      const next = await prepare(id);
      if (wanted !== id || disposed) return;
      model.group.visible = false;
      model = next;
      spec = machine(id);
      model.group.visible = true;
      const color = paints.get(id);
      if (color !== undefined) model.setPaint?.(color);
      const bike = spec.kind === "motorcycle", size = model.size;
      contact.scale.set((size?.x ?? (bike ? 0.8 : 1.85)) + (bike ? 0.45 : 0.9), (size?.z ?? (bike ? 2.2 : 4.3)) + 0.9, 1);
      audio.setSound(spec.sound);
      if (mode === "garage") { reset(); return; }
      driver.speed = Math.min(driver.speed, spec.handling.topSpeed);
      Object.assign(previous, driver);
      world.reset(spec.handling.radius, driver);
      if (mode === "driving") updateView(1, 0);
      dirty = true;
    }

    function setTime(value: TimeOfDay) {
      time = value;
      cityStream?.view.setTime(value);
      if (cityStream) renderer.toneMappingExposure = cityStream.view.exposure;
      dirty = true;
    }

    function setPilot(value: boolean) { piloting = value; pilot.reset(); }

    function act(action: Action) {
      if (mode !== "driving") return;
      const say = (text: string) => callbacks.notice?.(text);
      if (action === "pause") callbacks.pause();
      else if (action === "reset") reset();
      else if (action === "map") callbacks.map?.();
      else if (action === "camera") say(`${view.next()} view`);
      else if (action === "horn") audio.horn();
      else if (action === "mute") say(audio.toggleMute() ? "Sound off" : "Sound on");
      else if (action === "photo") callbacks.photo?.();
      else if (action === "autopilot") { if (city) { setPilot(!piloting); say(piloting ? "Auto drive on" : "Auto drive off"); } }
      else if (action === "lights") { lamps = !(lamps ?? atmosphere.night.value > 0.5); say(lamps ? "Headlights on" : "Headlights off"); }
      else if (action === "time") {
        if (!city) return;
        const next = TIMES[(TIMES.findIndex(item => item.id === time) + 1) % TIMES.length];
        setTime(next.id); callbacks.time?.(next.id); say(next.label);
      } else {
        const choice = GARAGE[Number(action.slice(8))];
        if (choice && choice.id !== spec.id) void select(choice.id).then(() => { callbacks.vehicle?.(choice.id); say(choice.name); }, () => {});
      }
    }
    input = attachInput(canvas, act);

    /** Moves to the closest street beside any point in the city. Returns false when no street is near. */
    async function travel(x: number, z: number, name = "", tamil = "") {
      if (!cityStream || !city) return false;
      const ticket = ++trip, size = city.tileSize, tiles = new Set(city.tiles);
      if (!tiles.has(tileId(x, z, size))) {
        // Water and empty land have no tile, so aim for the closest one that does.
        let gap = 1500, found: Point | undefined;
        for (const id of city.tiles) {
          const [i, j] = id.split("_").map(Number), px = Math.max(i * size + 1, Math.min((i + 1) * size - 1, x)), pz = Math.max(j * size + 1, Math.min((j + 1) * size - 1, z));
          const d = Math.hypot(px - x, pz - z);
          if (d < gap) { gap = d; found = [px, pz]; }
        }
        if (!found) return false;
        [x, z] = found;
      }
      const sight = landmarkAt(x, z), goal: Point = sight ? [sight.x, sight.z] : [x, z];
      [x, z] = approach(x, z);
      const streets = () => cityStream!.roads().filter(r => !replaced((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, LANDMARKS, 2));
      bound = [x, z];
      try {
      await cityStream.warm(x, z);
      if (ticket !== trip) return false;
      let arrival: Arrival | undefined;
      if (sight && sight.kind !== "bridge") arrival = { x, z, heading: facing(x, z, ...goal), gap: 0 };
      else {
        arrival = findArrival(streets(), x, z);
        // A closer street may lie across the tile edge.
        const edge = Math.min(x - Math.floor(x / size) * size, z - Math.floor(z / size) * size), far = Math.min(edge, size - Math.max(x - Math.floor(x / size) * size, z - Math.floor(z / size) * size));
        if (!arrival || arrival.gap > Math.max(20, far)) {
          await cityStream.settle(x, z);
          if (ticket !== trip) return false;
          arrival = findArrival(streets(), x, z);
        }
        // Beaches, parks and campuses: stop right beside the place instead of on a distant road.
        if (!arrival || arrival.gap > 40) arrival = findClearing(cityStream.tiles().flatMap(t => t[1]), x, z, (a, b) => cityStream!.ready(a, b) && !replaced(a, b, LANDMARKS, 5)) ?? arrival;
      }
      if (!arrival || arrival.gap > 1200) return false;
      bound = [arrival.x, arrival.z];
      await cityStream.warm(arrival.x, arrival.z);
      if (ticket !== trip) return false;
      spawn = { id: "place", name, tamil, street: "", x: arrival.x, z: arrival.z, heading: arrival.heading };
      removeZoneSign?.();
      removeZoneSign = name ? cityStream.view.showSign(name, tamil, spawn.x, spawn.z, spawn.heading) : undefined;
      traffic?.clear(spawn.x, spawn.z);
      setPilot(false);
      reset();
      return true;
      } finally { if (ticket === trip) bound = undefined; }
    }

    function size() {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, backend === "WebGPU" ? 1.5 : 1) * (city ? QUALITY[quality].scale : 1) * resolution);
      renderer.setSize(width, height, false);
      if (mode === "garage") updateView(1, 0, true);
      dirty = true;
    }
    host.append(canvas);
    resize = new ResizeObserver(size);
    resize.observe(host);
    size();
    function setQuality(value: Quality) {
      quality = value;
      resolution = 1;
      slow = steady = 0;
      pipeline?.dispose();
      pipeline = undefined;
      if (cityStream) {
        const preset = QUALITY[value];
        cityStream.setReach(preset.reach, preset.detail);
        cityStream.view.setShadows(preset.shadow, preset.radius);
        // The WebGL 2 path renders directly, without the post chain.
        if (backend === "WebGPU") pipeline = createPipeline(renderer, scene, camera, value);
      }
      size();
    }
    /** Steps internal resolution down on sustained slow frames and back up only after a long steady spell. */
    function adapt(ms: number) {
      if (options.adaptive === false || !city || ms > 250) return;
      slow = ms > 21 ? slow + ms : Math.max(0, slow - ms * 2);
      steady = ms < 17.6 ? steady + ms : 0;
      const next = slow > 1500 ? Math.max(0.6, resolution - 0.1) : steady > 20000 ? Math.min(1, resolution + 0.1) : resolution;
      if (next === resolution) return;
      resolution = next;
      slow = steady = 0;
      size();
    }
    setQuality(quality);
    await select(spec.id);
    if (traffic && quality !== "low") for (const [slot, id] of BAKED) {
      // Traffic starts with simple shapes and upgrades as the detailed models arrive.
      void bakeTraffic(id, vehicles).then(({ geometry, length }) => { if (disposed) geometry.dispose(); else { traffic?.upgrade(slot, [{ geometry, dye: "paint" }], length); dirty = true; } }, () => {});
    }
    if (traffic && quality !== "low") void populate(traffic).catch(() => {});
    /** Tamil Nadu buses, autos and two-wheelers, with people aboard. */
    async function populate(target: NonNullable<typeof traffic>) {
      const [bus, auto, bike, scooter] = await Promise.all([loadStreetParts("street-bus"), loadStreetParts("street-auto"), loadStreetParts("street-bike"), loadTrafficParts("motor-scooter", vehicles)]);
      if (disposed) return;
      const cloth = folk && riderMaterial(folk.map);
      const aboard = (id: string, seats: Partial<NonNullable<Machine["rider"]>>[] = [{}]): TrafficPart[] => {
        if (!folk || !cloth) return [];
        const base = machine(id).rider!;
        return seats.flatMap(seat => {
          const figure = createFigure(folk), pose = { ...base, ...seat };
          figure.pose(stanceOf(pose));
          const parts: TrafficPart[] = [{ geometry: bakeFigure(figure), material: cloth, dye: "cloth" }];
          if (pose.helmet) {
            const head = new Vector3();
            figure.head(head, new Quaternion());
            parts.push({ geometry: helmetGeometry().translate(head.x + SKULL.x, head.y + SKULL.y, head.z + SKULL.z), material: helmets, dye: "shell" });
          }
          figure.dispose();
          return parts;
        });
      };
      const helmets = new MeshStandardMaterial({ vertexColors: true, roughness: 0.25 });
      const passenger = { x: -0.24, hip: [0.84, 0.72], shoulder: [1.27, 0.84], hand: [0.12, 0.93, 0.45], foot: [0.1, 0.38, 0.3], shirt: undefined, nod: 0.1 } satisfies Partial<NonNullable<Machine["rider"]>>;
      target.upgrade("bus", bus, 10.8);
      target.upgrade("auto", [...auto, ...aboard("auto-rickshaw", [{}, passenger])], 2.72);
      target.upgrade("bike", [...bike, ...aboard("commuter-bike")], 2);
      target.upgrade("scooter", [...scooter.parts, ...aboard("motor-scooter")], scooter.length);
      dirty = true;
    }

    async function renderFrame() {
      await renderer.compileAsync(scene, camera);
      signal.throwIfAborted();
      if (pipeline) pipeline.render(); else renderer.render(scene, camera);
    }

    await renderFrame();
    if (failed) throw new Error("Graphics device lost during startup");
    await renderer.setAnimationLoop((time) => {
      if (disposed || failed || document.hidden) return;
      const cpuStart = performance.now();
      const frameTime = previousTime === 0 ? 0 : time - previousTime;
      previousTime = time;
      const dt = Math.min(Math.max(frameTime / 1000, 0), STEP * 4);
      if (cityStream) {
        // While travelling, stream around the destination instead of the old position.
        const eyeX = bound ? bound[0] : fixedView ? camera.position.x : driver.x, eyeZ = bound ? bound[1] : fixedView ? camera.position.z : driver.z;
        cityStream.update(eyeX,eyeZ);
        clock += dt;
        cityStream.view.animate(eyeX,eyeZ,clock);
        if (fixedView) {
          dirty = true;
          traffic?.update(eyeX,eyeZ,dt,clock);
          if (traffic) people?.update(eyeX,eyeZ,dt,traffic.edges,cityStream.features);
        }
        if (traffic && lastRoadRevision !== cityStream.revision) {
          lastRoadRevision = cityStream.revision;
          const signals: { x: number; z: number; axis: number }[] = [];
          for (const list of cityStream.features()) for (let i = 0; i < list.length; i += 5) if (list[i] === 0) signals.push({ x: list[i + 1], z: list[i + 2], axis: list[i + 4] });
          traffic.rebuild(cityStream.roads(), signals);
          dirty = true;
        }
      }
      if (mode === "driving") {
        void live?.refresh(driver.x,driver.z);
        traffic?.update(driver.x,driver.z,dt,clock);
        if (traffic && cityStream) people?.update(driver.x,driver.z,dt,traffic.edges,cityStream.features);
        adapt(frameTime);
        accumulator += dt;
        input?.read(controls);
        if (piloting && traffic) {
          if (controls.brake || Math.abs(controls.throttle) + Math.abs(controls.steer) > 0.3) { setPilot(false); callbacks.notice?.("Auto drive off"); }
          else pilot.drive(driver, traffic.edges, traffic.obstructs, controls);
        }
        while (accumulator >= STEP) {
          Object.assign(previous, driver);
          stepControls(driver, controls, spec.handling, STEP);
          if (world.step(driver, STEP, allows, cityStream?.elevation)) collisions++;
          accumulator -= STEP;
        }
        updateView(accumulator / STEP, dt);
        audio.update(driver.speed, spec.handling.topSpeed, controls.throttle);
        telemetryTime += dt;
        if (telemetryTime >= 0.125) {
          telemetryTime = 0;
          report();
        }
      } else if (mode === "garage" && city && !still && !resting) {
        showroom += dt;
        updateView(1, 0, true);
      } else if (!dirty) {
        return;
      }

      try {
        if (pipeline) pipeline.render(); else renderer.render(scene, camera);
        cpuMs = performance.now()-cpuStart;
        frames++;
      } catch {
        fail("Rendering stopped unexpectedly. Try restarting with WebGL 2.");
      }
      dirty = false;
    });

    return {
      backend,
      city,
      mapRoads: () => cityStream?.roads() ?? [],
      mapTraffic: () => live?.coverage() ?? [],
      select,
      setQuality(value: Quality) { setQuality(value); dirty = true; },
      setPilot, setTime, travel, act,
      /** Live, reused object for per-frame HUD drawing. Do not keep a reference across frames. */
      pose: () => shown,
      mapTiles: () => cityStream?.tiles() ?? [],
      setTouch(value: Partial<Touch>) { if (input) Object.assign(input.touch, value); },
      setRoute(points?: Point[]) { pilot.setRoute(points); },
      setCamera(value: CameraMode) { view.set(value); },
      setPaint(value: number) { paints.set(spec.id, value); model.setPaint?.(value); dirty = true; },
      async chooseSpawn(id: string) {
        const selected = city?.spawns.find(entry => entry.id === id);
        if (!selected || !cityStream) return;
        const ticket = ++trip;
        bound = [selected.x, selected.z];
        try { await cityStream.warm(selected.x,selected.z); } finally { if (ticket === trip) bound = undefined; }
        if (ticket !== trip) return;
        spawn = selected;
        removeZoneSign?.();
        removeZoneSign = cityStream.view.showSign(spawn.name,spawn.tamil,spawn.x,spawn.z,spawn.heading);
        reset();
      },
      start() {
        mode = "driving";
        audio.start();
        previousTime = 0;
        intro = Boolean(city) && !still;
        introAge = 0;
        reset();
        canvas.focus({ preventScroll: true });
      },
      pause() {
        mode = "paused";
        audio.quiet();
        input?.clear();
        accumulator = 0;
      },
      resume() {
        mode = "driving";
        previousTime = 0;
        accumulator = 0;
        canvas.focus({ preventScroll: true });
      },
      garage() {
        mode = "garage";
        audio.quiet();
        reset();
      },
      reset,
      /** Holds the garage scene still while something covers it, such as the trailer. */
      rest(value: boolean) { resting = value; },
      focus() { canvas.focus({ preventScroll: true }); },
      inspect() {
        return {
          ...driver,
          backend, mode, kind: spec.kind, vehicle: spec.id, piloting, quality, resolution, camera: camera.position.toArray(), cameraMode: view.mode, cpuMs, collisions, frames, city: Boolean(city), tiles: cityStream?.count ?? 0, traffic: traffic?.count ?? 0, licensed: Boolean(model.licensed), walkers: people?.near(driver.x, driver.z),
          drawCalls: renderer.info.render.drawCalls,
          triangles: renderer.info.render.triangles,
          width: canvas.width,
          height: canvas.height,
        };
      },
      // Deterministic camera placement for visual checks. Leaves the simulation frozen.
      async view(eye: [number, number, number], at: [number, number, number]) {
        mode = "paused";
        fixedView = true;
        camera.fov = 60;
        camera.updateProjectionMatrix();
        camera.position.set(...eye);
        if (cityStream) await cityStream.settle(eye[0], eye[2]);
        focus.set(...at);
        camera.lookAt(focus);
        sky.position.copy(camera.position);
        dirty = true;
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export type GameEngine = Awaited<ReturnType<typeof createEngine>>;

declare global {
  interface Window {
    chennaiDriveDiagnostics?: GameEngine["inspect"];
    chennaiDrivePilot?: GameEngine["setPilot"];
    chennaiDriveView?: GameEngine["view"];
    chennaiDrive?: GameEngine;
  }
}
