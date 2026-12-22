import { games, NEW_RATING, provisional, rate } from './rating'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok ' : 'FAIL'} - ${m}`); if (!c) failed++ }

ok(rate(NEW_RATING, 800, 1).value === 820 && rate(NEW_RATING, 800, 0).value === 780 && rate(NEW_RATING, 800, 0.5).value === 800, 'even opponents: win +20, loss -20, draw 0')
ok(rate(NEW_RATING, 1400, 1).change > rate(NEW_RATING, 400, 1).change, 'beating a stronger side is worth more')
let r = NEW_RATING
for (let i = 0; i < 10; i++) r = rate(r, r.value, 1)
ok(!provisional(r) && games(r) === 10 && rate(r, r.value, 1).change === 10, 'it settles down after ten games')
let low = NEW_RATING
for (let i = 0; i < 200; i++) low = rate(low, 100, 0)
ok(low.value === 100, 'it never drops below the floor')
if (failed) process.exit(1)
console.log('RATING TESTS PASSED')
