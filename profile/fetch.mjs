import { readFile, writeFile, mkdir } from 'node:fs/promises';
const dir = new URL('.', import.meta.url);
const { username } = JSON.parse(await readFile(new URL('config.json', dir)));
const token = process.env.GITHUB_TOKEN;
if (!token) { console.log('No GITHUB_TOKEN set: skipping fetch.'); process.exit(0); }

const query = `query($login:String!,$after:String){ user(login:$login){
  followers{totalCount} pullRequests{totalCount} issues{totalCount}
  contributionsCollection{ totalCommitContributions
    contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount contributionLevel } } } }
  repositories(first:100,after:$after,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){
    totalCount pageInfo{hasNextPage endCursor}
    nodes{ stargazerCount languages(first:20){ edges{ size node{name color} } } } } } }`;

let after = null, user, stars = 0; const langs = {};
do {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { Authorization: `bearer ${token}` },
    body: JSON.stringify({ query, variables: { login: username, after } }) });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  user = json.data.user;
  for (const r of user.repositories.nodes) {
    stars += r.stargazerCount;
    for (const { size, node } of r.languages.edges) {
      langs[node.name] ??= { name: node.name, color: node.color, size: 0 };
      langs[node.name].size += size;
    }
  }
  const p = user.repositories.pageInfo;
  after = p.hasNextPage ? p.endCursor : null;
} while (after);

const c = user.contributionsCollection, levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
const data = {
  commits: c.totalCommitContributions, prs: user.pullRequests.totalCount, issues: user.issues.totalCount,
  stars, repos: user.repositories.totalCount, followers: user.followers.totalCount,
  total: c.contributionCalendar.totalContributions,
  days: c.contributionCalendar.weeks.flatMap(w => w.contributionDays).map(d => ({ date: d.date, count: d.contributionCount, level: levels.indexOf(d.contributionLevel) })),
  languages: Object.values(langs).sort((a, b) => b.size - a.size),
};
await mkdir(new URL('data/', dir), { recursive: true });
await writeFile(new URL('data/github.json', dir), JSON.stringify(data));
console.log('Saved profile/data/github.json');
