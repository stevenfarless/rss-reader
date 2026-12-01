import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, installScript] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../pwa-install.js", import.meta.url), "utf8")
]);

const dialogStart = html.indexOf('<dialog id="settingsDialog"');
const dialogEnd = html.indexOf("</dialog>", dialogStart);
const settingsDialog = dialogStart >= 0 && dialogEnd >= 0
  ? html.slice(dialogStart, dialogEnd + "</dialog>".length)
  : "";

test("settings dialog keeps all existing setting controls", () => {
  assert.ok(settingsDialog, "settings dialog exists");
  const ids = [
    "themeSelect", "themePreviews", "widthSelect", "textAlignSelect", "sizeSelect", "fontSelect", "lineHeightSelect",
    "progressSelect", "mobileBarSelect", "shortcutPresetSelect", "cardExcerptSelect",
    "cardImageToggle", "toolbarOrderList", "hideDuplicatesToggle", "markReadOnOpenToggle",
    "shortcutCoachingToggle", "shortcutBarToggle", "globalRefreshMinutesSelect",
    "retentionDaysSelect", "retentionCountSelect", "backgroundSyncToggle",
    "notifyNewToggle", "syncNote", "appVersion", "checkUpdates", "updateStatus",
    "exportBackup", "importBackup", "backupFile", "exportAnnotationsJSON",
    "exportAnnotationsMarkdown", "storageUsage", "previewCleanup", "openFeedHealth",
    "openStats", "exportSettings", "importSettings", "settingsFile", "organize",
    "manageRules", "importOpml", "exportOpml", "opmlFile", "saveSettings"
  ];
  for (const id of ids) {
    assert.ok(settingsDialog.includes('id="' + id + '"'), id + " remains available");
  }
});

test("settings are grouped into labelled, non-empty sections", () => {
  assert.ok(settingsDialog);
  const sections = [...settingsDialog.matchAll(/<section class="settings-section" data-settings-section="([^"]+)" aria-labelledby="([^"]+)">([\s\S]*?)<\/section>/g)];
  assert.deepEqual(sections.map(section => section[1]), [
    "reading", "feeds", "account", "data"
  ]);
  for (const section of sections) {
    assert.ok(section[3].includes('id="' + section[2] + '"'));
    assert.match(section[3], /<h3 class="settings-group"/);
  }
});

test("settings dialog retains native close and Done submission behavior", () => {
  assert.match(settingsDialog, /<form method="dialog">/);
  assert.match(settingsDialog, /<button class="x" value="cancel" aria-label="Close settings"/);
  assert.match(settingsDialog, /<button value="default" id="saveSettings" class="primary">Done<\/button>/);
});

test("theme select offers the mode, and the previews offer the sets", () => {
  assert.match(settingsDialog, /<select id="themeSelect"><option value="light">Light<\/option><option value="dark">Dark<\/option><option value="system">System<\/option><\/select>/);
  assert.ok(settingsDialog.includes('aria-label="Theme set"'), "previews are the set picker");
});

test("every password field sits inside a form (#384)", () => {
  // Walk the page tracking form depth; each password input must be
  // inside one, so password managers can fill it and Enter submits.
  let depth = 0, checked = 0;
  const re = /<form[\s>]|<\/form>|<input[^>]*type="password"/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith("<form")) depth++;
    else if (m[0] === "</form>") depth--;
    else {
      assert.ok(depth >= 1, `password field outside a form: ${m[0].slice(0, 80)}`);
      checked++;
    }
  }
  assert.ok(checked >= 6, `expected at least 6 password fields, found ${checked}`);
});

test("no all-caps eyebrow text remains anywhere in the page", () => {
  for (const label of [
    "FEED PROBLEM", "HIGHLIGHT", "ARTICLE NOTE", "RENAME FEED",
    "LAYOUT FOR THIS FEED", "REMOVE ALL FEEDS",
  ]) {
    assert.ok(!html.includes(`>${label}</p>`), `${label} eyebrow is sentence case`);
  }
  assert.ok(!html.includes('<p class="eyebrow">SYNC</p>'), "SYNC eyebrow is sentence case");
  assert.ok(!html.includes('<p class="eyebrow">ACCOUNT</p>'), "ACCOUNT eyebrow is sentence case");
});

test("settings dialog has no eyebrow and sentence-case section headings", () => {
  assert.ok(!settingsDialog.includes('class="eyebrow"'), "the PREFERENCES eyebrow is gone");
  assert.ok(!settingsDialog.includes("PREFERENCES"), "no all-caps eyebrow text remains");
  for (const heading of [
    '<h3 class="settings-group" id="settingsReadingTitle">Reading</h3>',
    '<h3 class="settings-group" id="settingsFeedsTitle">Feeds</h3>',
    '<h3 class="settings-group" id="settingsAccountTitle">Account &amp; sync</h3>',
    '<h3 class="settings-group" id="settingsDataTitle">Data</h3>',
  ]) {
    assert.ok(settingsDialog.includes(heading), `${heading} is present and sentence case`);
  }
});

test("PWA installation guidance is inserted in the Data section", () => {
  assert.match(installScript, /#settingsDialog \.settings-section\[data-settings-section='data'\]/);
  assert.match(installScript, /applicationHeading\.after\(button\)/);
});
