// The fixed words for each pattern: why it costs you, and the habit that avoids it.
export type Kind = 'hanging' | 'exchange' | 'missedPiece' | 'mateAllowed' | 'mateMissed' | 'fork' | 'stalemate'

export interface Lesson { title: string; why: string; habit: string }
export interface Explanation { kind: Kind; what: string }

export const LESSONS: Record<Kind, Lesson> = {
  hanging: {
    title: 'Pieces left hanging',
    why: 'Nothing can take back, so the piece is simply lost.',
    habit: 'Before you let go of a piece, ask what can capture it and what would recapture.',
  },
  exchange: {
    title: 'Losing trades',
    why: 'After all the captures you have given up more than you got.',
    habit: 'Count attackers and defenders, and compare what each side gives up, cheapest first.',
  },
  missedPiece: {
    title: 'Free pieces missed',
    why: 'Extra material usually decides a game.',
    habit: 'On every turn, look at all your captures before anything else.',
  },
  mateAllowed: {
    title: 'Walking into mate',
    why: 'Nothing else on the board matters once the king is caught.',
    habit: 'Before moving, look at every check your opponent would have next.',
  },
  mateMissed: {
    title: 'Mates missed',
    why: 'The game could have ended there.',
    habit: 'Try every check you have first, even the ones that look like they give something away.',
  },
  fork: {
    title: 'Forks',
    why: 'One piece attacks two, and only one of them can get away.',
    habit: 'Watch for squares where an enemy piece, above all a knight, would hit two of yours at once.',
  },
  stalemate: {
    title: 'Stalemate while winning',
    why: 'With no legal move and no check, the game is drawn however far ahead you are.',
    habit: 'When your opponent has little left, check they still have a legal move before you move.',
  },
}
