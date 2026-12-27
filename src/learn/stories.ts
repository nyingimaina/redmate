// The stories behind openings, famous games and endings, read in Learn. Every claim has a source; where
// accounts differ, the story says so.
import { Chess } from 'chess.js'
import { boardOf } from '../core/game'
import type { PracticeBoard } from './practice'

export const PARTS = ['Openings', 'Middlegame', 'Endings'] as const

export interface Story {
  id: string
  part: (typeof PARTS)[number]
  title: string
  tale: string[]
  fen?: string
  moves: string[]
  /** The one thing to take away, shown after the moves. */
  idea: string
  /** Offer to play the starting position against the computer. */
  playable?: boolean
  picture?: { src: string; alt: string; credit: string }
  sources: string[]
}

export const STORIES: Story[] = [
  {
    id: 'italian', part: 'Openings', title: 'The Italian Game',
    tale: [
      'This is one of the oldest openings ever written down. It is already examined in the G\u00f6ttingen manuscript, a short Latin book on chess usually dated to around 1500, though scholars still argue over the year.',
      'Italian players then made it their own, among them Gioachino Greco, whose manuscripts of the early 1600s are full of quick, sharp games that start this way. When Black answers with the bishop, it is also called the Giuoco Piano: the quiet game.',
      'Watch what each move is for. White and Black both fight for the four central squares and bring pieces out.',
    ],
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'],
    idea: 'Put a pawn in the centre, bring out knights and bishops, and aim at the weak f7 square. Here c3 gets ready to push d4.',
    sources: ['https://en.wikipedia.org/wiki/Italian_Game', 'https://en.wikipedia.org/wiki/Giuoco_Piano', 'https://en.wikipedia.org/wiki/Gioachino_Greco'],
  },
  {
    id: 'opera', part: 'Middlegame', title: 'The Opera Game',
    picture: { src: 'stories/morphy.jpg', alt: 'Paul Morphy as a young man', credit: 'Paul Morphy. 19th-century engraving, public domain, via Wikimedia Commons.' },
    tale: [
      'Paris, autumn 1858. Paul Morphy, a young American from New Orleans who was beating Europe\u2019s best, was invited to the Duke of Brunswick\u2019s private box at the opera.',
      'He played there against the Duke and Count Isouard, who chose their moves together. Accounts differ on what was being sung: many say Norma, others The Barber of Seville.',
      'Morphy brings out a new piece with almost every move, while his opponents move pawns and the queen. Then everything he has arrives at once.',
    ],
    moves: ['e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5', 'Bc4', 'Nf6', 'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5', 'b5', 'Nxb5', 'cxb5', 'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8', 'Rxd7', 'Rxd7', 'Rd1', 'Qe6', 'Bxd7+', 'Nxd7', 'Qb8+', 'Nxb8', 'Rd8#'],
    idea: 'Get every piece into the game before you attack. Morphy finishes with just a rook and a bishop, because nothing of Black\u2019s can help.',
    sources: ['https://commons.wikimedia.org/wiki/File:Morphy_World_of_Chess_Champions.jpg', 'https://en.wikipedia.org/wiki/Opera_Game', 'https://www.chesshistory.com/winter/extra/morphy.html'],
  },
  {
    id: 'lucena', part: 'Endings', title: 'Building a bridge (the Lucena position)',
    tale: [
      'The most famous rook ending carries the name of Luis Ram\u00edrez de Lucena, a Spaniard who published a chess book in 1497. The position is not in it.',
      'The earliest discussion that survives is by the Italian Alessandro Salvio, in the 1600s. The name stuck anyway.',
      'White\u2019s pawn is one step from queening, but the king is stuck in front of it and hides from checks only with help. The answer is called building a bridge.',
    ],
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
    moves: ['Rd1+', 'Ke7', 'Rd4', 'Ra1', 'Kc7', 'Rc1+', 'Kb6', 'Rb1+', 'Kc6', 'Rc1+', 'Kb5', 'Rb1+', 'Rb4'],
    idea: 'Push their king away, lift your rook to the fourth rank, walk your king out, and block the last check with the rook. The pawn then queens.',
    playable: true,
    sources: ['https://en.wikipedia.org/wiki/Lucena_position', 'https://en.wikipedia.org/wiki/Alessandro_Salvio'],
  },
]

const KEY = 'bc:stories'
export function readStories(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

export interface ShelfDeps {
  board: PracticeBoard
  into: HTMLElement
  back(): void
  playOut(fen: string): void
}

const add = <K extends keyof HTMLElementTagNameMap>(into: Element, tag: K, words = '', cls = '') => {
  const el = document.createElement(tag)
  el.textContent = words
  el.className = cls
  into.appendChild(el)
  return el
}
const button = (into: Element, label: string, act: () => void, cls = '') => {
  const b = add(into, 'button', label, cls)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

export function showShelf(deps: ShelfDeps) {
  const { board, into } = deps
  board.review()
  into.textContent = ''
  const read = readStories()
  for (const part of PARTS) {
    add(into, 'h3', part)
    for (const s of STORIES.filter((s) => s.part === part)) button(into, `${read.includes(s.id) ? '\u2713 ' : ''}${s.title}`, () => showStory(deps, s), 'learn-skill')
  }
  button(into, 'Back', deps.back)
}

function showStory(deps: ShelfDeps, story: Story) {
  const { board, into } = deps
  into.textContent = ''
  add(into, 'h3', story.title)
  if (story.picture) {
    const figure = add(into, 'figure', '', 'story-picture')
    const img = add(figure, 'img')
    img.src = story.picture.src
    img.alt = story.picture.alt
    add(figure, 'figcaption', story.picture.credit)
  }
  for (const words of story.tale) add(into, 'p', words)
  const said = add(into, 'p', '', 'story-moves')
  const controls = add(into, 'div', '', 'story-controls')
  const end = add(into, 'div')
  let at = 0

  function draw() {
    const chess = new Chess(story.fen)
    const first = Number(chess.fen().split(' ')[5])
    let last: { from: string; to: string } | undefined
    const words = story.moves.slice(0, at).map((san, i) => {
      last = chess.move(san)
      return i % 2 === 0 ? `${first + i / 2}. ${san}` : san
    })
    said.textContent = words.join(' ')
    board.orient('w')
    board.review({ board: boardOf(chess), ...(last ? { from: last.from, to: last.to } : {}) })
    controls.textContent = ''
    if (at < story.moves.length) button(controls, 'Next move', () => { at++; draw() }, 'primary')
    if (at > 0) button(controls, 'Back one', () => { at--; draw() })
    end.textContent = ''
    if (at < story.moves.length) return
    add(end, 'p', story.idea, 'review-habit')
    const read = readStories()
    if (!read.includes(story.id)) localStorage.setItem(KEY, JSON.stringify([...read, story.id]))
  }

  draw()
  if (story.playable) button(into, 'Play it out from the start', () => deps.playOut(story.fen!))
  button(into, 'All stories', () => showShelf(deps))
}
