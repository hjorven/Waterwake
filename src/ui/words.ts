import { goalText, type Goal } from '../data/maps';
import { SPECIES, type Species, type SpeciesDef } from '../data/species';
import { getLang, locale, t } from '../i18n';
import { EN_SPECIES } from '../i18n.en';

type SpeciesForm = 'name' | 'title' | 'one' | 'many' | 'lostHint';

/** Name des Volkes in der eingestellten Sprache (Einzahl, Mehrzahl, Titel) */
export function speciesWord(sp: SpeciesDef | Species, form: SpeciesForm): string {
  const def = typeof sp === 'string' ? SPECIES[sp] : sp;
  if (getLang() === 'de') return def[form];
  return EN_SPECIES[def.id][form];
}

/** Spielziel als Satz in der eingestellten Sprache */
export function goalLabel(goal: Goal | null, species: Species = 'otter'): string {
  if (getLang() === 'de') return goalText(goal, species);
  if (!goal) return t('Kein Ziel, freies Spiel');
  const many = speciesWord(species, 'many');
  if (goal.kind === 'clan') return `Reach ${goal.population} ${many} and year ${goal.year}`;
  const year = goal.year && goal.year > 1 ? ` in year ${goal.year}` : '';
  return `Hold a lake of ${goal.cells} cells at depth ${goal.depth.toLocaleString(locale())} for ${goal.days} ${goal.days === 1 ? 'day' : 'days'}, with ${goal.population} ${many}${year}`;
}
