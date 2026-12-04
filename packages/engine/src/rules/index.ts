import type { Ruleset } from '../types.ts';
import { cross } from './cross.ts';
import { havannah } from './havannah.ts';
import { hex } from './hex.ts';
import type { RulesetDef } from './shared.ts';
import { y } from './y.ts';
import { yavalath } from './yavalath.ts';

export const RULESETS: Record<Ruleset, RulesetDef> = { hex, havannah, Y: y, yavalath, cross };

/** In the order the UI offers them. */
export const RULESET_IDS: readonly Ruleset[] = ['hex', 'havannah', 'Y', 'yavalath', 'cross'];

export const DEFAULT_RULESET: Ruleset = 'hex';

export const isRuleset = (x: unknown): x is Ruleset => typeof x === 'string' && x in RULESETS;

export { formsRing } from './havannah.ts';
export { groupOf, hexagonSides, opponent, type RulesetDef, triangleSides } from './shared.ts';
