"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { type Backend, createEngine, type GameEngine, type Telemetry } from "../game/engine";
import type { Quality } from "../game/quality";
import type { TimeOfDay } from "../game/coastal-light";
import type { VehicleKind } from "../game/driving";
import type { Observation } from "../game/live-traffic";
import { CityMap, MiniMap } from "./city-map";
import type { City, Point, Spawn } from "../world/chennai";
import type { Route } from "../world/navigation";

const vehicles = [
  { kind: "car", title: "Car", detail: "Stable handling" },
  { kind: "motorcycle", title: "Motorcycle", detail: "Quick steering" },
] as const;

const presets: Quality[] = ["low", "standard", "high", "film"];

type Screen = "loading" | "garage" | "driving" | "paused" | "error";

function Key({ children }: { children: string }) {
  return <kbd>{children}</kbd>;
}

function ControlRow() {
  return (
    <div className="controls" aria-label="Keyboard controls. W A S D or arrow keys to drive, Space to brake, C to change camera, drag to look around, R to restart, Escape to pause.">
      <span><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> Drive</span>
      <span><Key>Space</Key> Brake</span>
      <span><Key>C</Key> Camera</span>
      <span><Key>R</Key> Restart</span>
      <span><Key>Esc</Key> Pause</span>
    </div>
  );
}

function direction(heading: number) {
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(heading / 45) % 8];
}

export default function Game() {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<GameEngine | null>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [screen, setScreen] = useState<Screen>("loading");
  const [vehicle, setVehicle] = useState<VehicleKind>("car");
  const [backend, setBackend] = useState<Backend>();
  const [telemetry, setTelemetry] = useState<Telemetry>();
  const [error, setError] = useState("The 3D renderer could not start.");
  const [coverage, setCoverage] = useState<Observation[]>([]);
  const [city, setCity] = useState<City>();
  const [zone, setZone] = useState<Spawn>();
  const [loadingText, setLoadingText] = useState("Loading Chennai map");
  const [quality, setQuality] = useState<Quality>("high");
  const [moving, setMoving] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [time, setTime] = useState<TimeOfDay>("morning");
  const [destination, setDestination] = useState<Point>();
  const [route, setRoute] = useState<Route>();
  const [routeStatus, setRouteStatus] = useState("");
  const navigator = useRef<Worker | null>(null);
  const routeRequest = useRef(0);
  const routeOrigin = useRef<Point | undefined>(undefined);
  const mapButton = useRef<HTMLButtonElement>(null);
  const localRoads = useCallback(() => engine.current?.mapRoads() ?? [], []);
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

  const updateTelemetry = useEffectEvent((value: Telemetry) => {
    setTelemetry(value);
    if (!destination || screen !== "driving" || mapOpen || !routeOrigin.current) return;
    if (Math.hypot(value.x-destination[0],value.z-destination[1])<19) {
      setRoute(undefined);
      setDestination(undefined);
      routeOrigin.current = undefined;
      routeRequest.current++;
      setRouteStatus("Destination reached");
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
      if (diagnosticMode) {
        window.madrasDriveDiagnostics = created.inspect;
        window.madrasDriveView = created.view;
        window.madrasDrivePilot = created.setPilot;
      }
      setBackend(created.backend);
      setQuality(created.inspect().quality);
      setTime("morning");
      setCity(created.city ?? undefined);
      setZone(created.city?.spawns[0]);
      setScreen("garage");
    }).catch((reason: unknown) => {
      if (abort.signal.aborted) return;
      if (diagnosticMode) console.warn("Madras Drive startup failed", reason);
      setError(forceWebGL
        ? "WebGL 2 could not start. Check that hardware acceleration is enabled in your browser."
        : "The 3D renderer could not start. Try starting in WebGL 2.");
      setScreen("error");
    });

    return () => {
      abort.abort();
      current?.dispose();
      if (engine.current === current) engine.current = null;
      if (window.madrasDriveDiagnostics === current?.inspect) delete window.madrasDriveDiagnostics;
      navigator.current?.terminate();
      navigator.current = null;
    };
  }, [attempt]);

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
      if(destination) askRoute(destination,[selected.x,selected.z]);
    } catch {
      setError("This neighborhood could not be loaded. Restart the renderer to try again.");
      setScreen("error");
    } finally {
      setMoving(false);
    }
  }

  function drive() {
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
    setVehicle("car");
    setBackend(undefined);
    setMapOpen(false);
    setDestination(undefined);
    setRoute(undefined);
    setRouteStatus("");
    setScreen("loading");
    setAttempt(({ id }) => ({ id: id + 1, fallback }));
  }

  const isDriving = screen === "driving";
  const garageVisible = screen === "garage" || screen === "loading";

  return (
    <main className="game" data-state={screen} data-moving={moving} data-city-loading={screen === "loading" && loadingText.startsWith("Preparing Chennai")}>
      <div ref={host} className="scene" onPointerDown={() => { if (isDriving) engine.current?.focus(); }} />
      <div className="scene-scrim" aria-hidden="true" />

      <header className="topbar">
        <div className="wordmark"><span aria-hidden="true" className="brand-mark" />MADRAS DRIVE</div>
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
          <h1 id="game-title">MADRAS<br /><em>DRIVE<span>.</span></em></h1>
          <p className="intro">{city ? "Drive real Chennai streets, from the Marina coast to Anna Nagar and beyond." : "Explore the Marina coastal driving fixture."}</p>
          {city && <div className="garage-options">
            <label>Start in <select aria-label="Starting neighborhood" value={zone?.id} disabled={moving}
              onChange={event=>void chooseZone(event.target.value)}>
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
              {vehicles.map(({ kind, title, detail }) => (
                <label key={kind} className="vehicle-option">
                  <input type="radio" name="vehicle" value={kind} checked={kind === vehicle}
                    onChange={() => { setVehicle(kind); engine.current?.select(kind); }} />
                  <span className="vehicle-selector" aria-hidden="true" />
                  <span><strong>{title}</strong><small>{detail}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="primary-button" onClick={drive} disabled={screen === "loading" || moving}>
            {screen === "loading" ? loadingText : moving ? "Loading neighborhood…" : "Start driving"}
            <span aria-hidden="true">↗</span>
          </button>
          {screen === "loading" && <p role="status" className="sr-only">Initializing the 3D renderer</p>}
        </section>
      )}

      {isDriving && (
        <section className="drive-hud" aria-label="Driving information">
          {city && telemetry && <div className="drive-map">
            <MiniMap city={city} position={telemetry} route={route} target={destination} roads={localRoads} open={openMap}/>
            {routeStatus && <span className="route-status" role="status">{routeStatus}</span>}
            <div className="traffic-label">
              {telemetry.traffic === "live" ? <a href="https://api.reclaim.city/docs/" target="_blank" rel="noreferrer">MTC speed observations via reclaim.city</a> :
              telemetry.traffic === "unavailable" ? "Traffic simulated · feed unavailable" : "Traffic simulated"}
            </div>
          </div>}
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

      {mapOpen && city && telemetry && (
        <CityMap city={city} coverage={coverage} status={routeStatus} position={telemetry} target={destination} route={route} close={closeMap} select={point=>{
          setDestination(point);
          askRoute(point,[telemetry.x,telemetry.z]);
        }}/>
      )}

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

      {(garageVisible || isDriving) && (
        <footer className="bottom-bar">
          <ControlRow />
          {city ? <span className="fixture-note"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
            {" · Microsoft footprints · modified Copernicus Sentinel data · "}<a href="https://esa-worldcover.org/en/data-access" target="_blank" rel="noreferrer">© ESA WorldCover 2021</a></span> : garageVisible && <span className="fixture-note">MARINA DRIVING PROTOTYPE</span>}
        </footer>
      )}
    </main>
  );
}
