"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeFeedUrl, isLoadableFeedUrl, sameFeedUrl, canonicalUrl, dedupeItems, snippet, ruleMatches, cleanSummary, moveFeedInList, namedFolderNames, allFoldersCollapsed, authorIsFeedTitle, normalizeToolbarOrder, nextFeedSort, keyDesc, PRESETS, ACTION_LABELS,
  isInactiveFeed,
  classifyError,
  contentHash,
  resolveReadingPosition,
  emptyStateFor,
  THEME_SETS,
  resolveThemeName,
  migrateTheme,
  initialsFor,
  viaLabel,
  formatAttempted
} = require("../utils.js");

test("normalizeFeedUrl adds https to a bare address and upgrades http", () => {
  assert.equal(normalizeFeedUrl("example.com/feed"), "https://example.com/feed");
  assert.equal(normalizeFeedUrl("http://example.com/feed"), "https://example.com/feed");
  assert.equal(normalizeFeedUrl("https://example.com/feed"), "https://example.com/feed");
});

test("theme sets pair a light and a dark variant, and old themes migrate", () => {
  assert.deepEqual(Object.keys(THEME_SETS), ["default", "dracula", "oled"]);
  assert.equal(resolveThemeName("default", true), "dark");
  assert.equal(resolveThemeName("default", false), "light");
  assert.equal(resolveThemeName("dracula", true), "dracula");
  assert.equal(resolveThemeName("dracula", false), "alucard");
  assert.equal(resolveThemeName("oled", true), "oled");
  assert.equal(resolveThemeName("oled", false), "white");
  assert.equal(resolveThemeName("nope", true), "dark", "unknown set falls back to Default");
  assert.deepEqual(migrateTheme("dracula"), { themeMode: "dark", themeSet: "dracula" });
  assert.deepEqual(migrateTheme("alucard"), { themeMode: "light", themeSet: "dracula" });
  assert.deepEqual(migrateTheme("oled"), { themeMode: "dark", themeSet: "oled" });
  assert.deepEqual(migrateTheme("white"), { themeMode: "light", themeSet: "oled" });
  assert.deepEqual(migrateTheme("system"), { themeMode: "system", themeSet: "default" });
  assert.deepEqual(migrateTheme("dark"), { themeMode: "dark", themeSet: "default" });
});

test("isLoadableFeedUrl requires http(s) and a real hostname (#365)", () => {
  assert.equal(isLoadableFeedUrl("https://example.com/feed"), true);
  assert.equal(isLoadableFeedUrl("http://example.com/feed"), true);
  assert.equal(isLoadableFeedUrl("example.com/feed"), true);
  assert.equal(isLoadableFeedUrl("https://localhost:8080/feed"), true);
  assert.equal(isLoadableFeedUrl("https://127.0.0.1/feed"), true);
  assert.equal(isLoadableFeedUrl("not a url"), false);
  assert.equal(isLoadableFeedUrl("ftp://example.com/feed"), false);
  assert.equal(isLoadableFeedUrl("https://example/feed"), false);
  assert.equal(isLoadableFeedUrl(""), false);
});

test("sameFeedUrl ignores www and a trailing slash, but not path case", () => {
  assert.equal(sameFeedUrl("https://www.example.com/feed/", "https://example.com/feed"), true);
  assert.equal(sameFeedUrl("https://example.com/Feed.xml", "https://example.com/feed.xml"), false);
  assert.equal(sameFeedUrl("https://example.com/feed", "https://other.com/feed"), false);
});

test("canonicalUrl strips tracking params, fragments, and www, and sorts the rest", () => {
  assert.equal(canonicalUrl("https://www.example.com/a/?utm_source=x&b=2#frag"), "https://example.com/a?b=2");
  assert.equal(canonicalUrl("https://example.com/a/?fbclid=1&gclid=2"), "https://example.com/a");
  assert.equal(canonicalUrl("https://example.com/a/?z=1&a=2"), "https://example.com/a?a=2&z=1");
  assert.equal(canonicalUrl("https://example.com/a/"), "https://example.com/a");
});

test("dedupeItems collapses the same canonical URL and keeps the first", () => {
  const a = { url: "https://example.com/a/?utm_source=x" };
  const b = { url: "https://example.com/a/" };
  const c = { url: "https://example.com/b/" };
  assert.deepEqual(dedupeItems([a, b, c]), [a, c]);
  // A stored canonical value is used instead of re-parsing the URL.
  const d = { url: "https://example.com/a/?utm_source=x", canonical: "https://example.com/a" };
  assert.deepEqual(dedupeItems([d, b]), [d]);
});

test("snippet shortens at a word boundary and leaves short text alone", () => {
  assert.equal(snippet("short", 10), "short");
  assert.equal(snippet("one two three four", 10), "one two…");
});

test("ruleMatches respects scope, keyword, and author, and requires enabled", () => {
  const feed = { id: "f1", group: "Space" };
  const item = { title: "NASA Launches Rover", author: "Jane Doe" };
  const base = { enabled: true, scope: "all", keyword: "NASA", author: "" };
  assert.equal(ruleMatches(base, feed, item), true);
  assert.equal(ruleMatches({ ...base, enabled: false }, feed, item), false);
  assert.equal(ruleMatches({ ...base, keyword: "nasa" }, feed, item), true);
  assert.equal(ruleMatches({ ...base, keyword: "Mars" }, feed, item), false);
  assert.equal(ruleMatches({ ...base, author: "jane" }, feed, item), true);
  assert.equal(ruleMatches({ ...base, author: "John" }, feed, item), false);
  assert.equal(ruleMatches({ ...base, scope: "feed:f1" }, feed, item), true);
  assert.equal(ruleMatches({ ...base, scope: "feed:f2" }, feed, item), false);
  assert.equal(ruleMatches({ ...base, scope: "folder:Space" }, feed, item), true);
  assert.equal(ruleMatches({ ...base, scope: "folder:Other" }, feed, item), false);
});

test("cleanSummary strips Hacker News boilerplate and APOD navigation", () => {
  assert.equal(cleanSummary("Article URL: https://example.com/ · Comments URL: https://news.ycombinator.com/item?id=1 · Points: 42 # Comments: 7"), "42 points · 7 comments");
  assert.equal(cleanSummary("A real summary. Today's APOD Archive Submissions Previous APOD"), "A real summary.");
  assert.equal(cleanSummary("A plain summary."), "A plain summary.");
});

test("moveFeedInList reorders within a folder", () => {
  const feeds = [{ id: "a", group: "Space" }, { id: "b", group: "Space" }, { id: "c", group: "Space" }];
  moveFeedInList(feeds, "a", { kind: "row", feedId: "c", before: false });
  assert.deepEqual(feeds.map(f => f.id), ["b", "c", "a"]);
  moveFeedInList(feeds, "a", { kind: "row", feedId: "b", before: true });
  assert.deepEqual(feeds.map(f => f.id), ["a", "b", "c"]);
});

test("moveFeedInList moves a feed into another folder at a row", () => {
  const feeds = [{ id: "a", group: "Space" }, { id: "b", group: "" }, { id: "c", group: "" }];
  const moved = moveFeedInList(feeds, "a", { kind: "row", feedId: "c", before: true });
  assert.equal(moved.group, "");
  assert.deepEqual(feeds.map(f => f.id), ["b", "a", "c"]);
});

test("moveFeedInList appends to a folder on a folder drop", () => {
  const feeds = [{ id: "a", group: "" }, { id: "b", group: "Space" }, { id: "c", group: "Space" }];
  moveFeedInList(feeds, "a", { kind: "folder", group: "Space" });
  assert.deepEqual(feeds.map(f => [f.id, f.group]), [["b", "Space"], ["c", "Space"], ["a", "Space"]]);
  moveFeedInList(feeds, "b", { kind: "folder", group: "" });
  assert.deepEqual(feeds.map(f => [f.id, f.group]), [["c", "Space"], ["a", "Space"], ["b", ""]]);
});

test("moveFeedInList is a no-op for an unknown feed or a drop on itself", () => {
  const feeds = [{ id: "a", group: "Space" }, { id: "b", group: "Space" }];
  assert.equal(moveFeedInList(feeds, "z", { kind: "row", feedId: "b", before: true }), null);
  assert.deepEqual(feeds.map(f => f.id), ["a", "b"]);
  const moved = moveFeedInList(feeds, "a", { kind: "row", feedId: "a", before: true });
  assert.equal(moved.id, "a");
  assert.deepEqual(feeds.map(f => f.id), ["a", "b"]);
});

test("moveFeedInList never stores a non-string group", () => {
  const feeds = [{ id: "a", group: "Space" }, { id: "b", group: { name: "Space" } }, { id: "c", group: "" }];
  const moved = moveFeedInList(feeds, "a", { kind: "row", feedId: "b", before: true });
  assert.equal(moved.group, "");
  assert.equal(typeof moved.group, "string");
  const moved2 = moveFeedInList(feeds, "c", { kind: "folder", group: { name: "Space" } });
  assert.equal(moved2.group, "");
  assert.equal(typeof moved2.group, "string");
});

test("no duplicate top-level function declarations in the app source", () => {
  // Two functions with the same name silently shadow each other: the
  // drag handler once called the organize dialog's moveFeed(feedId,
  // folder) instead of the drag one, storing the whole drop-target
  // object as the feed's folder ("[object Object]").
  const fs = require("node:fs");
  const path = require("node:path");
  for (const file of ["app.js", "utils.js"]) {
    const src = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const names = [...src.matchAll(/^function ([A-Za-z0-9_]+)\(/gm)].map(m => m[1]);
    const seen = new Set();
    for (const name of names) {
      assert.ok(!seen.has(name), `${file} declares function ${name} more than once`);
      seen.add(name);
    }
  }
});

test("namedFolderNames returns sorted unique named folders, skipping ungrouped", () => {
  assert.deepEqual(namedFolderNames([{ group: "Tech" }, { group: "" }, { group: "News" }, { group: "Tech" }, { group: null }, {}]), ["News", "Tech"]);
  assert.deepEqual(namedFolderNames([{ group: "" }]), []);
  assert.deepEqual(namedFolderNames([]), []);
});

test("allFoldersCollapsed is true only when every named folder is collapsed", () => {
  assert.equal(allFoldersCollapsed(["News", "Tech"], new Set(["News", "Tech"])), true);
  assert.equal(allFoldersCollapsed(["News", "Tech"], new Set(["News"])), false);
  assert.equal(allFoldersCollapsed(["News"], new Set()), false);
  assert.equal(allFoldersCollapsed([], new Set()), false);
});

test("authorIsFeedTitle matches the author to the feed title, ignoring case and whitespace", () => {
  assert.equal(authorIsFeedTitle("Bart D. Ehrman", "Bart D. Ehrman"), true);
  assert.equal(authorIsFeedTitle(" bart d. ehrman ", "Bart D. Ehrman"), true);
  assert.equal(authorIsFeedTitle("John Smith", "Bart D. Ehrman"), false);
  assert.equal(authorIsFeedTitle("", "Bart D. Ehrman"), false);
  assert.equal(authorIsFeedTitle(null, "Bart D. Ehrman"), false);
  assert.equal(authorIsFeedTitle("Bart D. Ehrman", ""), false);
});

test("normalizeToolbarOrder keeps stored order, drops unknown keys, appends missing ones", () => {
  const keys = ["a", "b", "c", "d"];
  assert.deepEqual(normalizeToolbarOrder(["c", "a", "zzz"], keys, keys), ["c", "a", "b", "d"]);
  assert.deepEqual(normalizeToolbarOrder(null, keys, keys), ["a", "b", "c", "d"]);
  assert.deepEqual(normalizeToolbarOrder([], keys, keys), ["a", "b", "c", "d"]);
  assert.deepEqual(normalizeToolbarOrder(["d", "b"], keys, keys), ["d", "b", "a", "c"]);
});

test("nextFeedSort cycles global to newest to oldest and back", () => {
  assert.equal(nextFeedSort(undefined), "newest");
  assert.equal(nextFeedSort("global"), "newest");
  assert.equal(nextFeedSort("newest"), "oldest");
  assert.equal(nextFeedSort("oldest"), "global");
});

test("keyDesc normalizes a keyboard event to a preset descriptor", () => {
  // keyDesc reads e.code, so Shift+1 still reads as "1" (not "!").
  const ev = (code, mods = {}) => ({ code, key: mods.key || "", shiftKey: !!mods.shift, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, metaKey: !!mods.meta });
  assert.equal(keyDesc(ev("KeyJ")), "j");
  assert.equal(keyDesc(ev("KeyA", { shift: true })), "Shift+a");
  assert.equal(keyDesc(ev("Digit1", { shift: true })), "Shift+1");
  assert.equal(keyDesc(ev("Digit0")), "0");
  assert.equal(keyDesc(ev("Slash", { shift: true })), "Shift+/");
  assert.equal(keyDesc(ev("Space")), "Space");
  assert.equal(keyDesc(ev("Space", { shift: true })), "Shift+Space");
  assert.equal(keyDesc(ev("KeyM", { ctrl: true })), "Ctrl+m");
  assert.equal(keyDesc(ev("Equal")), "=");
  assert.equal(keyDesc(ev("BracketLeft")), "[");
});

test("every preset action has a help label, and no preset binds a browser-reserved key", () => {
  const reserved = new Set(["Ctrl+w", "Ctrl+t", "Ctrl+n", "Ctrl+l", "Ctrl+d", "Ctrl+h", "Ctrl+j", "Ctrl+s", "Ctrl+p", "Ctrl+f", "Ctrl+u", "Ctrl+a", "Ctrl+c", "Ctrl+v", "Ctrl+x", "Ctrl+z", "Ctrl+r", "Ctrl+g", "Ctrl+b", "Ctrl+e", "Ctrl+k", "Ctrl+0", "Ctrl+=", "Ctrl+-"]);
  for (const [name, preset] of Object.entries(PRESETS)) {
    assert.ok(preset.name, `${name} has a display name`);
    for (const [desc, action] of Object.entries(preset.keys)) {
      assert.ok(ACTION_LABELS[action], `${name}: action "${action}" (${desc}) has no help label`);
      assert.ok(!reserved.has(desc), `${name}: "${desc}" is a browser-reserved key`);
    }
  }
});

test("the Inoreader default opens with j/k, moves with n/p, and adds a feed with a", () => {
  const keys = PRESETS.inoreader.keys;
  assert.equal(keys["j"], "nextOpen");
  assert.equal(keys["k"], "prevOpen");
  assert.equal(keys["n"], "moveNext");
  assert.equal(keys["p"], "movePrev");
  assert.equal(keys["a"], "addFeed");
  assert.equal(keys["Shift+a"], "markVisibleRead");
  assert.equal(keys["w"], "fullArticle");
  assert.equal(keys["h"], "help");
  assert.equal(keys["Shift+/"], "help");
  assert.equal(keys["d"], "sidebarToggle");
  assert.equal(keys["="], "textBigger");
  assert.equal(keys["-"], "textSmaller");
  assert.equal(keys["0"], "textReset");
});

test("every preset keeps the shared spine (open, original, save, refresh, search, help)", () => {
  for (const [name, preset] of Object.entries(PRESETS)) {
    const k = preset.keys;
    assert.equal(k["o"], "openSelected", `${name}: o opens the selected article`);
    assert.equal(k["v"], "openOriginal", `${name}: v opens the original`);
    // Miniflux is the one exception: s saves to a service (share) and
    // f stars (save), per its own docs.
    if (name === "miniflux") {
      assert.equal(k["s"], "share", `${name}: s shares`);
      assert.equal(k["f"], "save", `${name}: f saves`);
    } else {
      assert.equal(k["s"], "save", `${name}: s saves`);
    }
    assert.equal(k["r"], "refresh", `${name}: r refreshes`);
    assert.equal(k["/"], "search", `${name}: / searches`);
    assert.ok(k["Shift+/"] === "help" || k["h"] === "help", `${name}: help is reachable`);
    assert.equal(k["g a"], "goAll", `${name}: g a goes to All`);
  }
});

test("isInactiveFeed flags a feed whose newest article is older than the threshold", () => {
  const now = Date.now();
  const day = 86400000;
  const base = { error: "", lastSuccess: now, lastPublished: now - 100 * day };
  assert.equal(isInactiveFeed(base, now, 90), true, "100 days old is inactive at 90 days");
  assert.equal(isInactiveFeed({ ...base, lastPublished: now - 10 * day }, now, 90), false, "10 days old is active");
  assert.equal(isInactiveFeed({ ...base, lastPublished: now - 100 * day, error: "boom" }, now, 90), false, "a failing feed is not inactive");
  assert.equal(isInactiveFeed({ ...base, lastPublished: now - 100 * day, lastSuccess: 0 }, now, 90), false, "no successful fetch is not inactive");
  assert.equal(isInactiveFeed({ ...base, lastPublished: null }, now, 90), false, "no published date is not inactive");
  assert.equal(isInactiveFeed({ ...base, lastPublished: now - 100 * day }, now, 120), false, "threshold is honored");
});

test("classifyError names the failure category when the browser can tell", () => {
  assert.equal(classifyError({ name: "AbortError" }, false, 30), "Timed out after 30s. The publisher did not respond in time.", "timeout");
  assert.match(classifyError(new Error("Failed to fetch"), false), /cross-origin requests \(CORS\)/, "CORS/network");
  assert.match(classifyError(new Error("Failed to fetch"), true), /only serves http:/, "http-only address is named");
  assert.equal(classifyError(new Error("HTTP 404"), false), "The publisher answered with HTTP 404.", "HTTP status");
  assert.equal(classifyError(new Error("No feed link found on that page"), false), "No feed link found on that page", "no feed link passes through");
  assert.equal(classifyError(new Error("not a supported feed format"), false), "not a supported feed format", "unsupported format passes through");
  assert.equal(classifyError(new Error("something odd"), false), "something odd", "unknown errors pass through without a false category");
  assert.equal(classifyError(null, false), "Could not load this feed.", "empty error gets a generic message");
});

test("resolveReadingPosition restores only a matching, in-range position", () => {
  const hash = contentHash("hello world");
  assert.equal(resolveReadingPosition({ scrollTop: 120, hash }, hash, 500), 120, "matching hash restores");
  assert.equal(resolveReadingPosition({ scrollTop: 900, hash }, hash, 500), 500, "past the end clamps to the end");
  assert.equal(resolveReadingPosition({ scrollTop: 120, hash }, contentHash("different text"), 500), null, "changed content is stale");
  assert.equal(resolveReadingPosition(null, hash, 500), null, "no saved position starts at top");
  assert.equal(resolveReadingPosition({ scrollTop: 120 }, hash, 500), null, "a position without a hash is stale");
  assert.equal(resolveReadingPosition({ scrollTop: 120, hash }, hash, 0), null, "nothing scrollable starts at top");
  assert.equal(resolveReadingPosition({ scrollTop: -5, hash }, hash, 500), 0, "negative position clamps to top");
  assert.equal(contentHash("abc"), contentHash("abc"), "hash is deterministic");
  assert.notEqual(contentHash("abc"), contentHash("abd"), "different text hashes differently");
});

test("emptyStateFor distinguishes views and loading/offline/failed states", () => {
  assert.equal(emptyStateFor("unread", {}).title, "Great job! You\u2019re all caught up.", "unread is congratulatory");
  assert.equal(emptyStateFor("saved", {}).action, "all", "saved offers All articles");
  assert.equal(emptyStateFor("queue", {}).title, "Nothing in your queue.", "queue names itself");
  assert.equal(emptyStateFor("snoozed", {}).action, "none", "snoozed has no action");
  assert.equal(emptyStateFor("tag", {}).title, "No articles with this tag.", "tag names itself");
  assert.equal(emptyStateFor("all", { hasFeeds: false }).action, "add", "no feeds offers Add a feed");
  assert.equal(emptyStateFor("all", { hasFeeds: true }).title, "Nothing to show.", "feeds but no articles is generic");
  assert.equal(emptyStateFor("all", { query: "nasa" }).action, "clear", "search offers Clear");
  assert.equal(emptyStateFor("all", { filter: "today" }).title, "Nothing in this time range.", "time filter names itself");
  assert.equal(emptyStateFor("all", { refreshing: true }).title, "Loading articles\u2026", "refreshing is a loading state");
  assert.equal(emptyStateFor("all", { online: false, hasArticles: false }).title, "You\u2019re offline.", "offline with nothing cached is distinct");
  assert.equal(emptyStateFor("feed", { viewFailed: true }).action, "activity", "failed view points at diagnostics");
  assert.equal(emptyStateFor("feed", { viewFailed: true, feedError: "Could not be reached from this browser." }).title, "This feed failed to load.", "a single failed feed names itself (#377)");
  assert.equal(emptyStateFor("feed", { viewFailed: true, feedError: "Could not be reached from this browser." }).text, "Could not be reached from this browser.", "a single failed feed shows its own error (#377)");
  assert.equal(emptyStateFor("feed", { viewFailed: true, feedError: "Could not be reached from this browser." }).action, "refresh", "a single failed feed offers a retry (#377)");
  assert.equal(emptyStateFor("feed", {}).title, "No articles from this feed.", "a healthy empty feed is distinct from a failed one (#377)");
  assert.equal(emptyStateFor("all", { online: false, hasArticles: true }).action, "add", "offline with cached articles is a normal empty view");
});

test("viaLabel names each retrieval provider", () => {
  assert.equal(viaLabel("feed"), "Direct");
  assert.equal(viaLabel("wp"), "WordPress API");
  assert.equal(viaLabel("proxy"), "rss2json");
  assert.equal(viaLabel("allorigins"), "AllOrigins");
  assert.equal(viaLabel("unknown"), "unknown");
});
test("formatAttempted joins attempted providers in fallback order", () => {
  assert.equal(formatAttempted(["feed", "proxy", "allorigins"]), "Direct \u2192 rss2json \u2192 AllOrigins");
  assert.equal(formatAttempted(["wp"]), "WordPress API");
  assert.equal(formatAttempted([]), "");
  assert.equal(formatAttempted(null), "");
});
test("initialsFor derives one or two letters from a feed title", () => {
  assert.equal(initialsFor("BBC News"), "BN", "two words take both initials");
  assert.equal(initialsFor("NASA"), "NA", "one word takes two letters");
  assert.equal(initialsFor("Jekyll"), "JE", "one word");
  assert.equal(initialsFor("The Verge"), "TV", "first two words");
  assert.equal(initialsFor("  spaced   out  "), "SO", "extra whitespace ignored");
  assert.equal(initialsFor(""), "?", "empty title gets a placeholder");
  assert.equal(initialsFor("a"), "A", "single letter");
});

const { backupReminderDue } = require("../utils.js");
test("backupReminderDue: off (interval 0) is never due", () => {
  const DAY = 86400000, now = Date.now();
  const iso = ms => new Date(ms).toISOString();
  assert.equal(backupReminderDue(null, 0, 0, now).due, false, "off, never backed up");
  assert.equal(backupReminderDue(iso(now - 90 * DAY), 0, 0, now).due, false, "off, old backup");
});
test("backupReminderDue: never backed up is due when on", () => {
  assert.deepEqual(backupReminderDue(null, 30, 0, Date.now()), { due: true, daysSince: null });
});
test("backupReminderDue: due once the interval has passed, not before", () => {
  const DAY = 86400000, now = Date.now();
  const iso = ms => new Date(ms).toISOString();
  assert.deepEqual(backupReminderDue(iso(now - 31 * DAY), 30, 0, now), { due: true, daysSince: 31 });
  assert.deepEqual(backupReminderDue(iso(now - 29 * DAY), 30, 0, now), { due: false, daysSince: 29 });
  assert.equal(backupReminderDue(iso(now - 30 * DAY), 30, 0, now).due, true, "exactly at the interval");
});
test("backupReminderDue: snoozed reminders are not due until the snooze ends", () => {
  const DAY = 86400000, now = Date.now();
  assert.equal(backupReminderDue(null, 30, now + DAY, now).due, false, "snoozed");
  assert.equal(backupReminderDue(null, 30, now - DAY, now).due, true, "snooze expired");
});

const { detectLanguage } = require("../utils.js");
test("detectLanguage: common Latin-script languages", () => {
  assert.equal(detectLanguage("The quick brown fox jumps over the lazy dog and the cat was there for the day and it was a good time to be here with friends").lang, "en", "English");
  assert.equal(detectLanguage("El gobierno anunció que la economía de los países de la región crecerá este año y que los precios de los alimentos bajarán para las familias").lang, "es", "Spanish");
  assert.equal(detectLanguage("Le gouvernement a annoncé que les prix des aliments vont baisser pour les familles et que le temps sera beau dans le pays").lang, "fr", "French");
  assert.equal(detectLanguage("Die Regierung hat angekündigt, dass die Preise für die Lebensmittel sinken werden und dass die Menschen in dem Land mehr Zeit haben").lang, "de", "German");
  assert.equal(detectLanguage("Il governo ha annunciato che i prezzi degli alimenti diminuiranno per le famiglie e che il tempo sarà bello nel paese").lang, "it", "Italian");
  assert.equal(detectLanguage("O governo anunciou que os preços dos alimentos vão baixar para as famílias e que o tempo será bom no país").lang, "pt", "Portuguese");
  assert.equal(detectLanguage("De regering heeft aangekondigd dat de prijzen van het voedsel zullen dalen voor de mensen en dat het weer goed zal zijn in het land").lang, "nl", "Dutch");
});
test("detectLanguage: non-Latin scripts", () => {
  assert.equal(detectLanguage("Правительство объявило, что цены на продукты питания снизятся для семей и что погода в стране будет хорошей").lang, "ru", "Russian");
  assert.equal(detectLanguage("Η κυβέρνηση ανακοίνωσε ότι οι τιμές των τροφίμων θα μειωθούν για τις οικογένειες και ότι ο καιρός στη χώρα θα είναι καλός").lang, "el", "Greek");
  assert.equal(detectLanguage("أعلنت الحكومة أن أسعار المواد الغذائية ستنخفض للأسر وأن الطقس في البلاد سيكون جيدا").lang, "ar", "Arabic");
  assert.equal(detectLanguage("政府宣布食品价格将下降，家庭的生活将得到改善，天气将会很好").lang, "zh", "Chinese");
  assert.equal(detectLanguage("政府は食品の価格が下がり、家族の生活が改善され、天気が良くなることを発表しました").lang, "ja", "Japanese");
  assert.equal(detectLanguage("정부는 식품 가격이 하락하고 가족의 생활이 개선되며 날씨가 좋아질 것이라고 발표했습니다").lang, "ko", "Korean");
});
test("detectLanguage: short text and mixed language are unknown", () => {
  assert.equal(detectLanguage("Hello world").lang, null, "short title");
  assert.equal(detectLanguage("").lang, null, "empty");
  assert.equal(detectLanguage("The cat and le chien").lang, null, "mixed, too few words");
  assert.equal(detectLanguage("The government said the prices will fall and le gouvernement a dit que les prix vont baisser pour les familles").lang, null, "mixed English/French, no clear winner");
  assert.equal(detectLanguage("A short note.").lang, null, "too short");
});

const { goalProgress } = require("../utils.js");
test("goalProgress: articles count once per day, reopening does not inflate", () => {
  const now = new Date("2026-11-29T12:00:00").getTime();
  const today = new Date("2026-11-29T09:00:00").getTime();
  const yesterday = new Date("2026-11-28T09:00:00").getTime();
  const items = [
    { id: "a", read: true, readAt: today },
    { id: "b", read: true, readAt: today },
    { id: "c", read: true, readAt: yesterday },
    { id: "d", read: false, readAt: null },
  ];
  assert.deepEqual(goalProgress(items, "articles", 5, 0, now), { done: 2, target: 5, pct: 40, met: false });
  assert.deepEqual(goalProgress(items, "articles", 2, 0, now), { done: 2, target: 2, pct: 100, met: true });
  // Off returns zero progress.
  assert.deepEqual(goalProgress(items, "off", 5, 0, now), { done: 0, target: 5, pct: 0, met: false });
});
test("goalProgress: reset zeroes progress without touching read state", () => {
  const now = new Date("2026-11-29T12:00:00").getTime();
  const morning = new Date("2026-11-29T09:00:00").getTime();
  const resetAt = new Date("2026-11-29T11:00:00").getTime();
  const items = [
    { id: "a", read: true, readAt: morning },
    { id: "b", read: true, readAt: now },
  ];
  assert.equal(goalProgress(items, "articles", 5, resetAt, now).done, 1, "only the article read after the reset counts");
});
test("goalProgress: minutes sum the estimated reading time of articles read today", () => {
  const now = new Date("2026-11-29T12:00:00").getTime();
  const today = new Date("2026-11-29T09:00:00").getTime();
  const body400 = "<p>" + "word ".repeat(400) + "</p>"; // 400 words = 2 min
  const body100 = "<p>" + "word ".repeat(100) + "</p>"; // 100 words = 1 min
  const items = [
    { id: "a", read: true, readAt: today, content: body400 },
    { id: "b", read: true, readAt: today, content: body100 },
    { id: "c", read: true, readAt: today, content: "<p>Too short.</p>" },
  ];
  assert.deepEqual(goalProgress(items, "minutes", 30, 0, now), { done: 3, target: 30, pct: 10, met: false });
});

test("articleSyncKey is stable across devices (canonical URL, not feed id)", () => {
  const { articleSyncKey } = require("../utils.js");
  const a = { id: "feed-1|guid-1", feedId: "feed-1", canonical: "https://example.com/article", url: "https://www.example.com/article?utm_source=rss#top", guid: "guid-1" };
  const b = { id: "feed-9|guid-1", feedId: "feed-9", canonical: "https://example.com/article", url: "https://example.com/article", guid: "guid-1" };
  assert.equal(articleSyncKey(a), articleSyncKey(b));
  const c = { id: "feed-1|guid-2", feedId: "feed-1", canonical: "https://example.com/other", url: "https://example.com/other", guid: "guid-2" };
  assert.notEqual(articleSyncKey(a), articleSyncKey(c));
});
