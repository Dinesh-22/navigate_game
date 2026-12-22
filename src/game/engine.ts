import {
  ACESFilmicToneMapping, InstancedMesh, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SpotLight,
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
import { createCameraRig } from "./camera-rig";
import { atmosphere } from "./city-materials";
import { createPedestrians } from "./pedestrians";
import { createPilot } from "./pilot";
import { createPipeline, QUALITY, type Quality } from "./quality";
import { createLiveTraffic } from "./live-traffic";
import type { TimeOfDay } from "./coastal-light";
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
    pipeline?.dispose();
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
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.enabled = Boolean(city);

    const backend: Backend = "isWebGPUBackend" in renderer.backend ? "WebGPU" : "WebGL 2";
    const fixture = city ? null : buildFixture();
    const world = createPhysics(fixture ? [...fixture.buildings, ...fixture.walls] : []);
    physics = world;
    callbacks.loading?.(city ? "Preparing Chennai streets" : "Preparing driving fixture");
    if (city) cityStream = await createCityStream(scene, city, world.addWalls, signal);
    let spawn: Spawn | undefined = city?.spawns[0];
    const sky = cityStream?.view.sky ?? buildEnvironment(scene, fixture?.buildings ?? []);
    const live = city ? createLiveTraffic(city, signal) : undefined;
    if (live) {
      traffic = createCityTraffic(scene, live.speed);
      people = createPedestrians(scene);
    }
    const pilot = createPilot();
    let piloting = false, quality: Quality = options.quality ?? "high", resolution = 1, slow = 0, steady = 0;
    let lastRoadRevision = -1;
    let introAge = 0;
    let fixedView = false;
    let clock = 0;
    let intro = false;
    const controls: DriverInput = { throttle: 0, brake: false, steer: 0 };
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
      (!traffic?.obstructs(x,z) || traffic.obstructs(driver.x,driver.z)) : undefined;
    const models = city ? {
      car: await loadCityVehicle("car",renderer).catch(() => makeVehicle("car")),
      motorcycle: await loadCityVehicle("motorcycle",renderer).catch(() => makeVehicle("motorcycle")),
    } : { car: makeVehicle("car"), motorcycle: makeVehicle("motorcycle") };
    if (spawn && cityStream) {
      await cityStream.warm(spawn.x, spawn.z);
      cityStream.view.animate(spawn.x,spawn.z,0);
      removeZoneSign = cityStream.view.showSign(spawn.name,spawn.tamil,spawn.x,spawn.z,spawn.heading);
    }
    const contact = new Mesh(new PlaneGeometry(1, 1), contactMaterial());
    contact.rotation.x = -Math.PI / 2;
    if (city) for(const model of Object.values(models)) model.group.traverse(child=>{
      if(child instanceof Mesh) child.castShadow=child.receiveShadow=true;
    });
    scene.add(models.car.group, models.motorcycle.group, contact);

    let kind: VehicleKind = "car";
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
      const model = models[kind];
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
      const bounce = Math.sin(wheelTravel * 1.7) * Math.sin(wheelTravel * 0.63) * Math.min(Math.abs(speed) / 25, 1) * 0.008;
      model.animate(lean, -wheelTravel / 0.35, steering * 0.5 / (1 + Math.abs(speed) * 0.06), pitch, bounce);
      if (city) {
        const fx = Math.sin(heading), fz = Math.cos(heading);
        headlight.position.set(x - fx * 1.7, elevation + 0.85, z - fz * 1.7);
        headlight.target.position.set(x - fx * 16, elevation + 0.1, z - fz * 16);
        headlight.intensity = atmosphere.night.value > 0.5 ? 260 : 0;
      }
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
        let lift = 0;
        if (intro && mode === "driving") {
          introAge += dt;
          const ratio = Math.min(1, introAge / 2.6);
          lift = (1 - ratio) ** 3;
          intro = ratio < 1;
        }
        focus.copy(view.update({ x, y: elevation, z, heading, speed, steering }, kind === "motorcycle", dt, snap, lift));
        model.group.visible = view.mode !== "hood" || lift > 0.02;
        sky.position.copy(camera.position);
        return;
      }
      model.group.visible = true;
      if (camera.fov !== 63) { camera.fov = 63; camera.updateProjectionMatrix(); }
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
      world.reset(kind, spawn);
      accumulator = 0;
      collisions = 0;
      pilot.reset();
      pitch = pitchSpeed = lastSpeed = 0;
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
      camera: () => { if (mode === "driving") view.toggle(); },
      map: () => { if (mode === "driving") callbacks.map?.(); },
    });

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
    select("car");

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
        const eyeX = fixedView ? camera.position.x : driver.x, eyeZ = fixedView ? camera.position.z : driver.z;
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
        if (piloting && traffic) pilot.drive(driver, traffic.edges, traffic.obstructs, controls);
        else input?.read(controls);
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
      setPilot(value: boolean) { piloting = value; },
      setTime(value: TimeOfDay) {
        cityStream?.view.setTime(value);
        if (cityStream) renderer.toneMappingExposure = cityStream.view.exposure;
        dirty = true;
      },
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
          backend, mode, kind, quality, resolution, camera: camera.position.toArray(), cameraMode: view.mode, cpuMs, collisions, frames, city: Boolean(city), tiles: cityStream?.count ?? 0, traffic: traffic?.count ?? 0, licensed: "licensed" in models[kind],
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
    madrasDriveDiagnostics?: GameEngine["inspect"];
    madrasDrivePilot?: GameEngine["setPilot"];
    madrasDriveView?: GameEngine["view"];
  }
}
