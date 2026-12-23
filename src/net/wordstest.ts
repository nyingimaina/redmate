import { LISTS, newWords, spoken, wordsFrom } from './words'

let failed = 0
const check = (name: string, ok: boolean) => { if (!ok) { failed++; console.error('FAIL', name) } }

const words = newWords()
check('a fresh invitation reads back', wordsFrom(words) === words)
check('from the shared message', wordsFrom(`Play me at Redmate: https://example.org/redmate/#${words}`) === words)
check('typed by hand', wordsFrom(`  ${spoken(words).toUpperCase()} `) === words)
check('after other words', wordsFrom(`here they are: ${words}`) === words)
check('enough combinations', LISTS.reduce((n, l) => n * l.length, 1) > 20_000_000)
check('ordinary text is not an invitation', wordsFrom('see you at 5 by the old town gate') === undefined)
check('two are rarely alike', new Set(Array.from({ length: 50 }, () => newWords())).size === 50)
if (failed) process.exit(1)
console.log('invite words: ok')
