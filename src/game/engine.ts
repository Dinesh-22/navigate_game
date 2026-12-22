import {
  ACESFilmicToneMapping, InstancedMesh, Mesh, PerspectiveCamera, PlaneGeometry, Scene,
  Texture, Vector3, WebGPURenderer, type BufferGeometry, type Material,
} from "three/webgpu";
import { createDriver, stepControls, VEHICLES, type DriverInput, type VehicleKind } from "./driving";
import { buildEnvironment } from "./environment";
import { buildFixture } from "./fixture";
import { attachInput } from "./input";
import { createPhysics, initializePhysics } from "./physics";
import { contactMaterial } from "./surfaces";
import { makeVehicle } from "./vehicle-model";
import { createCityStream, loadCity } from "./city-stream";
import { loadCityVehicle } from "./city-vehicles";
import { createCityTraffic } from "./city-traffic";
import { createLiveTraffic } from "./live-traffic";
import type { Spawn } from "../world/chennai";

export type Backend = "WebGPU" | "WebGL 2";
export type Telemetry = { speed: number; heading: number; x: number; z: number; traffic?: "live" | "simulated" | "unavailable" };
type Mode = "garage" | "driving" | "paused";

const STEP = 1 / 60;
const angularDeg = 180 / Math.PI;

type Callbacks = {
  telemetry(value: Telemetry): void;
  pause(): void;
  map?(): void;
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
  options: { forceWebGL: boolean; signal: AbortSignal; fixture?: boolean },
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
    cityStream?.dispose();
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

    const backend: Backend = "isWebGPUBackend" in renderer.backend ? "WebGPU" : "WebGL 2";
    const fixture = city ? null : buildFixture();
    const world = createPhysics(fixture ? [...fixture.buildings, ...fixture.walls] : []);
    physics = world;
    callbacks.loading?.(city ? "Preparing Chennai streets" : "Preparing driving fixture");
    if (city) cityStream = await createCityStream(scene, city, world.addWalls, signal);
    let spawn: Spawn | undefined = city?.spawns[0];
    const sky = cityStream?.view.sky ?? buildEnvironment(scene, fixture?.buildings ?? []);
    const live = city ? createLiveTraffic(city, signal) : undefined;
    if (live) traffic = createCityTraffic(scene, live.speed);
    let lastRoadRevision = -1;
    let introAge = 0;
    let intro = false;
    const controls: DriverInput = { throttle: 0, brake: false, steer: 0 };
    const camera = new PerspectiveCamera(63, 1, 0.1, city ? 780 : 610);
    const desired = new Vector3();
    const target = new Vector3();
    const focus = new Vector3();
    const driver = createDriver();
    const previous = createDriver();
    const allows = cityStream ? (x: number, z: number) => cityStream!.ready(x,z) &&
      (!traffic?.obstructs(x,z) || traffic.obstructs(driver.x,driver.z)) : undefined;
    const models = city ? {
      car: await loadCityVehicle("car",renderer).catch(() => makeVehicle("car")),
      motorcycle: await loadCityVehicle("motorcycle",renderer).catch(() => makeVehicle("motorcycle")),
    } : { car: makeVehicle("car"), motorcycle: makeVehicle("motorcycle") };
    if (spawn && cityStream) {
      await cityStream.warm(spawn.x, spawn.z);
      removeZoneSign = cityStream.view.showSign(spawn.name,spawn.tamil,spawn.x,spawn.z,spawn.heading);
    }
    const contact = new Mesh(new PlaneGeometry(1, 1), contactMaterial());
    contact.rotation.x = -Math.PI / 2;
    scene.add(models.car.group, models.motorcycle.group, contact);

    let kind: VehicleKind = "car";
    let telemetryTime = 0;
    let dirty = true;
    let collisions = 0;
    let frames = 0;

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
      const model = models[kind];
      model.group.position.set(x, elevation + 0.02, z);
      model.group.rotation.y = heading;
      const wheelTravel = previous.wheelTravel + (driver.wheelTravel - previous.wheelTravel) * alpha;
      model.animate(driver.lean, -wheelTravel / 0.35);
      contact.position.set(x, elevation + 0.012, z);
      contact.rotation.z = heading;
      if (mode === "garage" && city) {
        const yaw = heading;
        const portrait = camera.aspect < 0.85;
        const behind = portrait ? 16 : 14;
        desired.set(x+Math.sin(yaw)*behind+Math.cos(yaw)*-3, 5.1, z+Math.cos(yaw)*behind-Math.sin(yaw)*-3);
        target.set(x-Math.sin(yaw)*14-Math.cos(yaw)*9.1, 2.7, z-Math.cos(yaw)*14+Math.sin(yaw)*9.1);
      } else if (mode === "garage") {
        const portrait = camera.aspect < 0.85;
        desired.set(x + (portrait ? 4.5 : -2.2), portrait ? 4.2 : 3.55, z + 11);
        target.set(x - (portrait ? 2 : 9.5), portrait ? 1.1 : 1.9, z - 16);
      } else {
        const behind = kind === "car" ? 6.7 : 5.6;
        const dx = Math.sin(heading);
        const dz = Math.cos(heading);
        desired.set(x + dx * behind, elevation + (kind === "car" ? 2.85 : 2.67), z + dz * behind);
        target.set(x - dx * 6.6, elevation + 1.24, z - dz * 6.6);
      }
      if (intro && mode === "driving") {
        introAge += dt;
        const ratio = Math.min(1, introAge / 1.3);
        const rise = (1-ratio)**3;
        desired.y += 18*rise;
        desired.x += Math.sin(heading)*11*rise;
        desired.z += Math.cos(heading)*11*rise;
        intro = ratio < 1;
      }
      camera.position.lerp(desired, snap ? 1 : 1 - Math.exp(-7.5 * dt));
      focus.lerp(target, snap ? 1 : 1 - Math.exp(-9 * dt));
      if (mode !== "garage") {
        const fraction = world.cameraFraction(x, elevation + 1.55, z, camera.position.x, camera.position.y, camera.position.z);
        if (fraction < 1) {
          camera.position.set(
            x + (camera.position.x - x) * fraction,
            elevation + 1.55 + (camera.position.y - elevation - 1.55) * fraction,
            z + (camera.position.z - z) * fraction,
          );
        }
      }
      camera.lookAt(focus);
      sky.position.copy(camera.position);
    }

    function reset(instantView = true) {
      Object.assign(driver, createDriver());
      if (spawn) {
        driver.x = spawn.x;
        driver.z = spawn.z;
        driver.heading = spawn.heading;
      }
      Object.assign(previous, driver);
      world.reset(kind, spawn);
      accumulator = 0;
      collisions = 0;
      input?.clear();
      updateView(1, 0, instantView);
      report();
      dirty = true;
    }

    function select(next: VehicleKind) {
      kind = next;
      models.car.group.visible = kind === "car";
      models.motorcycle.group.visible = kind === "motorcycle";
      if (kind === "car") contact.scale.set(2.8, 5.3, 1);
      else contact.scale.set(1.4, 3.3, 1);
      reset();
    }

    input = attachInput(canvas, {
      pause: () => { if (mode === "driving") callbacks.pause(); },
      reset: () => { if (mode === "driving") reset(); },
      map: () => { if (mode === "driving") callbacks.map?.(); },
    });

    function size() {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, backend === "WebGPU" ? 1.5 : 1));
      renderer.setSize(width, height, false);
      if (mode === "garage") updateView(1, 0, true);
      dirty = true;
    }
    host.append(canvas);
    resize = new ResizeObserver(size);
    resize.observe(host);
    size();
    select("car");

    async function renderFrame() {
      await renderer.compileAsync(scene, camera);
      signal.throwIfAborted();
      renderer.render(scene, camera);
    }

    await renderFrame();
    if (failed) throw new Error("Graphics device lost during startup");
    await renderer.setAnimationLoop((time) => {
      if (disposed || failed || document.hidden) return;
      const frameTime = previousTime === 0 ? 0 : time - previousTime;
      previousTime = time;
      const dt = Math.min(Math.max(frameTime / 1000, 0), STEP * 4);
      if (cityStream) {
        cityStream.update(driver.x,driver.z);
        cityStream.view.animate(dt);
        if (traffic && lastRoadRevision !== cityStream.revision) {
          lastRoadRevision = cityStream.revision;
          traffic.rebuild(cityStream.roads());
          dirty = true;
        }
      }
      if (mode === "driving") {
        void live?.refresh(driver.x,driver.z);
        traffic?.update(driver.x,driver.z,dt);
        accumulator += dt;
        input?.read(controls);
        while (accumulator >= STEP) {
          Object.assign(previous, driver);
          stepControls(driver, controls, VEHICLES[kind], STEP);
          if (world.step(driver, STEP, allows, cityStream?.elevation)) collisions++;
          accumulator -= STEP;
        }
        updateView(accumulator / STEP, dt);
        telemetryTime += dt;
        if (telemetryTime >= 0.125) {
          telemetryTime = 0;
          report();
        }
      } else if (!dirty) {
        return;
      }

      try {
        renderer.render(scene, camera);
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
      setEvening(value: boolean) { cityStream?.view.setEvening(value); dirty = true; },
      async chooseSpawn(id: string) {
        const selected = city?.spawns.find(entry => entry.id === id);
        if (!selected || !cityStream) return;
        await cityStream.warm(selected.x,selected.z);
        spawn = selected;
        removeZoneSign?.();
        removeZoneSign = cityStream.view.showSign(spawn.name,spawn.tamil,spawn.x,spawn.z,spawn.heading);
        reset();
      },
      start() {
        mode = "driving";
        previousTime = 0;
        intro = Boolean(city) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        introAge = 0;
        reset();
        canvas.focus({ preventScroll: true });
      },
      pause() {
        mode = "paused";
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
        reset();
      },
      reset,
      focus() { canvas.focus({ preventScroll: true }); },
      inspect() {
        return {
          ...driver,
          backend, mode, kind, collisions, frames, city: Boolean(city), tiles: cityStream?.count ?? 0, traffic: traffic?.count ?? 0, licensed: "licensed" in models[kind],
          drawCalls: renderer.info.render.drawCalls,
          triangles: renderer.info.render.triangles,
          width: canvas.width,
          height: canvas.height,
        };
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
    madrasDriveDiagnostics?: GameEngine["inspect"];
  }
}
