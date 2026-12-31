// Writes build-time values into neutralino.config.json before `neu build`.
// Used by CI only.
//   APP_VERSION    - e.g. 0.2.0 (from the git tag)
//   UPDATE_URL     - where the app checks for updates (GitHub Pages)
//   GITHUB_REPOSITORY - set by Actions; the app also checks this repo's latest release
import fs from "node:fs";

const file = new URL("../neutralino.config.json", import.meta.url);
const cfg = JSON.parse(fs.readFileSync(file, "utf8"));

const version = (process.env.APP_VERSION || cfg.version).replace(/^v/, "");
const updateUrl = (process.env.UPDATE_URL || "").trim();
const repo = (process.env.GITHUB_REPOSITORY || "").trim();
const releasesUrl = repo ? `https://api.github.com/repos/${repo}/releases/latest` : "";

if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Bad version: ${version}`);

cfg.version = version;
cfg.globalVariables = { UPDATE_URL: updateUrl, RELEASES_URL: releasesUrl };
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
console.log(`Prepared build ${version}; updates ${updateUrl || "off"}.`);
