// The game review's analysis, judged to the player's level.
import type { AnalyseOptions, ReviewedGame } from '../review/analyse'
import type { Searcher } from '../review/engine'
import { analyseAndExplain } from '../review/explained'
import { createProgress } from './progress'
import { isBeginner } from './skills'
import { softened } from './softer'

export const analyseForPlayer = async (game: ReviewedGame, engine: Searcher, options: AnalyseOptions) =>
  softened(await analyseAndExplain(game, engine, options), isBeginner(typeof localStorage === 'undefined' ? {} : createProgress(localStorage).records()))
