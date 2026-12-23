import { newer } from './version'

const cases: [string, string, boolean][] = [['v1.4', '1.3', true], ['v1.3', '1.3', false], ['v1.2', '1.3', false], ['v1.10', '1.9', true], ['v2.0', '1.9', true], ['v1.3.1', '1.3', true]]
const bad = cases.filter(([a, b, want]) => newer(a, b) !== want)
if (bad.length) { console.error('FAIL versions', bad); process.exit(1) }
console.log('versions: ok')
