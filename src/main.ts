import * as THREE from 'three';
import './style.css';
import { evaluate, type GameView } from './data/achievements';
import { BUILDINGS, type BuildingId } from './data/buildings';
import { costText } from './data/goods';
import { CUSTOM_ID, coreFromData, customScenario, flatMap, isMapCode, newMapId, normalizeCode, type CustomMap, type MapCore } from './data/custom';
import { DAILY_ID, dailyScore } from './data/daily';
import { campaignIndex, freeScenario, OTTERTAL, scenarioById, speciesOf, type Scenario } from './data/maps';
import { factorFrom, RIVER_INTERVAL_MS, type RiverInfo, type RiverLink } from './data/river';
import { costFor, SPECIES, type Species } from './data/species';
import { TECHS, techTable, type TechId } from './data/tech';
import { cloudConnect, cloudDelete, cloudDownload, cloudHasAccount, cloudList, cloudUpload, dailyBoard, dailySubmit, mapDownload, mapList, mapPlayed, mapUpload, riverCreate, riverInfo, riverJoin, riverLeave, riverReport, type DailyResult } from './online/cloud';
import {
  deleteLocalSave,
  deleteMap,
  loadAchievements,
  listLocalSaves,
  loadMaps,
  loadCampaign,
  loadName,
  loadRiver,
  loadSettings,
  markCampaignWon,
  readLocalSave,
  saveAchievements,
  saveName as savePlayerName,
  saveRiver,
  saveSettings,
  upsertMap,
  writeLocalSave,
  type Settings,
} from './online/saves';
import { CameraRig } from './render/camera';
import { InstanceRenderer } from './render/instances';
import { buildingGeometry } from './render/models';
import { PostFX } from './render/postfx';
import { TerrainRenderer } from './render/terrain';
import { WaterRenderer } from './render/water';
import { canPlaceAt } from './sim/buildings';
import { generateValley } from './sim/terrain';
import type { BuildingSnap, FromWorker, SimStats, ToWorker } from './sim/protocol';
import type { SaveGame, SaveMeta } from './sim/save';
import type { Outcome, Tool, Weather } from './sim/world';
import SimWorker from './sim/worker?worker';
import { Hud, messageTone, type Mode } from './ui/hud';
import { Menu, type DailyScore } from './ui/menu';
import { Sound } from './ui/sound';
import { applyDocumentLang, setLang, t, tx } from './i18n';

const params = new URLSearchParams(location.search);
applyDocumentLang();
const app = document.getElementById('app')!;
const settings: Settings = loadSettings();
if (params.has('flach')) settings.tiltShift = false;
const sound = new Sound();
sound.setVolume(settings.volume);
/** Errungenschaften und ihre Zähler, liegen im Browser */
const ach = loadAchievements();
/** Volk des laufenden Spiels, kommt mit 'ready' aus der Simulation */
let currentSpecies: Species = 'otter';
let techFor = techTable(SPECIES.otter.techs);

// --- Szene -----------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = settings.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b7d4);
scene.fog = new THREE.Fog(0x87b7d4, 160, 420);

const rig = new CameraRig(renderer.domElement, window.innerWidth / window.innerHeight);

const sun = new THREE.DirectionalLight(0xfff2d6, 2.4);
sun.position.set(60, 120, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -90;
sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90;
sun.shadow.camera.bottom = -90;
sun.shadow.camera.far = 400;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xbfe3ff, 0x5a4a30, 1.1));

const postfx = new PostFX(renderer, scene, rig.camera);
postfx.enabled = settings.tiltShift;

// Kartenobjekte, werden je Kartengröße neu gebaut
let MAP_W = 96;
let MAP_H = 96;
let terrain!: TerrainRenderer;
let water!: WaterRenderer;
let instances!: InstanceRenderer;
let base!: THREE.Mesh;

function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
  scene.remove(g);
}

function buildMap(w: number, h: number): void {
  if (terrain) {
    disposeGroup(terrain.group);
    disposeGroup(water.mesh);
    disposeGroup(instances.group);
    disposeGroup(base);
  }
  MAP_W = w;
  MAP_H = h;
  terrain = new TerrainRenderer(w, h);
  scene.add(terrain.group);
  water = new WaterRenderer(w, h);
  scene.add(water.mesh);
  instances = new InstanceRenderer(w, h);
  scene.add(instances.group);
  // Sockel unter der Karte, damit es wie ein Diorama auf dem Tisch wirkt
  base = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 2, h + 2), new THREE.MeshLambertMaterial({ color: 0x4a3a2a }));
  base.position.set(w / 2, -1, h / 2);
  base.receiveShadow = true;
  scene.add(base);
  sun.target.position.set(w / 2, 0, h / 2);
  rig.setBounds(w, h);
  ground = new Uint8Array(w * h);
  struct = new Uint8Array(w * h);
  gate = new Uint8Array(w * h);
  sink = new Uint8Array(w * h);
  depth = new Float32Array(w * h);
  occ = new Int16Array(w * h).fill(-1);
  buildings = [];
}

// Cursor-Markierung für Werkzeuge
const cursor = new THREE.Mesh(
  new THREE.BoxGeometry(1.04, 0.2, 1.04),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }),
);
cursor.visible = false;
scene.add(cursor);

// Vorschau beim Bauen
const ghostMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.65 });
const ghosts = new Map<BuildingId, THREE.Mesh>();
for (const id of Object.keys(BUILDINGS) as BuildingId[]) {
  const m = new THREE.Mesh(buildingGeometry(id), ghostMaterial);
  m.visible = false;
  scene.add(m);
  ghosts.set(id, m);
}
const footprint = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ color: 0x66ff66, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
);
footprint.rotation.x = -Math.PI / 2;
footprint.visible = false;
scene.add(footprint);

// --- Zustand vom Worker -----------------------------------------------------
let ground: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
let struct: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
let gate: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
let sink: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
let depth: Float32Array<ArrayBufferLike> = new Float32Array(0);
let rafts: Float32Array<ArrayBufferLike> = new Float32Array(0);
let raftCount = 0;
let buildings: BuildingSnap[] = [];
let occ = new Int16Array(0);
rig.heightAt = (x, z) => {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= MAP_W || cz >= MAP_H || ground.length !== MAP_W * MAP_H) return 0;
  const i = cz * MAP_W + cx;
  return ground[i] + struct[i];
};
let stats: SimStats | null = null;
// Karteneditor
let editorMode = false;
let editing: CustomMap | null = null;
let sources: { index: number; rate: number }[] = [];
let startCell = -1;
let mapWaiter: ((m: MapCore) => void) | null = null;
let running = false;
let shownOutcome: Outcome = null;
let pendingIntro: Scenario | null = null;
let lastSaved: { slot: string; data: SaveGame; meta: SaveMeta } | null = null;
buildMap(MAP_W, MAP_H);

const worker = new SimWorker();
const send = (msg: ToWorker) => worker.postMessage(msg);

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'ready':
      if (msg.w !== MAP_W || msg.h !== MAP_H) buildMap(msg.w, msg.h);
      occ.fill(-1);
      buildings = [];
      stats = null;
      shownOutcome = null;
      instances.setCitizens(new Float32Array(0), 0, performance.now() / 1000);
      instances.setRafts(new Float32Array(0), 0);
      hud.reset();
      currentSpecies = msg.species;
      techFor = techTable(SPECIES[msg.species].techs);
      instances.setSpecies(msg.species);
      hud.setSpecies(msg.species);
      // die neue Welt kennt die Flusskette noch nicht
      if (river && riverFactorNow !== 1) send({ type: 'river', factor: riverFactorNow });
      hud.setVisible(true);
      running = true;
      editorMode = msg.editor;
      if (!msg.editor) editing = null;
      achWeather = null;
      builtCount = -1;
      if (!msg.editor && !msg.loaded) {
        ach.counters.games++;
        if (msg.scenario === CUSTOM_ID) ach.counters.customPlayed++;
        saveAchievements(ach);
      }
      sound.setScene(true, true);
      hud.setEditor(msg.editor);
      updateMarks();
      if (msg.editor) {
        menu.hide();
        setSpeed(1);
        menu.toast(t('Editor: Boden formen, Quellen und Abfluss setzen. Esc öffnet das Menü zum Speichern.'));
      } else if (msg.loaded) {
        menu.hide();
        menu.toast(t('Spielstand geladen.'));
        setSpeed(1);
      } else if (pendingIntro) {
        const sc = pendingIntro;
        pendingIntro = null;
        if (sc.id !== 'frei') {
          setSpeed(0);
          menu.showIntro(sc);
        } else {
          menu.hide();
          setSpeed(1);
        }
      }
      break;
    case 'terrain':
      ground = msg.ground;
      struct = msg.struct;
      gate = msg.gate;
      sink = msg.sink;
      sources = msg.sources;
      startCell = msg.start;
      updateMarks();
      terrain.update(ground, struct);
      water.setTerrain(ground, struct);
      instances.setTerrain(ground, struct);
      break;
    case 'veg':
      instances.setVegetation(msg.trees, msg.bushes, msg.dry);
      terrain.setSoil(msg.dry);
      break;
    case 'buildings':
      buildings = msg.list;
      occ.fill(-1);
      for (const b of buildings) {
        for (let dy = 0; dy < b.size; dy++) for (let dx = 0; dx < b.size; dx++) occ[(b.y + dy) * MAP_W + b.x + dx] = b.id;
      }
      instances.setBuildings(buildings);
      hud.refreshBuilding(buildings);
      {
        let n = 0;
        for (const b of buildings) if (b.built) n++;
        if (builtCount >= 0 && n > builtCount) sound.built();
        builtCount = n;
        achDirty = true;
      }
      break;
    case 'water':
      depth = msg.depth;
      water.setWater(msg.depth, msg.vel, msg.pollution);
      instances.setCitizens(msg.citizens, msg.citizenCount, performance.now() / 1000);
      instances.setRafts(msg.rafts, msg.raftCount);
      rafts = msg.rafts;
      raftCount = msg.raftCount;
      stats = msg.stats;
      hud.setStats(stats);
      if (msg.messages.length) {
        hud.pushMessages(msg.messages);
        for (const text of msg.messages) {
          if (/erforscht\./.test(text)) sound.research();
          else sound.message(messageTone(text));
        }
      }
      applyWeatherLook(stats.weather);
      trackWeather(stats);
      if (stats.outcome !== shownOutcome) {
        shownOutcome = stats.outcome;
        if (stats.outcome === 'won') sound.win();
        else if (stats.outcome === 'lost') sound.lose();
        if (stats.outcome === 'won' && campaignIndex(stats.scenario) >= 0) markCampaignWon(stats.scenario);
        if (stats.outcome === 'lost' && stats.scenario === DAILY_ID) autoSubmitDaily();
        achDirty = true;
        if (stats.outcome && !menu.open) {
          setSpeed(0);
          menu.showEnd(stats);
        }
      }
      checkAchievements();
      break;
    case 'saved':
      onSaved(msg.slot, msg.data, msg.meta);
      break;
    case 'map':
      mapWaiter?.(msg.map);
      mapWaiter = null;
      break;
  }
};

// --- Karteneditor: Markierungen für Quellen, Abfluss und Startlager ------------
const marks = new THREE.Group();
scene.add(marks);
const sourceGeo = new THREE.CylinderGeometry(0.45, 0.3, 0.7, 12);
const sourceMat = new THREE.MeshLambertMaterial({ color: 0xbff3ff, emissive: 0x2a8fb0 });
const sinkGeo = new THREE.BoxGeometry(0.9, 0.12, 0.9);
const sinkMat = new THREE.MeshLambertMaterial({ color: 0x1b3a5c });
const startGeo = new THREE.BoxGeometry(2, 0.3, 2);
const startMat = new THREE.MeshLambertMaterial({ color: 0xffd45a });

function updateMarks(): void {
  marks.clear();
  marks.visible = editorMode;
  if (!editorMode || ground.length !== MAP_W * MAP_H) return;
  for (const s of sources) {
    const m = new THREE.Mesh(sourceGeo, sourceMat);
    m.position.set((s.index % MAP_W) + 0.5, ground[s.index] + 0.35, ((s.index / MAP_W) | 0) + 0.5);
    marks.add(m);
  }
  for (let i = 0; i < sink.length; i++) {
    if (!sink[i]) continue;
    const m = new THREE.Mesh(sinkGeo, sinkMat);
    m.position.set((i % MAP_W) + 0.5, ground[i] + 0.08, ((i / MAP_W) | 0) + 0.5);
    marks.add(m);
  }
  if (startCell >= 0) {
    const m = new THREE.Mesh(startGeo, startMat);
    m.position.set((startCell % MAP_W) + 1, ground[startCell] + 0.15, ((startCell / MAP_W) | 0) + 1);
    marks.add(m);
  }
}

/** Eigene oder geteilte Karte spielen oder im Editor öffnen */
function startCustom(map: CustomMap, editor: boolean): void {
  const sc = customScenario(map);
  pendingIntro = editor ? null : sc;
  running = false;
  editing = editor ? map : null;
  send({ type: 'init', scenario: CUSTOM_ID, seed: sc.seed, w: sc.w, h: sc.h, custom: map, editor, freeBuild: false, unlockAll: params.has('alles') });
  speed = 1;
  if (!editor && map.id.startsWith('geteilt:') && map.code) mapPlayed(map.code).catch(() => undefined);
}

/** Editor mit einem Zufallstal (Seed) oder einer flachen Karte (null) */
function startEditor(seed: number | null): void {
  const core = seed === null ? flatMap(96, 96) : coreFromData(generateValley(96, 96, seed));
  startCustom({ id: newMapId(), name: seed === null ? t('Flache Karte') : t('Tal {n}', { n: seed }), author: loadName(), goal: null, createdAt: Date.now(), ...core }, true);
}

function requestMap(): Promise<MapCore> {
  return new Promise((resolve, reject) => {
    if (!running) {
      reject(new Error('Kein Editor offen'));
      return;
    }
    mapWaiter = resolve;
    send({ type: 'exportMap' });
  });
}

// --- Spielsteuerung -----------------------------------------------------------
let speed = 1;
let speedBeforeMenu = 1;

function setSpeed(s: number): void {
  speed = s;
  send({ type: 'speed', speed: s });
  hud.setSpeed(s);
  sound.setScene(running, s === 0);
}

function startGame(scenario: string, seed: number, freeBuild: boolean, species?: Species): void {
  const sc = scenario === 'frei' ? freeScenario(seed) : scenarioById(scenario, seed);
  pendingIntro = sc;
  running = false;
  send({ type: 'init', scenario: sc.id, seed: sc.seed, w: sc.w, h: sc.h, freeBuild, unlockAll: freeBuild || params.has('alles'), species: species ?? speciesOf(sc) });
  speed = 1;
}

function openMenu(): void {
  if (menu.open) return;
  speedBeforeMenu = speed;
  setSpeed(0);
  menu.showMenu(stats);
}

function resume(): void {
  if (!running) return;
  setSpeed(speedBeforeMenu || 1);
}

function showStart(): void {
  speedBeforeMenu = 1;
  setSpeed(0);
  hud.showBuilding(null);
  menu.showStart();
}

function saveName(): string {
  return stats ? `${stats.scenarioName}, Tag ${stats.season.day}` : 'Spielstand';
}

function onSaved(slot: string, data: SaveGame, meta: SaveMeta): void {
  lastSaved = { slot, data, meta };
  if (slot.startsWith('cloud:')) {
    const n = Number(slot.slice(6));
    const waiter = cloudWaiters.get(n);
    cloudWaiters.delete(n);
    cloudUpload(n, data, meta).then(
      () => waiter?.resolve(),
      (err: Error) => waiter?.reject(err),
    );
    return;
  }
  const ok = writeLocalSave(slot, data, meta);
  if (slot !== 'auto') menu.toast(ok ? t('Gespeichert: {slot}.', { slot: tx(slotLabelFor(slot)) }) : t('Speichern fehlgeschlagen: kein Platz im Browser.'), !ok);
  menu.refreshSaves();
}

function slotLabelFor(slot: string): string {
  return slot === 'auto' ? 'Automatisch' : `Platz ${slot}`;
}

function loadData(data: SaveGame): void {
  running = false;
  pendingIntro = null;
  send({ type: 'load', data });
}

const cloudWaiters = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();

// --- Tageskarte ---------------------------------------------------------------
/** Zuletzt in die Bestenliste eingetragene Wertung, damit der Knopf nicht doppelt erscheint */
let dailyDone: { key: string; score: number } | null = null;

function currentDaily(): DailyScore | null {
  if (!stats || stats.scenario !== DAILY_ID) return null;
  const key = String(stats.seed);
  const days = stats.season.day - 1;
  const score = dailyScore(days, stats.population);
  return { key, score, days, population: stats.population, submitted: dailyDone !== null && dailyDone.key === key && dailyDone.score >= score };
}

async function submitDaily(name: string): Promise<DailyResult> {
  const cur = currentDaily();
  if (!cur) throw new Error(t('Es läuft kein Spiel auf der Tageskarte.'));
  const before = dailyDone;
  dailyDone = { key: cur.key, score: cur.score };
  try {
    const r = await dailySubmit(cur.key, name, cur.score, cur.days, cur.population);
    dailyDone = { key: cur.key, score: Math.max(r.score, cur.score) };
    if (ach.counters.lastDaily !== cur.key) {
      ach.counters.lastDaily = cur.key;
      bump('dailyDays');
    }
    return r;
  } catch (err) {
    dailyDone = before;
    throw err;
  }
}

/** Beim Untergang auf der Tageskarte die Wertung von selbst eintragen, wenn Konto und Name schon da sind */
function autoSubmitDaily(): void {
  const name = loadName();
  if (!name || !cloudHasAccount()) return;
  submitDaily(name).then(
    (r) =>
      menu.toast(
        r.improved
          ? t('Wertung eingetragen: {n} Punkte, Platz {rank} von {total}.', { n: r.score, rank: r.rank, total: r.total })
          : t('Deine beste Wertung heute bleibt {n} Punkte, Platz {rank}.', { n: r.score, rank: r.rank }),
      ),
    (err: Error) => menu.toast(`${t('Bestenliste')}: ${tx(err.message)}`, true),
  );
}

// --- Errungenschaften ---------------------------------------------------------
let achWeather: Weather | null = null;
/** weggerissene Gebäude zu Beginn der laufenden Schneeschmelze */
let floodLost = 0;
let builtCount = -1;
let achDirty = false;
let achLast = 0;

/** Blick auf das laufende Spiel für die Errungenschaften */
function gameView(): GameView | null {
  if (!stats || stats.editor || !running) return null;
  const built: Partial<Record<BuildingId, number>> = {};
  for (const b of buildings) if (b.built) built[b.def] = (built[b.def] ?? 0) + 1;
  let damCells = 0;
  let gateCells = 0;
  for (let i = 0; i < struct.length; i++) {
    if (gate[i] > 0) gateCells++;
    else if (struct[i] > 0) damCells++;
  }
  return {
    species: stats.species,
    population: stats.population,
    births: stats.births,
    deaths: stats.deaths,
    lostToFlood: stats.lostToFlood,
    mood: stats.mood,
    year: stats.season.year,
    techs: stats.techs,
    toolBonus: stats.toolBonus,
    raftTrips: stats.raftTrips,
    powerSupply: stats.power.supply,
    waterCap: stats.waterCap,
    outcome: stats.outcome,
    goalKind: stats.goal?.kind ?? null,
    built,
    damCells,
    gateCells,
  };
}

/** Wetterwechsel zählen: überstandene Dürren, Schmelzen ohne Verlust, Schlammfluten */
function trackWeather(s: SimStats): void {
  if (s.editor) return;
  const w = s.weather;
  if (achWeather === null) {
    achWeather = w;
    floodLost = s.lostToFlood;
    return;
  }
  if (w === achWeather) return;
  const prev = achWeather;
  achWeather = w;
  if (w === 'schmelze') floodLost = s.lostToFlood;
  if (s.population <= 0) return;
  if (prev === 'duerre') ach.counters.droughts++;
  else if (prev === 'schmelze' && s.lostToFlood === floodLost) ach.counters.floods++;
  else if (prev === 'schlamm') ach.counters.muds++;
  else return;
  saveAchievements(ach);
  achDirty = true;
}

/** Offene Errungenschaften prüfen, höchstens einmal je Sekunde, sofort wenn sich etwas getan hat */
function checkAchievements(force = false): void {
  const now = performance.now();
  if (!force && !achDirty && now - achLast < 1000) return;
  achLast = now;
  achDirty = false;
  const fresh = evaluate(ach, { game: gameView(), won: loadCampaign(), counters: ach.counters });
  if (!fresh.length) return;
  saveAchievements(ach);
  for (const a of fresh) menu.toastAchievement(a.title);
  sound.achievement();
}

/** Zähler erhöhen, sichern und gleich prüfen */
function bump(key: 'dailyDays' | 'mapsShared' | 'riverJoined'): void {
  ach.counters[key]++;
  saveAchievements(ach);
  checkAchievements(true);
}

// --- Flusskette ---------------------------------------------------------------
let river: RiverLink | null = loadRiver();
let riverState: RiverInfo | null = null;
/** Faktor auf die Quellen, den die Simulation gerade kennt */
let riverFactorNow = 1;

function setRiver(link: RiverLink | null): void {
  river = link;
  riverState = null;
  saveRiver(link);
  hud.setRiver(link ? link.name : null);
  if (!link && riverFactorNow !== 1) {
    riverFactorNow = 1;
    send({ type: 'river', factor: 1 });
  }
  menu.setRiverInfo(null, '');
}

/** Kette lesen, den Zufluss von oben in die Simulation geben und das Menü auffrischen */
async function riverRefresh(): Promise<void> {
  if (!river) return;
  try {
    const info = await riverInfo(river.id);
    riverState = info;
    const f = factorFrom(info.members);
    if (f !== riverFactorNow) {
      riverFactorNow = f;
      send({ type: 'river', factor: f });
    }
    menu.setRiverInfo(info, '');
  } catch (err) {
    menu.setRiverInfo(riverState, (err as Error).message);
    throw err;
  }
}

/** Eigenen Abfluss melden, solange ein Spiel läuft */
async function riverReportNow(): Promise<void> {
  if (!river || !running || !stats || stats.editor || stats.population <= 0) return;
  await riverReport(river.id, stats.outflowShare, stats.scenarioName, stats.season.day, stats.season.year, stats.population, stats.species);
}

async function riverTick(): Promise<void> {
  if (!river) return;
  try {
    await riverReportNow();
  } catch {
    // dann eben bei der nächsten Runde
  }
  await riverRefresh();
}

setInterval(() => {
  riverTick().catch(() => undefined);
}, RIVER_INTERVAL_MS);

const menu = new Menu(app, {
  onNewGame: (scenario, seed, freeBuild, species) => {
    menu.hide();
    startGame(scenario, seed, freeBuild, species);
  },
  onResume: () => resume(),
  onMainMenu: () => showStart(),
  canSave: () => running && !!stats && stats.population > 0,
  listLocal: () => listLocalSaves(),
  onSaveLocal: (slot) => send({ type: 'save', slot, name: saveName() }),
  onLoadLocal: (slot) => {
    const data = readLocalSave(slot);
    if (!data) return false;
    loadData(data);
    return true;
  },
  onDeleteLocal: (slot) => deleteLocalSave(slot),
  onCloudConnect: () => cloudConnect(),
  onCloudList: () => cloudList(),
  onCloudUpload: (slot) =>
    new Promise<void>((resolve, reject) => {
      cloudWaiters.set(slot, { resolve, reject });
      send({ type: 'save', slot: `cloud:${slot}`, name: saveName() });
    }),
  onCloudDownload: async (slot) => {
    const data = await cloudDownload(slot);
    loadData(data);
  },
  onCloudDelete: (slot) => cloudDelete(slot),
  getSettings: () => ({ ...settings }),
  campaignWon: () => loadCampaign(),
  getName: () => loadName(),
  setName: (name) => savePlayerName(name),
  dailyBoard: (key) => dailyBoard(key),
  dailyScore: () => currentDaily(),
  onDailySubmit: (name) => submitDaily(name),
  riverLink: () => river,
  onRiverCreate: async (name, player) => {
    setRiver(await riverCreate(name, player));
    bump('riverJoined');
    await riverTick();
  },
  onRiverJoin: async (code, player) => {
    setRiver(await riverJoin(code, player));
    bump('riverJoined');
    await riverTick();
  },
  onRiverLeave: async () => {
    // ohne Netz bleibt der eigene Eintrag stehen, verlassen wird die Kette trotzdem
    if (river) await riverLeave(river.id).catch(() => undefined);
    setRiver(null);
  },
  onRiverRefresh: () => riverRefresh(),
  achievements: () => ach,
  onLang: (lang) => {
    setLang(lang);
    menu.relocalize();
    hud.relocalize();
  },
  listMaps: () => loadMaps(),
  onEditorNew: (seed) => {
    menu.hide();
    startEditor(seed);
  },
  onEditorOpen: (map) => {
    menu.hide();
    startCustom(map, true);
  },
  onPlayMap: (map) => {
    menu.hide();
    startCustom(map, false);
  },
  onDeleteMap: (id) => deleteMap(id),
  onMapExport: () => requestMap(),
  onMapStore: (map) => {
    const ok = upsertMap(map);
    if (ok) editing = map;
    return ok;
  },
  onMapShare: async (map) => {
    const code = await mapUpload(map);
    const shared = { ...map, code };
    upsertMap(shared);
    editing = shared;
    bump('mapsShared');
    return code;
  },
  onMapDownload: async (code) => {
    const map = await mapDownload(code);
    upsertMap(map);
    return map;
  },
  onMapList: () => mapList(),
  editing: () => editing,
  onSettings: (s) => {
    const shadowsChanged = s.shadows !== settings.shadows;
    Object.assign(settings, s);
    saveSettings(settings);
    sound.setVolume(settings.volume);
    postfx.enabled = settings.tiltShift;
    // Schatten umschalten heißt alle Materialien neu übersetzen, das lohnt nur bei echter Änderung
    if (shadowsChanged) {
      renderer.shadowMap.enabled = settings.shadows;
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material.needsUpdate = true;
      });
    }
  },
});

const hud = new Hud(app, {
  onMode: (m) => {
    mode = m;
    updatePreview();
  },
  onSpeed: (s) => setSpeed(s),
  onDemolish: (id) => {
    const b = buildings.find((x) => x.id === id);
    if (!b) return;
    send({ type: 'demolish', cell: b.y * MAP_W + b.x });
    sound.demolish();
  },
  onResearch: (tech) => send({ type: 'research', tech }),
  onMenu: () => openMenu(),
});
let mode: Mode = hud.mode;

const skyNormal = new THREE.Color(0x87b7d4);
const skyDry = new THREE.Color(0xd9b98a);
const skyMelt = new THREE.Color(0x9fb9c9);
let shownWeather: Weather | null = null;
function applyWeatherLook(weather: Weather): void {
  if (weather === shownWeather) return;
  shownWeather = weather;
  sound.setWeather(weather);
  const c = weather === 'duerre' ? skyDry : weather === 'schmelze' ? skyMelt : skyNormal;
  (scene.background as THREE.Color).copy(c);
  scene.fog!.color.copy(c);
  sun.color.setHex(weather === 'duerre' ? 0xffd9a0 : weather === 'schmelze' ? 0xe8f0ff : 0xfff2d6);
  water.setLook(weather);
  postfx.setLook(weather);
}

// --- Zeigen und Klicken -----------------------------------------------------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const painted = new Set<number>();
let painting = false;
let hoverCell = -1;
let hoverPoint = new THREE.Vector3();
const touchDown = new Set<number>();

function pickCell(clientX: number, clientY: number): number {
  ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, rig.camera);
  const hits = raycaster.intersectObjects(terrain.group.children, false);
  if (hits.length === 0) return -1;
  const p = hits[0].point;
  // Punkt minimal in Richtung des Strahls verschieben, damit Wandtreffer
  // der richtigen Zelle zugeordnet werden
  p.addScaledVector(raycaster.ray.direction, 0.01);
  hoverPoint = p;
  const x = Math.floor(p.x);
  const y = Math.floor(p.z);
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return -1;
  return y * MAP_W + x;
}

function cellsAround(i: number, brush: number): number[] {
  const x = i % MAP_W;
  const y = (i / MAP_W) | 0;
  const r = brush - 1;
  const out: number[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      out.push(ny * MAP_W + nx);
    }
  }
  return out;
}

/** Linke obere Zelle der Grundfläche, so dass der Zeiger in der Mitte liegt */
function footprintOrigin(id: BuildingId): { x: number; y: number } {
  const size = BUILDINGS[id].size;
  return { x: Math.floor(hoverPoint.x - (size - 1) / 2), y: Math.floor(hoverPoint.z - (size - 1) / 2) };
}

/** Bis der nächste Gebäudestand kommt, gilt die Fläche schon als belegt */
function markOccupied(id: BuildingId, x: number, y: number): void {
  const size = BUILDINGS[id].size;
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) occ[(y + dy) * MAP_W + x + dx] = 32000;
  updatePreview();
}

function placementError(id: BuildingId, x: number, y: number): string | null {
  if (!SPECIES[currentSpecies].buildings.includes(id)) return `${BUILDINGS[id].name} baut das ${SPECIES[currentSpecies].name} nicht`;
  const tech = techFor[id];
  if (tech && stats && !stats.techs.includes(tech)) return `zuerst ${TECHS[tech].name} erforschen`;
  return canPlaceAt(id, x, y, MAP_W, MAP_H, occ, { ground, struct, depth, sink });
}

function updatePreview(): void {
  for (const g of ghosts.values()) g.visible = false;
  footprint.visible = false;
  cursor.visible = false;
  if (hoverCell < 0 || menu.open) return;
  if (mode.kind === 'build') {
    const id = mode.id;
    const size = BUILDINGS[id].size;
    const { x, y } = footprintOrigin(id);
    const err = placementError(id, x, y);
    const ghost = ghosts.get(id)!;
    const i = Math.min(MAP_W * MAP_H - 1, Math.max(0, y * MAP_W + x));
    const h = ground[i] + struct[i];
    ghost.position.set(x + size / 2, h, y + size / 2);
    ghost.visible = true;
    ghostMaterial.color.setHex(err ? 0xff7070 : 0xffffff);
    footprint.position.set(x + size / 2, h + 0.03, y + size / 2);
    footprint.scale.set(size, size, 1);
    (footprint.material as THREE.MeshBasicMaterial).color.setHex(err ? 0xff4040 : 0x66ff66);
    footprint.visible = true;
    hud.setHint(
      err
        ? t('Hier nicht möglich: {why}.', { why: tx(err) })
        : t('{name} setzen ({cost}).', { name: t(BUILDINGS[id].name), cost: tx(costText(costFor(BUILDINGS[id].cost, SPECIES[currentSpecies].material))) }),
      !!err,
    );
  } else if (mode.kind === 'tool') {
    const x = hoverCell % MAP_W;
    const y = (hoverCell / MAP_W) | 0;
    const brush = mode.tool === 'schleuse' || mode.tool === 'start' ? 1 : hud.brush;
    cursor.visible = true;
    cursor.scale.set(brush * 2 - 1, 1, brush * 2 - 1);
    cursor.position.set(x + 0.5, ground[hoverCell] + struct[hoverCell] + 0.12, y + 0.5);
  }
}

function applyTool(i: number): void {
  if (mode.kind !== 'tool') return;
  const tool = mode.tool;
  if (tool === 'abreissen' && occ[i] >= 0) {
    send({ type: 'demolish', cell: i });
    sound.demolish();
    return;
  }
  const brush = tool === 'schleuse' || tool === 'start' ? 1 : hud.brush;
  const cells = cellsAround(i, brush).filter((c) => !painted.has(c));
  if (cells.length === 0) return;
  for (const c of cells) painted.add(c);
  send({ type: 'edit', tool, cells, damHeight: hud.damHeight });
  sound.dig();
}

function clickAt(i: number): void {
  if (menu.open) return;
  if (mode.kind === 'build') {
    const { x, y } = footprintOrigin(mode.id);
    if (placementError(mode.id, x, y)) return;
    send({ type: 'place', id: mode.id, x, y });
    markOccupied(mode.id, x, y);
    sound.place();
    return;
  }
  if (mode.kind === 'tool') {
    painting = true;
    painted.clear();
    applyTool(i);
    return;
  }
  // Auswählen
  if (gate[i]) {
    send({ type: 'edit', tool: 'schleuse', cells: [i], damHeight: 1 });
    return;
  }
  const id = occ[i];
  hud.showBuilding(id >= 0 ? (buildings.find((b) => b.id === id) ?? null) : null);
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.shiftKey || e.ctrlKey || rig.busy || menu.open) return;
  if (e.pointerType === 'touch') {
    // kurz warten, ob ein zweiter Finger dazukommt
    const id = e.pointerId;
    const x = e.clientX;
    const y = e.clientY;
    touchDown.add(id);
    setTimeout(() => {
      if (rig.busy || !touchDown.has(id)) return;
      const i = pickCell(x, y);
      hoverCell = i;
      if (i >= 0) clickAt(i);
    }, 90);
    return;
  }
  const i = pickCell(e.clientX, e.clientY);
  hoverCell = i;
  if (i >= 0) clickAt(i);
});

window.addEventListener('pointermove', (e) => {
  if (menu.open) return;
  hoverCell = pickCell(e.clientX, e.clientY);
  updatePreview();
  if (!painting || rig.busy || hoverCell < 0) return;
  applyTool(hoverCell);
});

const endPaint = (e: PointerEvent) => {
  touchDown.delete(e.pointerId);
  painting = false;
  painted.clear();
};
window.addEventListener('pointerup', endPaint);
window.addEventListener('pointercancel', endPaint);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  switch (e.key) {
    case 'Escape':
      if (menu.open) {
        if (menu.view === 'menu' || menu.view === 'saves' || menu.view === 'settings' || menu.view === 'mapsave') {
          menu.hide();
          resume();
        }
      } else if (mode.kind !== 'select' || hud.shownBuilding >= 0) {
        hud.setMode({ kind: 'select' });
        hud.showBuilding(null);
      } else {
        openMenu();
      }
      break;
    case ' ':
      if (menu.open) return;
      e.preventDefault();
      setSpeed(speed === 0 ? 1 : 0);
      break;
    case '1':
    case '2':
    case '3':
      if (menu.open) return;
      setSpeed(Number(e.key));
      break;
  }
});

// --- Schleife ---------------------------------------------------------------
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  rig.resize(window.innerWidth / window.innerHeight);
  postfx.setSize(window.innerWidth, window.innerHeight);
});

const timer = new THREE.Timer();
function frame(): void {
  timer.update();
  const dt = Math.min(0.1, timer.getDelta());
  const now = timer.getElapsed();
  water.update(now, dt);
  instances.update(performance.now() / 1000);
  postfx.render(scene, rig.camera, now, dt);
  requestAnimationFrame(frame);
}
frame();

// --- Start ------------------------------------------------------------------
// Mit ?karte=ottertal, ?seed=12 oder ?frei geht es direkt los (auch für Tests),
// sonst zeigt das Startmenü die Kampagnenkarte im Hintergrund.
if (params.has('editor')) {
  pendingIntro = null;
  startEditor(Number(params.get('seed')) || Math.floor(Math.random() * 9000) + 100);
} else if (params.has('code')) {
  // geteilte Karte per Link: die Karte kommt aus der Cloud, solange zeigt das Startbild; klappt es nicht, bleibt das Ottertal im Hintergrund
  pendingIntro = null;
  showStart();
  const code = normalizeCode(params.get('code') ?? '');
  const fallback = (why: string) => {
    menu.toast(why, true);
    send({ type: 'init', scenario: OTTERTAL.id, seed: OTTERTAL.seed, w: OTTERTAL.w, h: OTTERTAL.h });
  };
  if (isMapCode(code)) {
    mapDownload(code).then(
      (map) => {
        upsertMap(map);
        menu.hide();
        startCustom(map, false);
      },
      (err: Error) => fallback(`${t('Karte')} ${code}: ${tx(err.message)}`),
    );
  } else fallback(t('Der Code im Link ist ungültig.'));
} else if (params.has('karte') || params.has('seed') || params.has('frei')) {
  const karte = params.get('karte');
  const seed = Number(params.get('seed')) || OTTERTAL.seed;
  // das Volk lässt sich nur im freien Spiel wählen, Kampagnenkarten bringen ihres mit
  const volk = (!karte || karte === 'frei') && params.get('volk') === 'molch' ? 'molch' : undefined;
  startGame(karte && karte !== 'frei' ? karte : 'frei', seed, params.has('frei'), volk);
  if (!karte) pendingIntro = null;
} else {
  pendingIntro = null;
  send({ type: 'init', scenario: OTTERTAL.id, seed: OTTERTAL.seed, w: OTTERTAL.w, h: OTTERTAL.h });
  showStart();
}

// Flusskette: Chip in der Leiste und erster Abgleich; ?kette=ABC234 tritt einer Kette bei
hud.setRiver(river ? river.name : null);
{
  const code = params.has('kette') ? normalizeCode(params.get('kette') ?? '') : '';
  if (params.has('kette') && !isMapCode(code)) menu.toast(t('Der Code der Flusskette im Link ist ungültig.'), true);
  if (code && isMapCode(code) && (!river || river.code !== code)) {
    riverJoin(code, loadName()).then(
      (link) => {
        setRiver(link);
        bump('riverJoined');
        if (menu.view === 'start') menu.showStart();
        menu.toast(t('Flusskette „{name}“ beigetreten.', { name: link.name }));
        return riverTick();
      },
      (err: Error) => menu.toast(`${t('Flusskette')}: ${tx(err.message)}`, true),
    );
  } else if (river) riverTick().catch(() => undefined);
}

// Für Browsertests
(window as unknown as { __waterwake: unknown }).__waterwake = {
  getStats: () => stats,
  getDaily: () => currentDaily(),
  getEditing: () => editing,
  isEditor: () => editorMode,
  exportMap: () => requestMap(),
  startEditor: (seed: number | null) => startEditor(seed),
  startCustom: (map: CustomMap, editor = false) => startCustom(map, editor),
  getBuildings: () => buildings,
  setMode: (m: Mode) => hud.setMode(m),
  place: (id: BuildingId, x: number, y: number) => {
    send({ type: 'place', id, x, y });
    markOccupied(id, x, y);
  },
  placementError,
  edit: (tool: Tool, cells: number[], h = 3) => send({ type: 'edit', tool, cells, damHeight: h }),
  setWeather: (w: Weather) => send({ type: 'weather', weather: w }),
  research: (tech: TechId) => send({ type: 'research', tech }),
  unlockAll: () => send({ type: 'unlock' }),
  setSpeed: (s: number) => setSpeed(s),
  newGame: (scenario: string, seed: number, free = false, species?: Species) => startGame(scenario, seed, free, species),
  getSpecies: () => currentSpecies,
  getRiver: () => ({ link: river, info: riverState, factor: riverFactorNow }),
  getAchievements: () => ach,
  checkAchievements: () => checkAchievements(true),
  getSound: () => sound.debug(),
  riverTick: () => riverTick(),
  save: (slot: string) => send({ type: 'save', slot, name: saveName() }),
  load: (slot: string) => {
    const data = readLocalSave(slot);
    if (data) loadData(data);
    return !!data;
  },
  lastSaved: () => lastSaved,
  rig,
  hud,
  menu,
  postfx,
  mapW: () => MAP_W,
  mapH: () => MAP_H,
  ground: () => ground,
  depth: () => depth,
  rafts: () => ({ data: rafts, count: raftCount }),
};
