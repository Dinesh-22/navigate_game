"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { GARAGE } from "../game/garage";
import type { Action } from "../game/input";
import { type Backend, createEngine, type GameEngine, type Telemetry } from "../game/engine";
import type { Quality } from "../game/quality";
import type { TimeOfDay } from "../game/coastal-light";
import type { Observation } from "../game/live-traffic";
import { CityMap, type Pick } from "./city-map";
import { MiniMap } from "./mini-map";
import { TouchControls } from "./touch-controls";
import { Trailer } from "./trailer";
import { type Atlas, loadAtlas } from "../world/atlas";
import { approach } from "../world/landmarks";
import type { City, Point, Spawn } from "../world/chennai";
import { routeCue, type Route } from "../world/navigation";

const PAINTS = [["Graphite", 0x14181b], ["Pearl", 0xe4e2da], ["Marina blue", 0x0b4a7a], ["Chilli red", 0x8e0f12], ["Marigold", 0xd98a06], ["Banana leaf", 0x1d5a34]] as const;
const CONTROLS: [string[], string][] = [
  [["W", "A", "S", "D"], "Drive"], [["Space"], "Brake"], [["Shift"], "Boost"], [["C"], "Camera"], [["B"], "Look back"], [["H"], "Horn"], [["L"], "Lights"],
  [["T"], "Time"], [["G"], "Auto drive"], [["0–9"], "Vehicle"], [["M"], "Map"], [["P"], "Photo"], [["N"], "Sound"], [["R"], "Restart"], [["Esc"], "Pause"],
];
const presets: Quality[] = ["low", "standard", "high", "film"];

type Screen = "loading" | "garage" | "driving" | "paused" | "error";

function Key({ children }: { children: string }) {
  return <kbd>{children}</kbd>;
}

function ControlRow({ all }: { all: boolean }) {
  return (
    <div className="controls" aria-label="Keyboard controls">
      {CONTROLS.filter((_, i) => all || [0, 1, 2, 3, 10, 14].includes(i)).map(([keys, label]) => <span key={label}>{keys.map(key => <Key key={key}>{key}</Key>)} {label}</span>)}
    </div>
  );
}

function direction(heading: number) {
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(heading / 45) % 8];
}

const CREDITS = [
  ["Autorickshaw", "IanWhittaker", "51e82b5a013e4eb182a5ba69cef13b5a"], ["Public Transit Bus", "magi", "a98feaf5731b48feb0434896a94fdc4e"], ["Pulsar 135 LS", "EmanuelRestrepoVelez", "36d04d99171e4d59b540c25d8650dbd5"],
  ["Casual Male", "manoeldarochadeoliveira", "caac59c9b30c4c428a3116d3f7ec8748"], ["Sari figure", "abhiaimer", "895a6682c82245058f408da36a80cb75"],
] as const;

export default function Game() {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<GameEngine | null>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [screen, setScreen] = useState<Screen>("loading");
  const [vehicle, setVehicle] = useState(GARAGE[0].id);
  const [backend, setBackend] = useState<Backend>();
  const [telemetry, setTelemetry] = useState<Telemetry>();
  const [error, setError] = useState("The 3D renderer could not start.");
  const [coverage, setCoverage] = useState<Observation[]>([]);
  const [city, setCity] = useState<City>();
  const [zone, setZone] = useState<Spawn>();
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [loadingText, setLoadingText] = useState("Loading Chennai map");
  const [quality, setQuality] = useState<Quality>("high");
  const [moving, setMoving] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [time, setTime] = useState<TimeOfDay>("morning");
  const [destination, setDestination] = useState<Point>();
  /** Pin that stays on the maps after an instant trip. */
  const [visited, setVisited] = useState<Point>();
  const [route, setRoute] = useState<Route>();
  const [routeStatus, setRouteStatus] = useState("");
  const navigator = useRef<Worker | null>(null);
  const routeRequest = useRef(0);
  const routeOrigin = useRef<Point | undefined>(undefined);
  const mapButton = useRef<HTMLButtonElement>(null);
  const [live, setLive] = useState<GameEngine>();
  const [atlas, setAtlas] = useState<Atlas>();
  const [place, setPlace] = useState({ street: "", cross: "", area: "" });
  const [notice, setNotice] = useState<{ id: number; text: string }>();
  const [photo, setPhoto] = useState(false);
  const [paint, setPaint] = useState(-1);
  const [attempt, setAttempt] = useState({ id: 0, fallback: false });

  const askRoute = useCallback((point: Point, from: Point) => {
    if (!navigator.current) {
      const worker = new Worker(new URL("../workers/navigation.ts",import.meta.url));
      navigator.current = worker;
      worker.onmessage = (event: MessageEvent<{id:number;route:Route|null}>) => {
        if (event.data.id !== routeRequest.current) return;
        setRoute(event.data.route ?? undefined);
        setRouteStatus(event.data.route ? "" : "No connected road found near the destination.");
      };
      worker.onerror = () => setRouteStatus("The navigation graph could not be loaded.");
    }
    routeOrigin.current = from;
    setRouteStatus("Finding route…");
    navigator.current.postMessage({id: ++routeRequest.current, from, to: point});
  }, []);

  const say = useCallback((text: string) => setNotice(current => ({ id: (current?.id ?? 0) + 1, text })), []);
  const located = useRef<Point>([1e9, 1e9]);
  const clearRoute = useCallback(() => {
    setRoute(undefined);
    setDestination(undefined);
    setRouteStatus("");
    routeOrigin.current = undefined;
    routeRequest.current++;
  }, []);
  const updateTelemetry = useEffectEvent((value: Telemetry) => {
    setTelemetry(value);
    if (atlas && Math.hypot(value.x - located.current[0], value.z - located.current[1]) > 4) {
      located.current = [value.x, value.z];
      const next = atlas.locate(value.x, value.z);
      if (next.street !== place.street || next.cross !== place.cross || next.area !== place.area) setPlace(next);
    }
    if (!destination || screen !== "driving" || mapOpen || !routeOrigin.current) return;
    if (Math.hypot(value.x-destination[0],value.z-destination[1])<19) {
      clearRoute();
      say("Destination reached");
    } else if (Math.hypot(value.x-routeOrigin.current[0],value.z-routeOrigin.current[1])>135) {
      askRoute(destination,[value.x,value.z]);
    }
  });

  useEffect(() => {
    if (!host.current) return;
    const abort = new AbortController();
    const query = new URLSearchParams(window.location.search);
    const diagnosticMode = query.get("diagnostics") === "1";
    const forceWebGL = attempt.fallback || (attempt.id === 0 && query.get("renderer") === "webgl");
    let current: GameEngine | undefined;

    void createEngine(host.current, { forceWebGL, signal: abort.signal, fixture: query.get("fixture")==="1",
      quality: presets.find(preset => preset === query.get("quality")), adaptive: !diagnosticMode }, {
      map() {
        if (!engine.current?.city) return;
        engine.current.pause();
        setCoverage(engine.current.mapTraffic());
        setMapOpen(true);
      },
      loading: setLoadingText,
      notice: say,
      vehicle: setVehicle,
      time: setTime,
      photo: () => setPhoto(value => !value),
      telemetry: value => updateTelemetry(value),
      pause() {
        engine.current?.pause();
        setScreen("paused");
      },
      error(message) {
        setError(message);
        setScreen("error");
      },
    }).then((created) => {
      if (abort.signal.aborted) {
        created.dispose();
        return;
      }
      current = created;
      engine.current = created;
      setLive(created);
      if (created.city) loadAtlas().then(value => { if (!abort.signal.aborted) setAtlas(value); }, () => {});
      if (diagnosticMode) {
        window.chennaiDriveDiagnostics = created.inspect;
        window.chennaiDriveView = created.view;
        window.chennaiDrivePilot = created.setPilot;
        window.chennaiDrive = created;
      }
      setBackend(created.backend);
      setQuality(created.inspect().quality);
      setTime("morning");
      setCity(created.city ?? undefined);
      setZone(created.city?.spawns[0]);
      setScreen("garage");
    }).catch((reason: unknown) => {
      if (abort.signal.aborted) return;
      if (diagnosticMode) console.warn("Chennai Drive startup failed", reason);
      setError(forceWebGL
        ? "WebGL 2 could not start. Check that hardware acceleration is enabled in your browser."
        : "The 3D renderer could not start. Try starting in WebGL 2.");
      setScreen("error");
    });

    return () => {
      abort.abort();
      current?.dispose();
      if (engine.current === current) engine.current = null;
      if (window.chennaiDriveDiagnostics === current?.inspect) delete window.chennaiDriveDiagnostics;
      navigator.current?.terminate();
      navigator.current = null;
    };
  }, [attempt, say]);

  useEffect(() => { engine.current?.setRoute(route?.points); }, [route, live]);
  useEffect(() => { live?.rest(trailerOpen); }, [trailerOpen, live]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 1900);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (screen === "paused") resumeButton.current?.focus();
  }, [screen]);

  function openMap() {
    if (!city) return;
    if (screen==="driving") engine.current?.pause();
    setCoverage(engine.current?.mapTraffic() ?? []);
    setMapOpen(true);
  }

  function closeMap() {
    setMapOpen(false);
    if (screen==="driving") engine.current?.resume();
    else mapButton.current?.focus();
  }

  async function chooseZone(id: string) {
    const selected=city?.spawns.find(option=>option.id===id);
    if(!selected) return;
    setMoving(true);
    try {
      await engine.current?.chooseSpawn(id);
      setZone(selected);
      setVisited(undefined);
      if(destination) askRoute(destination,[selected.x,selected.z]);
    } catch {
      setError("This neighborhood could not be loaded. Restart the renderer to try again.");
      setScreen("error");
    } finally {
      setMoving(false);
    }
  }

  async function goTo({ name, tamil, point }: Pick) {
    setMoving(true);
    try {
      const arrived = await engine.current?.travel(point[0], point[1], name, tamil);
      if (!arrived) { setRouteStatus("No drivable street near there. Pick a spot on land."); return; }
      clearRoute();
      setVisited(point);
      setZone({ id: "place", name, tamil, street: "", x: point[0], z: point[1], heading: 0 });
      setMapOpen(false);
      drive();
      say(name);
    } catch {
      setRouteStatus("That place could not be loaded. Check the connection and try again.");
    } finally {
      setMoving(false);
    }
  }

  function pickVehicle(id: string) {
    setVehicle(id);
    setPaint(-1);
    setMoving(true);
    engine.current?.select(id).catch(() => say("That vehicle could not be loaded")).finally(() => setMoving(false));
  }

  function drive() {
    setPhoto(false);
    engine.current?.start();
    setScreen("driving");
  }

  function pause() {
    engine.current?.pause();
    setScreen("paused");
  }

  function resume() {
    engine.current?.resume();
    setScreen("driving");
  }

  function garage() {
    engine.current?.garage();
    setScreen("garage");
  }

  function retry(fallback: boolean) {
    setVehicle(GARAGE[0].id);
    setLive(undefined);
    setBackend(undefined);
    setMapOpen(false);
    setDestination(undefined);
    setRoute(undefined);
    setRouteStatus("");
    setScreen("loading");
    setAttempt(({ id }) => ({ id: id + 1, fallback }));
  }

  const isDriving = screen === "driving";
  const cue = route && telemetry && routeCue(route.points, [telemetry.x, telemetry.z]);
  const press = (action: Action) => { engine.current?.act(action); engine.current?.focus(); };
  const garageVisible = screen === "garage" || screen === "loading";

  return (
    <main className="game" data-state={screen} data-photo={photo && isDriving} data-moving={moving} data-city-loading={screen === "loading" && loadingText.startsWith("Preparing Chennai")}>
      <div ref={host} className="scene" onPointerDown={() => { if (isDriving) engine.current?.focus(); }} />
      <div className="scene-scrim" aria-hidden="true" />

      <header className="topbar">
        <div className="wordmark"><span aria-hidden="true" className="brand-mark" />CHENNAI DRIVE</div>
        <div className="route-label"><span className="route-dot" />{zone?.name ?? "Marina Coast"}<span className="route-divider" />CHENNAI</div>
        <div className="top-actions">
          {backend && <span className="backend" aria-label={`Renderer ${backend}`}>{backend}</span>}
          {city && <button className="quiet-button" ref={mapButton} onClick={openMap}>City map</button>}
          {isDriving && <button className="quiet-button" onClick={pause}>Pause <span aria-hidden="true">Ⅱ</span></button>}
        </div>
      </header>

      {garageVisible && (
        <section className="garage" aria-labelledby="game-title">
          <p lang="ta" className="tamil-title">{zone?.tamil ?? "சென்னைக் கடற்கரை"}</p>
          <h1 id="game-title">CHENNAI<br /><em>DRIVE<span>.</span></em></h1>
          <p className="intro">{city ? "Ten machines and the real streets of Chennai. Open the city map to jump to any place." : "Explore the Marina coastal driving fixture."}</p>
          {city && <div className="garage-options">
            <label>Start in <select aria-label="Starting neighborhood" value={zone?.id} disabled={moving}
              onChange={event=>void chooseZone(event.target.value)}>
              {zone?.id === "place" && <option value="place" disabled>{zone.name}</option>}
              {city.spawns.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}
            </select></label>
            <label>Time <select aria-label="Time of day" value={time} disabled={moving || screen === "loading"} onChange={event=>{
              const next=event.target.value as TimeOfDay;
              engine.current?.setTime(next);setTime(next);
            }}>
              <option value="morning">Early morning</option><option value="midday">Midday</option>
              <option value="golden">Golden hour</option><option value="night">Night</option>
            </select></label>
            <label>Graphics <select aria-label="Graphics quality" value={quality} disabled={moving || screen === "loading"} onChange={event=>{
              const next=event.target.value as Quality;
              engine.current?.setQuality(next);setQuality(next);
            }}>
              <option value="low">Low</option><option value="standard">Standard</option><option value="high">High</option><option value="film">Film</option>
            </select></label>
          </div>}
          <fieldset disabled={screen === "loading" || moving} className="vehicle-picker">
            <legend>Choose your vehicle</legend>
            <div className="vehicle-options">
              {GARAGE.map((item) => (
                <label key={item.id} className="vehicle-option">
                  <input type="radio" name="vehicle" value={item.id} checked={item.id === vehicle} onChange={() => pickVehicle(item.id)} />
                  <span><strong>{item.name}</strong><small>{item.detail}</small></span>
                </label>
              ))}
            </div>
            {city && GARAGE.find(item => item.id === vehicle)?.kind === "car" && <div className="paint-picker" role="group" aria-label="Paint colour">
              {PAINTS.map(([name, color], i) => <button type="button" key={name} aria-label={name} title={name} aria-pressed={paint === i} style={{ background: `#${color.toString(16).padStart(6, "0")}` }}
                onClick={() => { setPaint(i); engine.current?.setPaint(color); }} />)}
            </div>}
          </fieldset>
          <div className="garage-actions">
            <button className="primary-button" onClick={drive} disabled={screen === "loading" || moving}>
              {screen === "loading" ? loadingText : moving ? "Loading neighborhood…" : "Start driving"}
              <span aria-hidden="true">↗</span>
            </button>
            <button className="trailer-button" onClick={() => setTrailerOpen(true)}><span aria-hidden="true">▶</span> Watch trailer</button>
          </div>
          {screen === "loading" && <p role="status" className="sr-only">Initializing the 3D renderer</p>}
        </section>
      )}

      {isDriving && (
        <section className="drive-hud" aria-label="Driving information">
          {city && live && telemetry && <div className="drive-map">
            {cue && <div className="route-cue"><b aria-hidden="true">{cue.symbol}</b><span>{cue.text}</span><em>{cue.metres >= 1000 ? `${(cue.metres / 1000).toFixed(1)} km` : `${Math.round(cue.metres / 10) * 10} m`}</em></div>}
            {routeStatus && <span className="route-status" role="status">{routeStatus}</span>}
            <div className="drive-place">
              <MiniMap city={city} engine={live} atlas={atlas} route={route} target={destination ?? visited} open={openMap} />
              {place.street || place.area ? <div className="street-name"><strong>{place.street || place.area}</strong>
                <span>{[place.cross && place.street && `at ${place.cross}`, place.street && place.area].filter(Boolean).join(", ")}</span></div> : null}
            </div>
            {telemetry.traffic === "live" && <div className="traffic-label"><a href="https://api.reclaim.city/docs/" target="_blank" rel="noreferrer">MTC speed observations via reclaim.city</a></div>}
          </div>}
          {live && <TouchControls engine={live} press={press} />}
          <div className="heading">
            <span className="heading-tick" />
            <strong>{direction(telemetry?.heading ?? 0)}</strong>
            <span className="heading-tick" />
          </div>
          <div className="speed">
            <output aria-label="Speed">{String(telemetry?.speed ?? 0).padStart(2, "0")}</output>
            <span>KM/H</span>
          </div>
        </section>
      )}

      {notice && isDriving && <div key={notice.id} className="notice" role="status">{notice.text}</div>}

      {mapOpen && city && telemetry && (
        <CityMap city={city} atlas={atlas} coverage={coverage} status={routeStatus} position={telemetry} target={destination ?? visited} route={route} busy={moving} close={closeMap}
          travel={pick => void goTo(pick)} navigate={({ point }) => { const stop = approach(...point); setDestination(stop); askRoute(stop, [telemetry.x, telemetry.z]); }} />
      )}

      {trailerOpen && <Trailer close={() => setTrailerOpen(false)} />}

      {screen === "paused" && !mapOpen && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="pause-heading"
            onKeyDown={(event) => {
              if (event.key === "Escape") resume();
              if (event.key !== "Tab") return;
              const buttons = event.currentTarget.querySelectorAll("button");
              const first = buttons[0];
              const last = buttons[buttons.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
              }
            }}>
            <h1 id="pause-heading">Drive paused</h1>
            <button ref={resumeButton} className="primary-button" onClick={resume}>Resume <span aria-hidden="true">↗</span></button>
            <button className="secondary-button" onClick={drive}>Restart drive</button>
            <button className="secondary-button" onClick={garage}>Choose vehicle</button>
            <details className="credits"><summary>Model credits</summary>
              <p>Street models under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, adapted for this game: {CREDITS.map(([name, author, id], i) => <span key={id}>{i > 0 && ", "}<a href={`https://sketchfab.com/3d-models/${id}`} target="_blank" rel="noreferrer">{name}</a> by {author}</span>)}. Other vehicles by tevy.dev, CC0.</p>
            </details>
          </section>
        </div>
      )}

      {screen === "error" && (
        <div className="modal-backdrop">
          <section className="modal" aria-labelledby="error-heading">
            <h1 id="error-heading">Renderer unavailable</h1>
            <p role="alert">{error}</p>
            <button className="primary-button" onClick={() => retry(false)}>Restart renderer <span aria-hidden="true">↗</span></button>
            <button className="secondary-button" onClick={() => retry(true)}>Start with WebGL 2</button>
          </section>
        </div>
      )}

      {(garageVisible || isDriving) && !(photo && isDriving) && (
        <footer className="bottom-bar">
          <ControlRow all={isDriving && Boolean(city)} />
          {city ? <span className="fixture-note"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
            {" · Microsoft footprints · modified Copernicus Sentinel data · "}<a href="https://esa-worldcover.org/en/data-access" target="_blank" rel="noreferrer">© ESA WorldCover 2021</a></span> : garageVisible && <span className="fixture-note">MARINA DRIVING PROTOTYPE</span>}
        </footer>
      )}
    </main>
  );
}
