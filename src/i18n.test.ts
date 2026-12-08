import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, GROUP_NAMES } from './data/achievements';
import { BUILDINGS, CATEGORY_LABEL } from './data/buildings';
import { customScenario } from './data/custom';
import { dailyScenario } from './data/daily';
import { GOOD_LABEL } from './data/goods';
import { CAMPAIGNS, freeScenario } from './data/maps';
import { SPECIES } from './data/species';
import { TECHS } from './data/tech';
import { WEATHER_INFO } from './sim/world';
import { getLang, setLang, t, tx } from './i18n';
import { EN } from './i18n.en';

function dataStrings(): string[] {
  const out: string[] = [];
  for (const b of Object.values(BUILDINGS)) out.push(b.name, b.desc);
  for (const x of Object.values(TECHS)) out.push(x.name, x.desc);
  out.push(...Object.values(GOOD_LABEL), ...Object.values(CATEGORY_LABEL), ...Object.values(GROUP_NAMES));
  out.push(...Object.values(WEATHER_INFO).map((w) => w.label));
  for (const a of ACHIEVEMENTS) out.push(a.title, a.text);
  for (const sc of CAMPAIGNS.flat()) {
    out.push(sc.name, ...sc.intro);
    if (sc.hint) out.push(sc.hint);
  }
  for (const sp of Object.values(SPECIES)) out.push(sp.name, sp.title, sp.many, sp.young, sp.arrival, sp.wipedOut);
  out.push(...freeScenario(5).intro);
  return out;
}

const SOURCES = import.meta.glob(['./main.ts', './ui/*.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function uiKeys(): string[] {
  const keys: string[] = [];
  for (const src of Object.values(SOURCES)) {
    for (const m of src.matchAll(/\bt\((?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) keys.push((m[1] ?? m[2]).replace(/\\'/g, "'"));
  }
  return keys;
}

function names(s: string): string[] {
  return [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
}

describe('Übersetzung', () => {
  it('hat Englisch für alle Spieldaten', () => {
    const missing = dataStrings().filter((s) => EN[s] === undefined);
    expect(missing).toEqual([]);
  });

  it('hat Englisch für jeden Schlüssel der Oberfläche', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(3);
    expect(uiKeys().length).toBeGreaterThan(200);
    const missing = uiKeys().filter((k) => EN[k] === undefined);
    expect(missing).toEqual([]);
  });

  it('nutzt im Englischen nur Platzhalter, die es im Deutschen gibt', () => {
    for (const [de, en] of Object.entries(EN)) {
      const have = new Set(names(de));
      for (const n of names(en)) expect(have.has(n), `${de} -> ${en}`).toBe(true);
    }
  });

  it('übersetzt Meldungen der Simulation', () => {
    const was = getLang();
    setLang('en');
    expect(tx('Nicht genug Holz (5 nötig).')).toBe('Not enough Wood (5 needed).');
    expect(tx('Hochwasser! 3 Gebäude stehen im Wasser. Deiche bauen!')).toBe('Flood! 3 buildings are standing in water. Build dikes!');
    expect(tx('Lotte ist in hohem Alter gestorben.')).toBe('Lotte died of old age.');
    expect(tx('Eine Pflanze ist vertrocknet.')).toBe('A plant has withered.');
    expect(tx('Ohne Arbeiter: Pumpe, Holzfäller, Förster und 2 weitere. Mehr Hütten bringen Nachwuchs, Abreißen gibt Arbeiter frei.')).toBe(
      'No workers: Pump, Lumberjack, Forester and 2 more. More huts bring more young ones; demolishing frees up workers.',
    );
    expect(tx('Lager wurde vom Hochwasser weggerissen, samt 3 Holz, 2 Beeren.')).toBe('Stockpile was swept away by the flood, along with 3 Wood, 2 Berries.');
    expect(tx('Ein Otterjunges ist geboren: Perle.')).toBe('An otter pup is born: Perle.');
    expect(tx('Schrift erforscht. Neu: Schule.')).toBe('Writing researched. New: School.');
    expect(tx('Ziel erreicht: 16 Otter im Jahr 3. Der Otterclan ist im Tal zuhause.')).toBe('Goal reached: 16 otters in year 3. The Otter Clan has found a home in the valley.');
    expect(tx(dailyScenario('20261107').name)).toBe('Daily Map 7 Nov 2026');
    expect(tx(dailyScenario('20261107').intro[0])).toContain('map of 7 Nov 2026');
    expect(tx(freeScenario(12).name)).toBe('Free Play (map 12)');
    expect(tx('lädt 4 Beeren (Anleger 7)')).toBe('loading 4 Berries (dock 7)');
    expect(tx('Pumpe baut das Molchvolk nicht')).toBe('Pump is not built by the Newt Folk');
    const custom = customScenario({ id: 'x', name: 'Tal 3', author: 'Kim', goal: null, createdAt: 0, w: 4, h: 4, ground: [], sources: [], sinks: [], start: -1, code: 'ABC234' } as never);
    expect(tx(custom.intro[0])).toBe('A map by Kim (code ABC234).');
    expect(tx(custom.name)).toBe('Valley 3');
    // Unbekanntes bleibt stehen
    expect(tx('Ein Fehler vom Server')).toBe('Ein Fehler vom Server');
    setLang(was);
  });

  it('wählt Einzahl und Mehrzahl und fällt auf Deutsch zurück', () => {
    const was = getLang();
    setLang('en');
    expect(t('{n} {n|Bett|Betten}', { n: 1 })).toBe('1 bed');
    expect(t('{n} {n|Bett|Betten}', { n: 4 })).toBe('4 beds');
    expect(t('Gibt es nicht {x}', { x: 1 })).toBe('Gibt es nicht 1');
    setLang('de');
    expect(t('{n} {n|Bett|Betten}', { n: 1 })).toBe('1 Bett');
    expect(tx('Nicht genug Holz (5 nötig).')).toBe('Nicht genug Holz (5 nötig).');
    setLang(was);
  });
});
