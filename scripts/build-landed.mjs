/**
 * Writes src/landed.generated.json: the pull requests on the strip board, with
 * their real titles and the day each one landed.
 *
 * content/landed.json says which ones. Titles and days come from the public
 * repositories' own history, where every merge is one commit titled
 * "Title (#number)". Run it by hand and review the result like any other text;
 * neither the build nor a visitor's browser asks GitHub for anything.
 *
 *   npm run landed            write the file
 *   npm run landed -- --list  print the latest merges, to choose from
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const list = process.argv.includes("--list");
const picks = JSON.parse(readFileSync("content/landed.json", "utf8"));
const work = mkdtempSync(path.join(tmpdir(), "landed-"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

try {
  const landed = Object.entries(picks).flatMap(([repo, numbers]) => {
    const clone = path.join(work, repo);
    git("clone", "--quiet", "--bare", "--single-branch", "--filter=tree:0", `https://github.com/petterfranzen/${repo}`, clone);
    const merges = git("-C", clone, "log", "--first-parent", "--format=%cs%x09%s")
      .split("\n")
      .map((line) => line.match(/^(\S+)\t(.+) \(#(\d+)\)$/))
      .filter(Boolean)
      .map(([, day, title, n]) => ({ repo, n: Number(n), title, landed: day }));
    if (list) {
      for (const { n, title, landed: day } of merges.slice(0, 25)) console.log(`${repo}  ${day}  #${n}  ${title}`);
      return [];
    }
    return numbers.map((number) => {
      const found = merges.find(({ n }) => n === number);
      if (!found) throw new Error(`${repo} has no merged pull request #${number}`);
      return found;
    });
  });
  if (!list) {
    landed.sort((a, b) => b.landed.localeCompare(a.landed) || b.n - a.n);
    writeFileSync("src/landed.generated.json", `${JSON.stringify(landed, null, 2)}\n`);
    console.log(`${landed.length} pull requests`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
