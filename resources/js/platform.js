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

let deeplKey = "";
let deeplKeyError = "";

function encodePowerShell(script) {
  const bytes = new Uint8Array(script.length * 2);
  for (let i = 0; i < script.length; i++) {
    const code = script.charCodeAt(i);
    bytes[i * 2] = code & 255;
    bytes[i * 2 + 1] = code >> 8;
  }
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function runPowerShell(script, stdin) {
  const command = `powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand ${encodePowerShell(script)}`;
  const result = await Neutralino.os.execCommand(command, { stdIn: stdin });
  if (result.exitCode !== 0) throw new Error("Windows secure key operation failed.");
  return result.stdOut.trim();
}

async function protectKey(key) {
  return runPowerShell([
    "$ErrorActionPreference = 'Stop'",
    "$key = [Console]::In.ReadToEnd()",
    "$bytes = [System.Text.Encoding]::UTF8.GetBytes($key)",
    "$protected = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Out.Write([Convert]::ToBase64String($protected))"
  ].join("; "), key);
}

async function unprotectKey(encrypted) {
  return runPowerShell([
    "$ErrorActionPreference = 'Stop'",
    "$encrypted = [Console]::In.ReadToEnd().Trim()",
    "$bytes = [Convert]::FromBase64String($encrypted)",
    "$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
    "[Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($plain))"
  ].join("; "), encrypted);
}

export async function initPlatform() {
  if (!isDesktop) return;
  Neutralino.init();
  Neutralino.window.setTitle(APP_TITLE).catch(() => {});
  Neutralino.events.on("windowClose", () => Neutralino.app.exit());
  if (window.NL_OS === "Windows") {
    const encrypted = await load("deeplKey", "");
    if (encrypted) {
      try { deeplKey = await unprotectKey(encrypted); }
      catch { deeplKeyError = "Saved DeepL key could not be decrypted. Remove it and save it again."; }
    }
  }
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
  return Boolean(isWindows() && deeplKey);
}

export const deepLKeyStatus = () => deeplKeyError;

export async function saveDeepLKey(key) {
  if (!isWindows()) throw new Error("DeepL keys can be saved in the Windows app only.");
  const trimmed = String(key || "").trim();
  if (!trimmed) throw new Error("Enter a DeepL API key.");
  const encrypted = await protectKey(trimmed);
  await Neutralino.storage.setData("deeplKey", JSON.stringify(encrypted));
  deeplKey = trimmed;
  deeplKeyError = "";
}

export async function removeDeepLKey() {
  if (isDesktop) await Neutralino.storage.removeData("deeplKey");
  deeplKey = "";
  deeplKeyError = "";
}

// Instructions are used unless DeepL refuses them (e.g. not on this plan);
// after one refusal the app stops sending them for the rest of the session.
let useInstructions = true;

async function callDeepL(text, instructions, body, key = deeplKey) {
  if (!key) throw new Error("Add your DeepL key in Settings.");
  const tmp = await Neutralino.os.getPath("temp");
  const bodyFile = `${tmp}${window.NL_OS === "Windows" ? "\\" : "/"}buyee-deepl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`;
  await Neutralino.filesystem.writeFile(bodyFile, body || deeplBody(text, { instructions }));
  try {
    const r = await Neutralino.os.execCommand(curlCommand({ key, bodyFile }), { stdIn: key });
    if (r.exitCode !== 0 && !r.stdOut) throw new Error("Could not reach DeepL.");
    return parseCurlOutput(r.stdOut).text;
  } finally {
    Neutralino.filesystem.remove(bodyFile).catch(() => {});
  }
}

export async function translateWithDeepL(text) {
  if (!isDesktop) throw new Error("Translation works in the desktop app.");
  if (!hasDeepLKey()) throw new Error("Add your DeepL key in Settings.");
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

export async function testDeepLKey(key) {
  if (!isWindows()) throw new Error("DeepL translation works in the Windows app.");
  const candidate = String(key || "").trim() || deeplKey;
  if (!candidate) throw new Error("Add your DeepL key in Settings.");
  await callDeepL("cassette player", false, undefined, candidate);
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
  if (!hasDeepLKey()) return "";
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
