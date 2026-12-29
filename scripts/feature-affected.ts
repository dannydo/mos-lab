import { reportImpact } from './feature-impact';

const result = reportImpact(process.argv.slice(2));
if (!result.fallback.length) for (const path of result.tests) console.log(path);
