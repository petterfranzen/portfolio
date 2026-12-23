#!/usr/bin/env node
/**
 * Writes src/merged.generated.json: the newest merged pull request in each of
 * the public repositories, for "Latest merged" at the foot of the page.
 *
 *   npm run merged
 *
 * Run by hand, reviewed like any other change and committed: a build never
 * fetches it, so what ships is what was reviewed. Dependency bumps are skipped.
 * Only repositories that answer an unauthenticated request are ever listed.
 */
import { writeFile } from "node:fs/promises";

const OWNER = "petterfranzen";
const REPOS = ["flight-tracker", "ghost-in-the-machine", "dinner-planner", "agent-manager", "portfolio"];
const headers = { Accept: "application/vnd.github+json", "User-Agent": "portfolio-build" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const merged = [];
for (const repo of REPOS) {
  const page = await fetch(`https://github.com/${OWNER}/${repo}`, { method: "HEAD" });
  if (!page.ok) throw new Error(`${repo} is not public (${page.status}): take it off the list`);
  const response = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=50`, { headers });
  if (!response.ok) throw new Error(`${repo}: ${response.status}`);
  const pulls = (await response.json())
    .filter((pull) => pull.merged_at && !/^bump /i.test(pull.title))
    .sort((a, b) => b.merged_at.localeCompare(a.merged_at));
  if (pulls[0]) merged.push({ repo, title: pulls[0].title, date: pulls[0].merged_at.slice(0, 10), at: pulls[0].merged_at, url: pulls[0].html_url });
}
merged.sort((a, b) => b.at.localeCompare(a.at));
const list = merged.map(({ at: _, ...pull }) => pull);
await writeFile(new URL("../src/merged.generated.json", import.meta.url), `${JSON.stringify(list, null, 2)}\n`);
for (const { repo, date, title } of list) console.log(`${date}  ${repo}: ${title}`);
