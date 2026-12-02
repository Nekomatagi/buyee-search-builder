// Everything that touches Neutralino lives here, so the rest of the app also
// runs in a plain browser for development (storage falls back to localStorage,
// translation reports that it needs the desktop app).

import {
  curlCommand, deeplBody, deeplBackBody, parseCurlOutput, cleanTranslation, searchClean, isNewer,
  releaseUpdate, pickUpdate, resourceSwapCommands, freshUrl,
  exePathFrom, regAddCommand, regDeleteCommand, regQueryCommand, parseRegQuery
} from "./core.js";

export const isDesktop = typeof window.Neutralino !== "undefined" && typeof window.NL_PORT !== "undefined";

export const APP_TITLE = "Buyee Search Builder - 🏠TH-JP✈️";

export async function initPlatform() {
  if (!isDesktop) return;
  Neutralino.init();
  Neutralino.window.setTitle(APP_TITLE).catch(() => {});
  Neutralino.events.on("windowClose", () => Neutralino.app.exit());
}

export const appVersion = () => (isDesktop ? window.NL_APPVERSION : "dev");
const globalVar = (name) => (isDesktop && window["NL_" + name]) || "";

// ---- storage (portable: Neutralino keeps it in .storage next to the .exe)
export async function load(key, fallback) {
  try {
    const raw = isDesktop ? await Neutralino.storage.getData(key) : localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export async function save(key, value) {
  const raw = JSON.stringify(value);
  try {
    if (isDesktop) await Neutralino.storage.setData(key, raw);
    else localStorage.setItem(key, raw);
  } catch (e) {
    console.error("save failed", key, e);
  }
}

// ---- DeepL (through curl.exe: WebView2 blocks direct calls to DeepL)
export function hasDeepLKey() {
  return Boolean(globalVar("DEEPL_KEY"));
}

// Instructions are used unless DeepL refuses them (e.g. not on this plan);
// after one refusal the app stops sending them for the rest of the session.
let useInstructions = true;

async function callDeepL(text, instructions, body) {
  const key = globalVar("DEEPL_KEY");
  const tmp = await Neutralino.os.getPath("temp");
  const windows = window.NL_OS === "Windows";
  const bodyFile = `${tmp}${windows ? "\\" : "/"}buyee-deepl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`;
  await Neutralino.filesystem.writeFile(bodyFile, body || deeplBody(text, { instructions }));
  try {
    const r = await Neutralino.os.execCommand(curlCommand({ key, bodyFile, windows }));
    if (r.exitCode !== 0 && !r.stdOut) throw new Error(r.stdErr.trim() || "Could not reach DeepL.");
    return parseCurlOutput(r.stdOut).text;
  } finally {
    Neutralino.filesystem.remove(bodyFile).catch(() => {});
  }
}

export async function translateWithDeepL(text) {
  if (!isDesktop) throw new Error("Translation works in the desktop app.");
  if (!globalVar("DEEPL_KEY")) throw new Error("This build has no DeepL key.");
  let ja;
  try {
    ja = await callDeepL(text, useInstructions);
  } catch (e) {
    if (!useInstructions || ![400, 403].includes(e.status)) throw e;
    useInstructions = false;
    ja = await callDeepL(text, false);
  }
  return searchClean(cleanTranslation(ja));
}

// ---- window
export async function setAlwaysOnTop(on) {
  if (isDesktop) await Neutralino.window.setAlwaysOnTop(Boolean(on));
}

// ---- Start with Windows (HKCU Run key; no admin needed)
export const isWindows = () => isDesktop && window.NL_OS === "Windows";
export const currentExePath = () => exePathFrom(window.NL_PATH, (window.NL_ARGS || [])[0]);

export async function getStartupPath() {
  if (!isWindows()) return null;
  const r = await Neutralino.os.execCommand(regQueryCommand());
  return r.exitCode === 0 ? parseRegQuery(r.stdOut) : null;
}

export async function setStartup(on) {
  if (!isWindows()) throw new Error("Start with Windows works on Windows only.");
  const r = await Neutralino.os.execCommand(on ? regAddCommand(currentExePath()) : regDeleteCommand());
  if (r.exitCode !== 0 && on) throw new Error(r.stdErr.trim() || "Couldn't change the Windows startup setting.");
}

// Japanese -> English, used to show what the final query means.
export async function translateToEnglish(text) {
  if (!isDesktop || !globalVar("DEEPL_KEY")) return "";
  return cleanTranslation(await callDeepL(text, false, deeplBackBody(text)));
}

// ---- clipboard and links
export async function copyText(text) {
  if (isDesktop) return Neutralino.clipboard.writeText(text);
  return navigator.clipboard.writeText(text);
}

export function openUrl(url) {
  if (isDesktop) return Neutralino.os.open(url);
  window.open(url, "_blank", "noopener");
}

// ---- self-update from GitHub Releases
// Asks both update sources at once and returns the newest version found:
// { version, source: "pages" | "release", resourcesURL } or null.
export async function checkForUpdate({ quick = false } = {}) {
  if (!isDesktop) return null;
  const pagesUrl = globalVar("UPDATE_URL"), releasesUrl = globalVar("RELEASES_URL");
  const fromPages = async () => {
    if (!pagesUrl) return null;
    const m = await Neutralino.updater.checkForUpdates(freshUrl(pagesUrl));
    return m ? { version: m.version, resourcesURL: m.resourcesURL, source: "pages" } : null;
  };
  const fromRelease = async () => {
    if (!releasesUrl || !isWindows()) return null;
    const r = await fetch(releasesUrl, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
    return r.ok ? releaseUpdate(await r.json()) : null;
  };
  const found = await Promise.allSettled(quick ? [fromPages()] : [fromPages(), fromRelease()]);
  return pickUpdate(appVersion(), found.map((f) => (f.status === "fulfilled" ? f.value : null)));
}

// Show the window and bring it to the front once (used when a new version arrives).
export async function bringToFront() {
  if (!isDesktop) return;
  for (const f of ["unminimize", "show", "focus"]) {
    try { await Neutralino.window[f](); } catch { /* not available: the dialog still shows */ }
  }
}

export async function installUpdate(update) {
  if (update.source === "pages") {
    await Neutralino.updater.install();
  } else {
    for (const cmd of resourceSwapCommands({ url: update.resourcesURL, appDir: window.NL_PATH })) {
      const r = await Neutralino.os.execCommand(cmd);
      if (r.exitCode !== 0) throw new Error(r.stdErr.trim() || "Download failed.");
    }
  }
  await Neutralino.app.restartProcess();
}
