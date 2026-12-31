import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

test("prepare-build never writes the provided DeepL key into the config", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "buyee-prepare-build-"));
  const fakeKey = "fake-deepl-key-for-test-only";
  try {
    fs.mkdirSync(path.join(root, "scripts"));
    fs.copyFileSync(new URL("../scripts/prepare-build.mjs", import.meta.url), path.join(root, "scripts", "prepare-build.mjs"));
    fs.copyFileSync(new URL("../neutralino.config.json", import.meta.url), path.join(root, "neutralino.config.json"));
    const result = spawnSync(process.execPath, [path.join(root, "scripts", "prepare-build.mjs")], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, DEEPL_API_KEY: fakeKey }
    });
    assert.equal(result.status, 0, result.stderr);
    const output = fs.readFileSync(path.join(root, "neutralino.config.json"), "utf8");
    assert.doesNotMatch(output, new RegExp(fakeKey));
    assert.doesNotMatch(output, /DEEPL_KEY/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
