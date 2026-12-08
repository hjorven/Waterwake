import { BUILDINGS, CATEGORY_LABEL, DAM_WOOD_PER_LEVEL, DRINK_SPOTS, GATE_WOOD, type BuildingCategory, type BuildingId } from '../data/buildings';
import { costText, FOODS, GOOD_LABEL, GOODS, type Good, type Stock } from '../data/goods';
import { EDITOR_SOURCE_RATE } from '../data/custom';
import { DAILY_ID, dailyScore } from '../data/daily';
import { costFor, SPECIES, type Species, type SpeciesDef } from '../data/species';
import { TECH_ORDER, TECHS, requiredFor, techTable, type TechId } from '../data/tech';
import type { BuildingSnap, SimStats } from '../sim/protocol';
import { MAX_DAM, MAX_DIKE, WEATHER_INFO, type Tool, type Weather } from '../sim/world';
import { locale, t, tx } from '../i18n';
import { goalLabel, speciesWord } from './words';

export type Mode = { kind: 'select' } | { kind: 'build'; id: BuildingId } | { kind: 'tool'; tool: Tool };

export interface HudCallbacks {
  onMode(mode: Mode): void;
  onSpeed(speed: number): void;
  onDemolish(buildingId: number): void;
  onResearch(tech: TechId): void;
  onMenu(): void;
}

type Tab = BuildingCategory | 'forschung' | 'wasserbau' | 'gelaende' | 'editor';

const SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

export const ICONS: Record<string, string> = {
  huette: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  pumpe: '<circle cx="9" cy="12" r="5"/><path d="M9 7v10M4 12h10"/><path d="M14 12h6v-4"/>',
  tank: '<rect x="5" y="4" width="14" height="16" rx="3"/><path d="M5 9h14M5 15h14"/>',
  sammler: '<path d="M4 10h16l-2 10H6z"/><path d="M8 10a4 4 0 0 1 8 0"/><circle cx="10" cy="15" r="1"/><circle cx="14" cy="15" r="1"/>',
  holzfaeller: '<path d="M13 3l8 8-4 4-8-8z"/><path d="M11 11l-8 8 2 2 8-8"/>',
  foerster: '<path d="M12 21v-9"/><path d="M12 12c-4 0-6-3-6-6 3 0 6 2 6 6z"/><path d="M12 12c4 0 6-3 6-6-3 0-6 2-6 6z"/>',
  lager: '<path d="M3 9l9-5 9 5v11H3z"/><path d="M3 9h18M9 20v-7h6v7"/>',
  badesteg: '<path d="M3 10h13"/><path d="M5 10v9M9 10v9M13 10v9"/><path d="M16 10v6"/><path d="M3 20c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  musikplatz: '<ellipse cx="12" cy="8" rx="7" ry="3"/><path d="M5 8v8c0 1.7 3.1 3 7 3s7-1.3 7-3V8"/><path d="M8 3l2 4M16 3l-2 4"/>',
  heiler: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M12 12v6M9 15h6"/>',
  brunnen: '<path d="M4 20V9h16v11"/><path d="M2 9l10-6 10 6"/><path d="M8 20v-5a4 4 0 0 1 8 0v5"/>',
  zisterne: '<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3v10c0 1.7-3.6 3-8 3s-8-1.3-8-3z"/><path d="M4 7c0 1.7 3.6 3 8 3s8-1.3 8-3M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  wasserrad: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7"/>',
  laufrad: '<circle cx="12" cy="11" r="8"/><path d="M4 21h16"/><circle cx="12" cy="11" r="2"/><path d="M10 13l-2 4M14 13l2 4"/>',
  pumpwerk: '<rect x="3" y="10" width="12" height="10" rx="1"/><path d="M6 10V6h3v4"/><circle cx="18" cy="8" r="3"/><path d="M15 15h6v-4"/>',
  sandfilter: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M4 14h16"/><path d="M8 17v2M12 17v2M16 17v2"/>',
  pfahlhaus: '<path d="M4 12l8-6 8 6"/><path d="M6 11v5h12v-5"/><path d="M8 16v5M16 16v5M12 16v5"/>',
  langhaus: '<path d="M3 10l9-5 9 5"/><path d="M4 10v10h16V10"/><path d="M8 20v-5h3v5M13 20v-5h3v5"/>',
  bibliothek: '<path d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-7a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h7z"/>',
  schule: '<path d="M3 11 12 6l9 5"/><path d="M5 10v9h14v-9"/><path d="M12 6V3"/><path d="M10 19v-4h4v4"/>',
  sternwarte: '<path d="M4 20h16"/><path d="M6 20V10a6 6 0 0 1 12 0v10"/><path d="M12 10l6-6"/><circle cx="18" cy="4" r="1" fill="currentColor"/>',
  saegewerk: '<circle cx="9" cy="13" r="6"/><circle cx="9" cy="13" r="1.5"/><path d="M15 13h6M18 10l3 3-3 3"/>',
  werkstatt: '<path d="M14 4l6 6-2 2-6-6z"/><path d="M12 6l-8 8 2 2 8-8"/><path d="M4 20h16"/>',
  kraeutergarten: '<path d="M12 21v-8"/><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5z"/><path d="M12 13c3 0 5-2 5-5-3 0-5 2-5 5z"/><path d="M4 21h16"/>',
  fischer: '<path d="M3 12c4-5 10-5 14 0-4 5-10 5-14 0z"/><path d="M17 12l4-3v6z"/><circle cx="7" cy="11" r="1" fill="currentColor"/>',
  fischteich: '<ellipse cx="12" cy="14" rx="9" ry="5"/><path d="M8 14c1.5-2 4-2 5.5 0"/><path d="M13.5 14l2-1.5v3z"/><path d="M5 9V6M8 10V5"/>',
  beerengaertner: '<circle cx="9" cy="15" r="2.5"/><circle cx="15" cy="15" r="2.5"/><circle cx="12" cy="10" r="2.5"/><path d="M12 7V3"/><path d="M4 21h16"/>',
  feld: '<path d="M12 21V8"/><path d="M12 12c-3 0-4-2-4-4 2 0 4 1 4 4zM12 12c3 0 4-2 4-4-2 0-4 1-4 4zM12 16c-3 0-4-2-4-4 2 0 4 1 4 4zM12 16c3 0 4-2 4-4-2 0-4 1-4 4z"/>',
  baeckerei: '<path d="M4 12c0-3 4-5 8-5s8 2 8 5v7H4z"/><path d="M8 11v2M12 10v2M16 11v2"/>',
  lagerfeuer: '<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 1-5 1-8z"/><path d="M3 21h18"/>',
  beerenschenke: '<path d="M5 8h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M15 11h3a2 2 0 0 1 0 4h-3"/><path d="M5 8c0-2 2-3 5-3s5 1 5 3"/>',
  statue: '<circle cx="12" cy="6" r="2.5"/><path d="M9 10h6l1 6H8z"/><path d="M6 20h12v-4H6z"/>',
  spielplatz: '<path d="M3 20h18"/><path d="M6 20V8l10 8"/><path d="M6 12h4M6 16h6"/>',
  aussichtsturm: '<path d="M8 21l2-18h4l2 18"/><path d="M6 9h12M5 15h14"/><path d="M4 21h16"/>',
  wissen: '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M8 13a5 5 0 1 1 8 0c-1 1-1.5 2-1.5 3h-5c0-1-.5-2-1.5-3z"/>',
  nahrung: '<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M12 12V5"/><path d="M12 5c2 0 3 1 4 2"/>',
  bretter: '<path d="M3 8h18v4H3z"/><path d="M3 14h18v4H3z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  strom: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  krank: '<circle cx="12" cy="12" r="9"/><path d="M8 9l2 2M10 9l-2 2M14 9l2 2M16 9l-2 2"/><path d="M9 16c1.5-1.5 4.5-1.5 6 0"/>',
  damm: '<path d="M3 20h18M4 20V9h16v11M4 14h16M9 9v5M14 14v6"/>',
  deich: '<path d="M3 20h18M4 20c2-8 14-8 16 0"/>',
  schleuse: '<path d="M5 4v16M19 4v16M8 8h8v8H8z"/><path d="M12 8v8"/>',
  abreissen: '<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/>',
  anheben: '<path d="M3 20h18"/><path d="M12 16V5"/><path d="M7 10l5-5 5 5"/>',
  absenken: '<path d="M3 20h18"/><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/>',
  select: '<path d="M5 3l14 9-6 1-3 6z"/>',
  otter: '<circle cx="12" cy="12" r="7"/><circle cx="9.5" cy="11" r="1" fill="currentColor"/><circle cx="14.5" cy="11" r="1" fill="currentColor"/><path d="M10 15c1 1 3 1 4 0"/><path d="M6 7l2 2M18 7l-2 2"/>',
  mood: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/><path d="M8 14c1.5 2 6.5 2 8 0"/>',
  moodBad: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/><path d="M8 16c1.5-2 6.5-2 8 0"/>',
  holz: '<rect x="3" y="9" width="18" height="6" rx="3"/><circle cx="6" cy="12" r="1.5"/>',
  stein: '<path d="M4 17l3-8h9l4 8z"/><path d="M7 9l4 8M16 9l-3 8"/>',
  algen: '<path d="M6 21c0-6 2-9 2-15"/><path d="M12 21c0-5 2-8 2-13"/><path d="M18 21c0-6-2-9-2-14"/>',
  molch: '<path d="M3 16c3 0 4-5 8-5s5 5 8 5"/><circle cx="18" cy="9" r="3"/><path d="M6 15l-2 3M9 13l-1 3M13 13l1 3M16 15l2 3"/>',
  molchlager: '<path d="M3 20h18"/><path d="M5 20v-8h14v8"/><path d="M8 12V8h8v4"/><path d="M5 16h14"/>',
  molchhoehle: '<path d="M3 20h18"/><path d="M4 20a8 8 0 0 1 16 0"/><path d="M9 20a3 3 0 0 1 6 0"/>',
  grotte: '<path d="M2 20h20"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M11 20a5 5 0 0 1 10 0"/><path d="M7 20a2 2 0 0 1 4 0"/>',
  steinbruch: '<path d="M3 20h18"/><path d="M5 20l3-7 4 3 3-6 4 10"/><path d="M15 4l4 4M19 4l-4 4"/>',
  kiesbecken: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M4 13h16"/><circle cx="8" cy="17" r="1" fill="currentColor"/><circle cx="12" cy="17" r="1" fill="currentColor"/><circle cx="16" cy="17" r="1" fill="currentColor"/><path d="M12 4v4"/>',
  algenfarm: '<path d="M4 20V8M20 20V8"/><path d="M4 10h16M4 15h16"/><path d="M8 10v4M12 10v4M16 10v4M8 15v4M12 15v4M16 15v4"/>',
  laichplatz: '<path d="M3 20c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M7 16V7M12 16V5M17 16V8"/><circle cx="9.5" cy="13" r="1.5"/><circle cx="14.5" cy="12" r="1.5"/>',
  beeren: '<circle cx="9" cy="14" r="3"/><circle cx="15" cy="14" r="3"/><circle cx="12" cy="9" r="3"/><path d="M12 6V3"/>',
  wasser: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
  normal: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  schmelze: '<path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/>',
  duerre: '<circle cx="12" cy="8" r="4"/><path d="M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  schlamm: '<path d="M3 10c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><circle cx="7" cy="19" r="1" fill="currentColor"/><circle cx="12" cy="20" r="1" fill="currentColor"/><circle cx="17" cy="19" r="1" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4l12 8-12 8z"/>',
  schnell: '<path d="M4 4l8 8-8 8M12 4l8 8-8 8"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  ziel: '<path d="M5 21V4"/><path d="M5 4h12l-3 4 3 4H5"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3"/><path d="M8 21v-7h8v7"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 18z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  river: '<path d="M3 7c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/><path d="M3 13c3 0 3 2 6 2s3-2 6-2 3 2 6 2"/><path d="M12 16v5"/><path d="M9 18l3 3 3-3"/>',
  flood: '<path d="M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  medal: '<circle cx="12" cy="14" r="5"/><path d="M9 3l3 6 3-6"/><path d="M7 3h4M13 3h4"/><path d="M12 12v4"/>',
  sound: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3"/><path d="M12 13v4M8 21h8M10 17h4v4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h3M13 14h3M8 18h3"/>',
  quelle: '<circle cx="12" cy="12" r="3"/><path d="M3 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M12 3v4M7 5l2 2M17 5l-2 2"/>',
  senke: '<path d="M3 6c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M12 10v9"/><path d="M8 15l4 4 4-4"/>',
  editor: '<path d="M4 20h16"/><path d="M6 20V10l4-4 4 4 4-4v14"/>',
};

/** Tonfall einer Meldung aus der Simulation: schlecht, gut oder neutral */
export function messageTone(text: string): 'bad' | 'good' | '' {
  if (/verdurstet|verhungert|Dürre|Nicht genug|Kein |vertrocknet|aufgebraucht|Hochwasser|weggerissen|ertrunken|gestorben|ausgelöscht|krank|verschmutzt|Schlammflut|eingegangen|Holz ist alle|Stein ist alle|warten auf|Ohne Arbeiter|nicht genug Wissen|zuerst|sitzt fest/.test(text)) return 'bad';
  if (/geboren|geschlüpft|Ziel erreicht|fertig\.|wieder gesund|erforscht\./.test(text)) return 'good';
  return '';
}

export function icon(name: string): string {
  return `${SVG_OPEN}${ICONS[name] ?? ''}</svg>`;
}

interface Item {
  key: string;
  label: string;
  icon: string;
  cost: string;
  desc: string;
  mode: Mode;
  /** Forschungskarte */
  tech?: TechId;
}

/** Wasserbau-Werkzeuge mit Kosten im Baustoff des Volkes (Holz oder Stein) */
function waterItems(material: Good = 'holz'): Item[] {
  const good = t(GOOD_LABEL[material]);
  return [
    {
      key: 'damm',
      label: t('Damm'),
      icon: 'damm',
      cost: t('{n} {good} je Stufe', { n: DAM_WOOD_PER_LEVEL, good }),
      desc: t('Hält Wasser komplett zurück, bis zu {max} Stufen hoch. Ziehen malt eine Linie.', { max: MAX_DAM }),
      mode: { kind: 'tool', tool: 'damm' },
    },
    {
      key: 'deich',
      label: t('Deich'),
      icon: 'deich',
      cost: t('Erde, kostenlos'),
      desc: t('Aufgeschütteter Erdwall bis {max} Stufen. Schützt vor Hochwasser, sehr hohes Wasser läuft darüber.', { max: MAX_DIKE }),
      mode: { kind: 'tool', tool: 'deich' },
    },
    {
      key: 'schleuse',
      label: t('Schleusentor'),
      icon: 'schleuse',
      cost: `${GATE_WOOD} ${good}`,
      desc: t('Ein Tor im Damm. Nochmal anklicken öffnet oder schließt es.'),
      mode: { kind: 'tool', tool: 'schleuse' },
    },
    {
      key: 'abreissen',
      label: t('Abreißen'),
      icon: 'abreissen',
      cost: material === 'holz' ? t('halbes Holz zurück') : t('halber {good} zurück', { good }),
      desc: t('Entfernt Dämme, Deiche, Tore und Gebäude.'),
      mode: { kind: 'tool', tool: 'abreissen' },
    },
  ];
}

function landItems(): Item[] {
  return [
    {
      key: 'anheben',
      label: t('Aufschütten'),
      icon: 'anheben',
      cost: t('kostenlos'),
      desc: t('Hebt den Boden um eine Stufe. Gut für Terrassen und Rampen.'),
      mode: { kind: 'tool', tool: 'anheben' },
    },
    {
      key: 'absenken',
      label: t('Sprengen'),
      icon: 'absenken',
      cost: t('kostenlos'),
      desc: t('Senkt den Boden um eine Stufe. Gräbt Kanäle und Becken.'),
      mode: { kind: 'tool', tool: 'absenken' },
    },
    {
      key: 'select',
      label: t('Auswählen'),
      icon: 'select',
      cost: '',
      desc: t('Gebäude anklicken zeigt Einzelheiten. Rechte Maustaste dreht die Kamera.'),
      mode: { kind: 'select' },
    },
  ];
}

/** Werkzeuge im Karteneditor: Boden formen, Quellen, Abfluss, Startlager */
function editorItems(): Item[] {
  const land = landItems();
  return [
    ...land.filter((it) => it.key !== 'select'),
    {
      key: 'quelle',
      label: t('Quelle'),
      icon: 'quelle',
      cost: t('{n} Wasser je Sekunde', { n: EDITOR_SOURCE_RATE }),
      desc: t('Setzt oder entfernt eine Quelle. Mehrere Zellen nebeneinander geben einen stärkeren Fluss.'),
      mode: { kind: 'tool', tool: 'quelle' },
    },
    {
      key: 'senke',
      label: t('Abfluss'),
      icon: 'senke',
      cost: t('am Kartenrand'),
      desc: t('Setzt oder entfernt einen Abfluss, in dem das Wasser die Karte verlässt. Am besten am tiefsten Ende des Flusses.'),
      mode: { kind: 'tool', tool: 'senke' },
    },
    {
      key: 'start',
      label: t('Startlager'),
      icon: 'ziel',
      cost: t('2 x 2 Felder, eben'),
      desc: t('Legt fest, wo der Clan mit seinem Lager beginnt. Ohne Markierung sucht das Spiel selbst eine Stelle am Fluss.'),
      mode: { kind: 'tool', tool: 'start' },
    },
    ...land.filter((it) => it.key === 'select'),
  ];
}

/** Bauliste eines Reiters für das Volk: nur seine Gebäude, Kosten in seinem Baustoff */
function buildItems(category: BuildingCategory, sp: SpeciesDef): Item[] {
  const techFor = techTable(sp.techs);
  return sp.buildings.filter((id) => BUILDINGS[id].category === category).map((id) => {
    const d = BUILDINGS[id];
    const extra: string[] = [];
    if (d.workers) extra.push(t('{n} Arbeiter', { n: d.workers }));
    if (d.housing) extra.push(t('{n} {n|Bett|Betten}', { n: d.housing }));
    if (d.waterCap) extra.push(t('{n} Wasser', { n: d.waterCap }));
    if (d.storage) extra.push(t('{n} je Ware', { n: d.storage }));
    if (d.range) extra.push(t('Umkreis {n}', { n: d.range }));
    if (d.powerGen) extra.push(t('bis {n} Strom', { n: fmt(d.powerGen) }));
    if (d.powerUse) extra.push(t('braucht {n} Strom', { n: fmt(d.powerUse) }));
    if (d.recipe) extra.push(recipeText(d.recipe.inAmount, d.recipe.input, d.recipe.outAmount, d.recipe.output));
    if (d.harvest) extra.push(t('{n} {good} alle {days} Tage', { n: d.harvest.amount, good: t(GOOD_LABEL[d.harvest.good]), days: d.harvest.days }));
    if (d.knowledge) extra.push(t('{n} Wissen je Schicht', { n: fmt(d.knowledge) }));
    const tech = techFor[id];
    return {
      key: id,
      label: t(d.name),
      icon: id,
      cost: costLabel(costFor(d.cost, sp.material)),
      desc: `${t(d.desc)} ${extra.join(', ')}.${tech ? ` ${t('Forschung: {tech}.', { tech: t(TECHS[tech].name) })}` : ''}`,
      mode: { kind: 'build', id },
    };
  });
}

function researchItems(sp: SpeciesDef): Item[] {
  return TECH_ORDER.filter((tid) => sp.techs.includes(tid)).map((tid) => {
    const d = TECHS[tid];
    const need = requiredFor(tid, sp.techs);
    const req = need ? ` ${t('Braucht {tech}.', { tech: t(TECHS[need].name) })}` : '';
    return {
      key: `tech:${tid}`,
      label: t(d.name),
      icon: 'wissen',
      cost: t('{n} Wissen', { n: d.cost }),
      desc: `${t(d.desc)} ${t('Schaltet frei: {list}.', { list: d.unlocks.map((b) => t(BUILDINGS[b].name)).join(', ') })}${req}`,
      mode: { kind: 'select' },
      tech: tid,
    };
  });
}

/** "2 Holz zu 1 Bretter" in der eingestellten Sprache */
function recipeText(inAmount: number, input: Good, outAmount: number, output: Good): string {
  return t('{a} {in} zu {b} {out}', { a: inAmount, in: t(GOOD_LABEL[input]), b: outAmount, out: t(GOOD_LABEL[output]) });
}

/** Baukosten als Text, übersetzt */
export function costLabel(cost: Partial<Stock>): string {
  return tx(costText(cost));
}

const WEATHER_ICON: Record<Weather, string> = { normal: 'normal', schmelze: 'schmelze', duerre: 'duerre', schlamm: 'schlamm' };

/** Zahl mit einer Nachkommastelle und Komma */
export function fmt(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString(locale(), { maximumFractionDigits: 1 });
}

export function pollutionLabel(p: number): string {
  if (p < 0.1) return t('sauber');
  if (p < 0.3) return t('leicht trüb');
  if (p < 0.6) return t('verschmutzt');
  return t('schlammig');
}

export function moodLabel(mood: number): string {
  if (mood >= 0.75) return t('glücklich');
  if (mood >= 0.55) return t('zufrieden');
  if (mood >= 0.4) return t('mäßig');
  return t('unglücklich');
}

/** "2 Quellen · 1 Abfluss · Start gesetzt" für Leiste und Menü im Editor */
export function editorSummary(sources: number, sinks: number, startSet: boolean): string {
  return t('{s} {s|Quelle|Quellen} · {k} {k|Abfluss|Abflüsse} · Start {start}', { s: sources, k: sinks, start: startSet ? t('gesetzt') : t('automatisch') });
}

export class Hud {
  readonly root: HTMLElement;
  mode: Mode = { kind: 'select' };
  damHeight = 3;
  brush = 1;
  private readonly cb: HudCallbacks;
  private items: HTMLElement;
  private tabs: HTMLElement;
  private hint: HTMLElement;
  private options: HTMLElement;
  private heightValue: HTMLElement;
  private brushButtons: HTMLButtonElement[] = [];
  private speedButtons: HTMLButtonElement[] = [];
  private season: HTMLElement;
  private goal: HTMLElement;
  private res: HTMLElement;
  private messages: HTMLElement;
  private panel: HTMLElement;
  private panelBody: HTMLElement;
  private panelTitle: HTMLElement;
  private panelBuilding: BuildingSnap | null = null;
  private wood = 0;
  private stats: SimStats | null = null;
  private cards = new Map<string, HTMLElement>();
  private lastStatsKey = '';
  private lastCardsKey = '';
  private editor = false;
  /** Volk des laufenden Spiels: bestimmt Baumenü, Forschung, Baustoff und Wortwahl */
  private species: SpeciesDef = SPECIES.otter;
  private techFor = techTable(SPECIES.otter.techs);
  /** Name der Flusskette, null ohne Kette; dann zeigt die Leiste den Zufluss von oben */
  private riverName: string | null = null;
  /** Reiter, der gerade offen ist */
  private tab: Tab = 'siedlung';

  constructor(parent: HTMLElement, cb: HudCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <header class="topbar">
        <div class="brand">Waterwake</div>
        <div class="season"></div>
        <div class="goal"></div>
        <div class="res"></div>
        <div class="speed"></div>
        <button class="icon-btn menu-btn">${icon('menu')}</button>
      </header>
      <div class="messages"></div>
      <aside class="panel hidden">
        <div class="panel-head"><h3></h3><button class="icon-btn close">${icon('close')}</button></div>
        <div class="panel-body"></div>
      </aside>
      <nav class="buildbar">
        <div class="tabs"></div>
        <div class="items"></div>
        <div class="options">
          <div class="opt opt-height"><span class="opt-height-label"></span><button class="small minus">−</button><b class="height-value">3</b><button class="small plus">+</button></div>
          <div class="opt opt-brush"><span class="opt-brush-label"></span></div>
          <div class="hint"></div>
        </div>
      </nav>`;
    parent.appendChild(this.root);
    this.season = this.root.querySelector('.season')!;
    this.goal = this.root.querySelector('.goal')!;
    this.res = this.root.querySelector('.res')!;
    this.messages = this.root.querySelector('.messages')!;
    this.panel = this.root.querySelector('.panel')!;
    this.panelBody = this.root.querySelector('.panel-body')!;
    this.panelTitle = this.root.querySelector('.panel-head h3')!;
    this.items = this.root.querySelector('.items')!;
    this.tabs = this.root.querySelector('.tabs')!;
    this.hint = this.root.querySelector('.hint')!;
    this.options = this.root.querySelector('.options')!;
    this.heightValue = this.root.querySelector('.height-value')!;

    this.root.querySelector('.panel .close')!.addEventListener('click', () => this.showBuilding(null));
    this.root.querySelector('.menu-btn')!.addEventListener('click', () => cb.onMenu());
    this.root.querySelector('.opt-height .minus')!.addEventListener('click', () => this.setDamHeight(this.damHeight - 1));
    this.root.querySelector('.opt-height .plus')!.addEventListener('click', () => this.setDamHeight(this.damHeight + 1));
    const brushBox = this.root.querySelector('.opt-brush')!;
    for (const b of [1, 2, 3]) {
      const btn = document.createElement('button');
      btn.className = 'small';
      btn.textContent = String(b);
      btn.addEventListener('click', () => this.setBrush(b));
      brushBox.appendChild(btn);
      this.brushButtons.push(btn);
    }
    this.setBrush(1);

    const speedBox = this.root.querySelector('.speed')!;
    const speeds: [number, string][] = [
      [0, 'pause'],
      [1, 'play'],
      [2, 'schnell'],
      [3, 'schnell'],
    ];
    for (const [s, ic] of speeds) {
      const btn = document.createElement('button');
      btn.className = 'icon-btn';
      btn.innerHTML = icon(ic) + (s > 1 ? `<small>${s}×</small>` : '');
      btn.addEventListener('click', () => cb.onSpeed(s));
      speedBox.appendChild(btn);
      this.speedButtons.push(btn);
    }
    this.setSpeed(1);
    this.applyStaticText();

    this.buildTabs();
    this.showTab('siedlung');
    this.setMode({ kind: 'select' }, false);
    this.updateOptions();
  }

  /** feste Beschriftungen (Knopftitel, Optionen) in der eingestellten Sprache */
  private applyStaticText(): void {
    (this.root.querySelector('.menu-btn') as HTMLElement).title = t('Menü, Speichern, Einstellungen (Esc)');
    (this.root.querySelector('.panel .close') as HTMLElement).title = t('Schließen');
    this.root.querySelector('.opt-height-label')!.textContent = t('Höhe');
    this.root.querySelector('.opt-brush-label')!.textContent = t('Pinsel');
    const titles = [t('Pause (Leertaste)'), t('Normal (1)'), t('Doppelt (2)'), t('Dreifach (3)')];
    this.speedButtons.forEach((btn, i) => {
      btn.title = titles[i];
    });
  }

  /** Sprache gewechselt: alles, was die Leiste zeigt, neu beschriften */
  relocalize(): void {
    this.applyStaticText();
    this.buildTabs();
    this.showTab(this.tab);
    this.updateHint();
    this.lastStatsKey = '';
    if (this.stats) this.setStats(this.stats);
    if (this.panelBuilding) this.showBuilding(this.panelBuilding);
  }

  private buildTabs(): void {
    const tabs: [Tab, string][] = this.editor
      ? [['editor', t('Editor')]]
      : [
          ['siedlung', t(CATEGORY_LABEL.siedlung)],
          ['freude', t(CATEGORY_LABEL.freude)],
          ['versorgung', t(CATEGORY_LABEL.versorgung)],
          ['nahrung', t(CATEGORY_LABEL.nahrung)],
          ['strom', t(CATEGORY_LABEL.strom)],
          ['forschung', t('Forschung')],
          ['wasserbau', t('Wasserbau')],
          ['gelaende', t('Gelände')],
        ];
    this.tabs.innerHTML = '';
    for (const [t, label] of tabs) {
      const btn = document.createElement('button');
      btn.className = 'tab';
      btn.dataset.tab = t;
      btn.textContent = label;
      btn.addEventListener('click', () => this.showTab(t));
      this.tabs.appendChild(btn);
    }
  }

  /** Karteneditor: nur die Editor-Werkzeuge zeigen, keine Vorräte */
  setEditor(on: boolean): void {
    if (this.editor !== on) {
      this.editor = on;
      this.root.classList.toggle('editor', on);
      this.buildTabs();
    }
    this.showTab(on ? 'editor' : 'siedlung');
  }

  /** Flusskette an oder aus: die Leiste bekommt einen Chip mit dem Zufluss von oben */
  setRiver(name: string | null): void {
    this.riverName = name;
    this.lastStatsKey = '';
  }

  /** Volk wechseln: Baumenü, Forschung und Leiste folgen */
  setSpecies(id: Species): void {
    if (this.species.id === id) return;
    this.species = SPECIES[id];
    this.techFor = techTable(this.species.techs);
    this.lastCardsKey = '';
    this.lastStatsKey = '';
    if (!this.editor) this.showTab('siedlung');
  }

  /** Alles ausblenden oder zeigen (Startmenü) */
  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
  }

  /** Neues Spiel: Meldungen und Tafel leeren */
  reset(): void {
    this.messages.innerHTML = '';
    this.showBuilding(null);
    this.setMode({ kind: 'select' });
    this.lastStatsKey = '';
  }

  // --- Modus und Werkzeuge ---------------------------------------------------

  private showTab(tab: Tab): void {
    this.tab = tab;
    for (const b of this.tabs.children) (b as HTMLElement).classList.toggle('active', (b as HTMLElement).dataset.tab === tab);
    const list = tab === 'editor' ? editorItems() : tab === 'wasserbau' ? waterItems(this.species.material) : tab === 'gelaende' ? landItems() : tab === 'forschung' ? researchItems(this.species) : buildItems(tab, this.species);
    this.items.innerHTML = '';
    this.cards.clear();
    for (const it of list) {
      const card = document.createElement('button');
      card.className = 'card';
      card.dataset.key = it.key;
      card.innerHTML = `<span class="card-icon">${icon(it.icon)}</span><span class="card-label">${it.label}</span><span class="card-cost">${it.cost}</span><span class="card-lock">${icon('lock')}</span>`;
      card.title = it.desc;
      card.addEventListener('click', () => {
        if (it.tech) {
          this.clickTech(it.tech);
          return;
        }
        const tech = it.mode.kind === 'build' ? this.techFor[it.mode.id] : undefined;
        if (tech && !this.researched(tech)) {
          this.setHint(t('{name} braucht die Forschung {tech}. Siehe Reiter Forschung.', { name: it.label, tech: t(TECHS[tech].name) }), true);
          return;
        }
        const same = this.modeKey(this.mode) === it.key;
        this.setMode(same ? { kind: 'select' } : it.mode);
      });
      card.addEventListener('mouseenter', () => this.setHint(it.desc));
      card.addEventListener('mouseleave', () => this.updateHint());
      this.items.appendChild(card);
      this.cards.set(it.key, card);
    }
    this.refreshCards();
  }

  private researched(t: TechId): boolean {
    return !!this.stats?.techs.includes(t);
  }

  private clickTech(id: TechId): void {
    const d = TECHS[id];
    const name = t(d.name);
    if (this.researched(id)) {
      this.setHint(t('{name} ist erforscht.', { name }));
      return;
    }
    if (d.requires && !this.researched(d.requires)) {
      this.setHint(t('{name} braucht zuerst {tech}.', { name, tech: t(TECHS[d.requires].name) }), true);
      return;
    }
    const have = this.stats?.knowledge ?? 0;
    if (have < d.cost) {
      this.setHint(t('{name} kostet {cost} Wissen, vorhanden sind {have}. Bibliothek, Schule und Sternwarte sammeln Wissen.', { name, cost: d.cost, have: Math.floor(have) }), true);
      return;
    }
    this.cb.onResearch(id);
    this.setHint(t('{name} wird erforscht.', { name }));
  }

  private modeKey(m: Mode): string {
    return m.kind === 'select' ? 'select' : m.kind === 'build' ? m.id : m.tool;
  }

  setMode(mode: Mode, notify = true): void {
    this.mode = mode;
    this.refreshCards();
    this.updateOptions();
    this.updateHint();
    if (notify) this.cb.onMode(mode);
  }

  private refreshCards(): void {
    const key = this.modeKey(this.mode);
    const s = this.stats;
    for (const [k, card] of this.cards) {
      card.classList.toggle('active', k === key);
      if (k.startsWith('tech:')) {
        const d = TECHS[k.slice(5) as TechId];
        const done = this.researched(d.id);
        const need = requiredFor(d.id, this.species.techs);
        const blocked = !!need && !this.researched(need);
        card.classList.toggle('done', done);
        card.classList.toggle('locked', !done && blocked);
        card.classList.toggle('poor', !done && !blocked && (s?.knowledge ?? 0) < d.cost);
        card.querySelector('.card-cost')!.textContent = done ? t('erforscht') : blocked ? t('braucht {tech}', { tech: t(TECHS[need!].name) }) : t('{n} Wissen', { n: d.cost });
        continue;
      }
      const def = BUILDINGS[k as BuildingId];
      if (!def) continue;
      const tech = this.techFor[def.id];
      const locked = !!tech && !this.researched(tech);
      card.classList.toggle('locked', locked);
      const cost = costFor(def.cost, this.species.material);
      let poor = false;
      for (const g of GOODS) if ((cost[g] ?? 0) > (s?.goods[g] ?? (g === 'holz' ? this.wood : 0))) poor = true;
      card.classList.toggle('poor', !locked && poor);
      card.querySelector('.card-cost')!.textContent = locked ? t('Forschung: {tech}', { tech: t(TECHS[tech].name) }) : costLabel(cost);
    }
  }

  private updateOptions(): void {
    const m = this.mode;
    const isHeight = m.kind === 'tool' && (m.tool === 'damm' || m.tool === 'deich' || m.tool === 'schleuse');
    const isBrush = m.kind === 'tool' && m.tool !== 'schleuse' && m.tool !== 'start';
    this.options.querySelector('.opt-height')!.classList.toggle('hidden', !isHeight);
    this.options.querySelector('.opt-brush')!.classList.toggle('hidden', !isBrush);
    if (m.kind === 'tool' && m.tool === 'deich' && this.damHeight > MAX_DIKE) this.setDamHeight(MAX_DIKE);
  }

  private updateHint(): void {
    const m = this.mode;
    if (m.kind === 'select') this.setHint(t('Gebäude anklicken für Einzelheiten. Rechte Maustaste oder zwei Finger drehen die Kamera, Rad oder Kneifen zoomt.'));
    else if (m.kind === 'build') this.setHint(t('{name} setzen: auf freies, ebenes Land klicken. Esc bricht ab.', { name: t(BUILDINGS[m.id].name) }));
    else {
      const it = [...waterItems(this.species.material), ...landItems(), ...editorItems()].find((i) => i.mode.kind === 'tool' && i.mode.tool === m.tool);
      this.setHint(it?.desc ?? '');
    }
  }

  setHint(text: string, bad = false): void {
    this.hint.textContent = text;
    this.hint.classList.toggle('bad', bad);
  }

  setDamHeight(h: number): void {
    const max = this.mode.kind === 'tool' && this.mode.tool === 'deich' ? MAX_DIKE : MAX_DAM;
    this.damHeight = Math.max(1, Math.min(max, h));
    this.heightValue.textContent = String(this.damHeight);
  }

  setBrush(b: number): void {
    this.brush = b;
    this.brushButtons.forEach((btn, i) => btn.classList.toggle('active', i + 1 === b));
  }

  setSpeed(speed: number): void {
    this.speedButtons.forEach((btn, i) => btn.classList.toggle('active', i === speed));
  }

  // --- Anzeige -----------------------------------------------------------------

  setStats(s: SimStats): void {
    this.wood = s.wood;
    this.stats = s;
    this.setSpeed(s.speed);
    // Karten nur neu bewerten, wenn sich Vorräte, Wissen oder Forschung geändert haben
    const cardsKey = `${GOODS.map((g) => Math.floor(s.goods[g])).join(',')}|${Math.floor(s.knowledge)}|${s.techs.join(',')}`;
    if (cardsKey !== this.lastCardsKey) {
      this.lastCardsKey = cardsKey;
      this.refreshCards();
    }
    const info = s.season;
    // Die Leiste nur neu bauen, wenn sich sichtbare Werte geändert haben
    const key = [
      info.day, info.year, s.weather, info.daysLeft, info.next, info.nextMin, info.nextMax,
      s.population, s.children, s.sick, s.housing, Math.floor(s.goods[this.species.material]), s.storageCap, Math.floor(s.food), Math.floor(s.water), s.waterCap, Math.round(s.riverFactor * 100), Math.round(s.outflowShare * 100),
      Math.round(s.mood * 20), s.outcome, s.scenario, pollutionLabel(s.waterPollution), s.hasPower, fmt(s.power.supply), fmt(s.power.demand),
      Math.floor(s.goods.bretter), Math.floor(s.knowledge), s.hasKnowledge, s.toolBonus, s.techs.length, s.deepCells, Math.floor(s.goalDays),
      s.editor, s.sources, s.sinks, s.startSet,
    ].join('|');
    if (key === this.lastStatsKey) return;
    this.lastStatsKey = key;

    if (s.editor) {
      this.season.innerHTML = `<span class="season-icon normal">${icon('editor')}</span>
      <div class="season-text"><b>${t('Karteneditor')}</b><small>${tx(s.scenarioName)}</small><small class="forecast">${t('Das Wasser läuft, damit der Fluss sichtbar wird')}</small></div>`;
      this.season.className = 'season normal';
      this.goal.innerHTML = `${icon('wasser')}<div class="goal-text"><b>${t('Karte')}</b><small>${editorSummary(s.sources, s.sinks, s.startSet)}</small></div>`;
      this.goal.title = t('Im Menü (Esc): Karte speichern, teilen oder ein Probespiel starten');
      this.goal.classList.remove('done');
      this.res.innerHTML = '';
      return;
    }

    const phase = t(WEATHER_INFO[s.weather].label);
    const nextLabel = t(WEATHER_INFO[info.next].label);
    const forecast =
      info.nextMin === info.nextMax
        ? t('Dann {next}, genau {n} {n|Tag|Tage}', { next: nextLabel, n: info.nextMin })
        : t('Dann {next}, {min} bis {max} Tage', { next: nextLabel, min: info.nextMin, max: info.nextMax });
    this.season.innerHTML = `<span class="season-icon ${s.weather}">${icon(WEATHER_ICON[s.weather])}</span>
      <div class="season-text"><b>${t('Tag {day} · Jahr {year}', { day: info.day, year: info.year })}</b><small>${t('{phase}, noch {n} {n|Tag|Tage}', { phase, n: info.daysLeft })}</small><small class="forecast">${forecast}</small></div>`;
    this.season.className = `season ${s.weather}`;
    const scenarioName = tx(s.scenarioName);

    if (s.goal) {
      const done = s.outcome === 'won';
      const popOk = s.population >= s.goal.population;
      const parts = [`<span class="${popOk ? 'ok' : ''}">${s.population}/${s.goal.population} ${speciesWord(this.species, 'many')}</span>`];
      if (s.goal.kind === 'clan') {
        parts.push(`<span class="${info.year >= s.goal.year ? 'ok' : ''}">${t('Jahr {year}/{goal}', { year: info.year, goal: s.goal.year })}</span>`);
      } else {
        parts.unshift(
          `<span class="${s.deepCells >= s.goal.cells ? 'ok' : ''}">${t('See {n}/{goal}', { n: s.deepCells, goal: s.goal.cells })}</span>`,
          `<span class="${s.goalDays >= s.goal.days ? 'ok' : ''}">${t('{n}/{goal} Tage', { n: Math.floor(s.goalDays), goal: s.goal.days })}</span>`,
        );
      }
      this.goal.innerHTML = `${icon(done ? 'trophy' : 'ziel')}<div class="goal-text"><b>${done ? t('Ziel erreicht') : t('Ziel')}</b><small>${parts.join(' · ')}</small></div>`;
      this.goal.title = `${scenarioName}: ${goalLabel(s.goal, s.species)}`;
    } else if (s.scenario === DAILY_ID) {
      this.goal.innerHTML = `${icon('trophy')}<div class="goal-text"><b>${t('Tageskarte')}</b><small>${t('{pts} Punkte · Tag {day}', { pts: dailyScore(info.day - 1, s.population), day: info.day })}</small></div>`;
      this.goal.title = `${scenarioName}: ${t('10 Punkte je überstandenem Tag, 5 je Otter')}`;
    } else {
      this.goal.innerHTML = `${icon('ziel')}<div class="goal-text"><b>${t('Freies Spiel')}</b><small>${t('kein Ziel')}</small></div>`;
      this.goal.title = scenarioName;
    }
    this.goal.classList.toggle('done', s.outcome === 'won');

    const chip = (ic: string, title: string, value: string, cls: string) =>
      `<div class="chip ${cls}" title="${title}">${icon(ic)}<b>${value}</b></div>`;
    const moodCls = s.mood < 0.4 ? 'warn' : s.mood >= 0.75 ? 'good' : '';
    const dirty = s.waterPollution >= 0.3;
    const foodKinds = FOODS.filter((g) => s.goods[g] >= 1).map((g) => `${Math.floor(s.goods[g])} ${t(GOOD_LABEL[g])}`);
    const sp = this.species;
    const showPlanks = sp.techs.includes('zimmerei') && (s.goods.bretter >= 1 || s.techs.includes('zimmerei'));
    const material = sp.material;
    const stock = s.goods[material];
    const good = t(GOOD_LABEL[material]);
    const popTitle =
      t('Bewohner / Betten') + (s.children ? t(', davon {n} Junge', { n: s.children }) : '') + (s.sick ? t(', {n} krank', { n: s.sick }) : '');
    this.res.innerHTML =
      chip(sp.id, popTitle, `${s.population}<span>/${s.housing}</span>`, s.population > s.housing ? 'warn' : '') +
      (s.sick ? chip('krank', t('Kranke {many}: schmutziges Wasser getrunken. Sauberes Wasser und eine Heilerhütte helfen.', { many: speciesWord(sp, 'many') }), `${s.sick}`, 'warn') : '') +
      chip(s.mood < 0.4 ? 'moodBad' : 'mood', t('Zufriedenheit: {mood}. Hütten, Essen, Wasser, Abwechslung beim Essen und Freude-Gebäude machen zufrieden.', { mood: moodLabel(s.mood) }), `${Math.round(s.mood * 100)}<span>%</span>`, moodCls) +
      chip(material, t('{good} im Lager / Platz', { good }) + (s.toolBonus ? t('. Werkzeug für alle: der Clan arbeitet schneller') : ''), `${Math.floor(stock)}<span>/${s.storageCap}</span>`, stock < 5 ? 'warn' : '') +
      (showPlanks ? chip('bretter', t('Bretter im Lager / Platz. Das Sägewerk macht sie aus Holz.'), `${Math.floor(s.goods.bretter)}<span>/${s.storageCap}</span>`, '') : '') +
      chip('nahrung', t('Nahrung im Lager: {list}. Mehrere Sorten machen zufrieden.', { list: foodKinds.length ? foodKinds.join(', ') : t('nichts') }), `${Math.floor(s.food)}<span>/${s.storageCap}</span>`, s.food < s.population ? 'warn' : '') +
      chip('wasser', t('Wasser im Speicher / Speicherplatz, {state}', { state: pollutionLabel(s.waterPollution) }) + (dirty ? t('. Ein Sandfilter reinigt es') : ''), `${Math.floor(s.water)}<span>/${s.waterCap}</span>`, dirty || (s.waterCap > 0 && s.water < s.population) ? 'warn' : '') +
      (this.riverName
        ? chip('river', t('Flusskette {name}: von oben kommen {in} % des normalen Zuflusses an, dein Abfluss liegt bei {out} %.', { name: this.riverName, in: Math.round(s.riverFactor * 100), out: Math.round(s.outflowShare * 100) }), `${Math.round(s.riverFactor * 100)}<span>%</span>`, s.riverFactor < 0.7 ? 'warn' : s.riverFactor > 1.3 ? 'good' : '')
        : '') +
      (s.hasPower ? chip('strom', `${t('Strom: Erzeugung / Bedarf.')} ${s.power.ratio < 1 ? t('Es fehlt Strom, Maschinen laufen langsamer.') : t('Alle Maschinen laufen.')}`, `${fmt(s.power.supply)}<span>/${fmt(s.power.demand)}</span>`, s.power.ratio < 1 ? 'warn' : '') : '') +
      (s.hasKnowledge ? chip('wissen', t('Wissen für die Forschung, {done} von {all} Techniken erforscht. Reiter Forschung.', { done: s.techs.filter((x) => sp.techs.includes(x)).length, all: sp.techs.length }), `${Math.floor(s.knowledge)}`, '') : '');
  }

  pushMessages(list: string[]): void {
    for (const text of list) {
      const el = document.createElement('div');
      // Tonfall am deutschen Original der Simulation ablesen, dann übersetzen
      const tone = messageTone(text);
      el.className = `msg${tone ? ` ${tone}` : ''}`;
      el.textContent = tx(text);
      this.messages.appendChild(el);
      while (this.messages.children.length > 5) this.messages.firstElementChild!.remove();
      setTimeout(() => {
        el.classList.add('fade');
        setTimeout(() => el.remove(), 1000);
      }, 18000);
    }
  }

  showBuilding(b: BuildingSnap | null): void {
    this.panelBuilding = b;
    this.panel.classList.toggle('hidden', !b);
    if (!b) return;
    const def = BUILDINGS[b.def];
    this.panelTitle.textContent = t(def.name);
    const rows: string[] = [];
    const row = (label: string, value: string, cls = '') => `<div class="row${cls}"><span>${label}</span><b>${value}</b></div>`;
    if (b.flooded) rows.push(row(t('Hochwasser'), t('Schaden {n} %', { n: Math.round(b.damage * 100) }), ' bad'));
    else if (b.damage > 0.02) rows.push(row(t('Schaden heilt'), `${Math.round(b.damage * 100)} %`));
    if (!b.built) {
      rows.push(row(t('Baustelle'), `${Math.round(b.progress * 100)} %`));
      for (const g of GOODS) {
        const need = def.cost[g] ?? 0;
        if (need) rows.push(row(t('{good} geliefert', { good: t(GOOD_LABEL[g]) }), `${Math.floor(b.deliveredGoods[g])} / ${need}`, b.deliveredGoods[g] < need ? ' open' : ''));
      }
    } else {
      if (def.workers) rows.push(row(t('Arbeiter'), `${b.workers} / ${def.workers}`));
      if (def.housing) rows.push(row(t('Bewohner'), `${b.residents} / ${def.housing}`));
      if (def.storage) {
        for (const g of GOODS) {
          if (b.stock[g] >= 1 || g === 'holz' || g === 'beeren') rows.push(row(t(GOOD_LABEL[g]), `${Math.floor(b.stock[g])} / ${def.storage}`));
        }
      }
      if (def.recipe) rows.push(row(t('Verarbeitet'), recipeText(def.recipe.inAmount, def.recipe.input, def.recipe.outAmount, def.recipe.output)));
      if (def.harvest) rows.push(row(t('Reife'), b.growth >= 1 ? t('erntereif') : `${Math.round(b.growth * 100)} %`));
      if (def.knowledge) rows.push(row(t('Wissen'), t('{n} je Schicht und Arbeiter', { n: fmt(def.knowledge) })));
      if (def.waterCap) rows.push(row(t('Speicherplatz'), t('{n} Wasser', { n: def.waterCap })));
      if (DRINK_SPOTS.includes(b.def) && this.stats) rows.push(row(t('Wasser im Speicher'), pollutionLabel(this.stats.waterPollution), this.stats.waterPollution >= 0.3 ? ' bad' : ''));
      if (def.powerGen) rows.push(row(t('Strom'), t('{a} von {b}', { a: fmt(b.power), b: fmt(def.powerGen) })));
      if (def.powerUse) rows.push(row(t('Strom'), b.power >= 1 ? t('versorgt') : t('{n} % versorgt', { n: Math.round(b.power * 100) }), b.power < 1 ? ' bad' : ''));
      if (b.def === 'flossanleger') {
        rows.push(row(t('Bezirk'), b.district ? tx(b.district) : t('kein Lager im Umkreis von {n} Feldern', { n: def.range }), b.district ? '' : ' bad'));
        rows.push(row(t('Floß'), tx(b.raftText ?? ''), b.raftText?.startsWith('sitzt') || b.raftText?.startsWith('kein') ? ' bad' : ''));
      } else if (def.range) rows.push(row(def.joy ? t('Wirkungskreis') : t('Umkreis'), t('{n} Felder', { n: def.range })));
      if (def.floodDepth >= 1.5) rows.push(row(t('Hochwasser'), t('hält stand')));
      else if (def.floodDepth >= 0.9) rows.push(row(t('Hochwasser'), t('steht auf Pfählen')));
    }
    this.panelBody.innerHTML = `<p class="desc">${t(def.desc)}</p>${rows.join('')}<button class="danger demolish">${t('Abreißen')}</button>`;
    this.panelBody.querySelector('.demolish')!.addEventListener('click', () => {
      this.cb.onDemolish(b.id);
      this.showBuilding(null);
    });
  }

  /** Nach einem neuen Gebäudestand die Tafel aktualisieren */
  refreshBuilding(list: BuildingSnap[]): void {
    if (!this.panelBuilding) return;
    const b = list.find((x) => x.id === this.panelBuilding!.id);
    this.showBuilding(b ?? null);
  }

  get shownBuilding(): number {
    return this.panelBuilding?.id ?? -1;
  }
}
