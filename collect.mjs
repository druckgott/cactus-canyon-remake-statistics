// Adds up the entries of all rounds into statistics.json. Entries come from strangers: only checked numbers get in.
// Run by the workflow: node collect.mjs <owner/repository> <token>
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MAX_GAMES = 1000; // so no single entry decides alone
const count = (v) => Number.isSafeInteger(v) && v >= 0 && v <= MAX_GAMES;

/** The numbers of one entry, or null if anything in it is odd. */
export function read(body) {
  try {
    const { goals } = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
    const list = Object.entries(goals);
    if (!list.length || list.length > 50) return null;
    if (!list.every(([goal, t]) => /^[a-z]{1,20}$/.test(goal) && count(t.made) && count(t.games) && t.made <= t.games)) return null;
    return list.map(([goal, { made, games }]) => [goal, made, games]);
  } catch {
    return null;
  }
}

/** Newest entry first; only the newest valid one of every account counts. */
export function collect(issues) {
  const seen = new Set();
  const goals = {};
  for (const { user, body, pull_request } of issues) {
    const entry = !pull_request && user && !seen.has(user.login) && read(body ?? '');
    if (!entry) continue;
    seen.add(user.login);
    for (const [goal, made, games] of entry) {
      if (!Object.hasOwn(goals, goal)) goals[goal] = { made: 0, games: 0 };
      goals[goal].made += made;
      goals[goal].games += games;
    }
  }
  return { rounds: seen.size, goals };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , repository, token] = process.argv;
  const issues = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/repos/${repository}/issues?state=open&sort=created&direction=desc&per_page=100&page=${page}`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const list = await res.json();
    issues.push(...list);
    if (list.length < 100) break;
  }
  writeFileSync('statistics.json', `${JSON.stringify(collect(issues), null, 2)}\n`);
}
