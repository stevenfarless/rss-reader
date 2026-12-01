/* Pure helpers shared by the reader and its tests. No DOM, no state:
   these functions are deterministic and safe to import in Node. Loaded
   as a classic script before app.js, so app.js uses the same globals. */
function normalizeFeedUrl(raw) {
  let s = String(raw || "").trim();
  // Accept a bare address ("example.com/feed", "example.com") — assume https.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  const u = new URL(s);
  if (u.protocol === "http:") u.protocol = "https:";
  return u.href;
}
/* A feed address the reader can actually fetch (#365): an http(s)
   URL with a real hostname. normalizeFeedUrl alone accepts anything
   URL-parseable — "not a url" becomes https://not%20a%20url/ and an
   ftp: address stays ftp: — so the OPML preview uses this to decide
   whether an address counts as available. */
function isLoadableFeedUrl(raw) {
  let u;
  try { u = new URL(normalizeFeedUrl(raw)); } catch { return false; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const host = u.hostname;
  if (!host) return false;
  if (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
  return host.includes(".");
}
function sameFeedUrl(a, b) {
  try {
    const na = new URL(a), nb = new URL(b);
    // Only the scheme and host are case-insensitive: URL paths are
    // case-sensitive, so /Feed.xml and /feed.xml are different feeds.
    const norm = u => (u.protocol + "//" + u.hostname.replace(/^www\./, "").toLowerCase() + u.pathname.replace(/\/$/, "") + u.search);
    return norm(na) === norm(nb);
  } catch { return a === b; }
}
/* Canonical article URL (#115): the strict duplicate definition. The
   same story at the same address is one article, even when feeds carry
   it with different tracking parameters, a fragment, or a www prefix.
   A different address is a different article, even with the same title. */
const TRACKING_PARAMS = /^(utm_|fbclid|gclid|mc_cid|mc_eid)/i;
const canonicalUrl = u => {
  try {
    const p = new URL(u);
    p.hash = "";
    p.hostname = p.hostname.replace(/^www\./, "").toLowerCase();
    [...p.searchParams.keys()].forEach(k => { if (TRACKING_PARAMS.test(k)) p.searchParams.delete(k); });
    p.searchParams.sort();
    p.pathname = p.pathname.replace(/\/+$/, "") || "/";
    return p.href;
  } catch { return String(u || ""); }
};
function dedupeItems(a) {
  const seen = new Set();
  return a.filter(x => {
    // The canonical URL is stored at save time; older items predate
    // the field and fall back to computing it.
    const k = x.canonical || canonicalUrl(x.url);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
/* Shorten text to n characters at a word boundary, with an ellipsis. */
const snippet = (s, n) => {
  s = String(s || "");
  if (s.length <= n) return s;
  const cut = s.slice(0, n).replace(/\s+\S*$/, "");
  return (cut || s.slice(0, n)) + "…";
};
/* Rules (#109): a rule matches when its scope (all feeds, one folder,
   or one feed) matches and every condition it sets (title keyword,
   author) matches. */
function ruleMatches(rule, feed, item) {
  if (!rule.enabled) return false;
  if (rule.scope?.startsWith("feed:")) { if (feed.id !== rule.scope.slice(5)) return false; }
  else if (rule.scope?.startsWith("folder:")) { if ((feed.group || "") !== rule.scope.slice(7)) return false; }
  if (rule.keyword && !(item.title || "").toLowerCase().includes(rule.keyword.toLowerCase())) return false;
  if (rule.author && !(item.author || "").toLowerCase().includes(rule.author.toLowerCase())) return false;
  return true;
}
/* Strip publisher boilerplate out of summaries before they reach the
   list. Hacker News descriptions are "Article URL: … Comments URL: …
   Points: N # Comments: M"; some feeds (e.g. NASA APOD via WordPress)
   ship site navigation in the summary, which is cut at the first nav
   marker with the leading header tokens dropped. */
const NAV_MARKERS = ["Today's APOD", "Archive Submissions", "Previous APOD"];
const cleanSummary = s => {
  // Curly apostrophes/quotes (e.g. "Today’s APOD" from a decoded
  // excerpt) must be normalized before the marker match below.
  s = (s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').trim();
  const hn = s.match(/Article URL:.*?Points:\s*(\d+)\s*# Comments:\s*(\d+)/i);
  if (hn) return `${hn[1]} points · ${hn[2]} comments`;
  let cut = s.length;
  for (const m of NAV_MARKERS) {
    const i = s.indexOf(m);
    if (i >= 0 && i < cut) cut = i;
  }
  s = s.slice(0, cut).trim();
  // The navigation cut leaves a leading run of header tokens
  // ("APOD Astronomy Picture of the Day"); drop them.
  const lead = s.match(/^(?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,4}\s+){1,3}(?=[A-Z])/);
  if (lead && s.length > lead[0].length + 20) s = s.slice(lead[0].length).trim();
  return s;
};

/* Move a feed within the sidebar list (#182): reorder it, or move it
   into another folder (or out to Ungrouped). `target` is either
   { kind: "row", feedId, before } (drop on a feed row, joining that
   feed's folder) or { kind: "folder", group } (drop on a folder head
   or container: append at the end of that folder; "" is Ungrouped).
   Mutates the array in place and returns the moved feed, or null when
   the dragged feed is unknown. Dropping a feed on itself is a no-op. */
function moveFeedInList(feeds, draggedId, target) {
  const from = feeds.findIndex(f => f.id === draggedId);
  if (from < 0) return null;
  const [feed] = feeds.splice(from, 1);
  if (target.kind === "row") {
    const to = feeds.findIndex(f => f.id === target.feedId);
    if (to < 0) { feeds.splice(from, 0, feed); return feed; }
    feed.group = typeof feeds[to].group === "string" ? feeds[to].group : "";
    feeds.splice(target.before ? to : to + 1, 0, feed);
  } else {
    feed.group = typeof target.group === "string" ? target.group : "";
    let at = feeds.length;
    for (let i = feeds.length - 1; i >= 0; i--) {
      if ((feeds[i].group || "") === feed.group) { at = i + 1; break; }
    }
    feeds.splice(at, 0, feed);
  }
  return feed;
}

/* Whether the article author is already shown as the feed title, so
   the card should not repeat it in the bottom row. */
function authorIsFeedTitle(author, feedTitle) {
  const a = (author || "").trim().toLowerCase();
  const t = (feedTitle || "").trim().toLowerCase();
  return !!a && a === t;
}

/* The named folders a set of feeds belongs to, sorted; ungrouped ("")
   is not a folder and is left out. */
function namedFolderNames(feeds) {
  return [...new Set(feeds.map(f => f.group).filter(g => typeof g === "string" && g))].sort((a, b) => a.localeCompare(b));
}
/* Cycle a feed's own sort (#183): use global, then newest, then
   oldest, then back to global. */
function nextFeedSort(current) {
  return !current || current === "global" ? "newest" : current === "newest" ? "oldest" : "global";
}

/* Normalize a stored reader-toolbar button order (#197): keep known
   keys in their stored order, drop unknown keys, and append any keys
   the stored order is missing (so a new button still appears). */
function normalizeToolbarOrder(stored, keys, fallback) {
  const list = Array.isArray(stored) ? stored.filter(k => keys.includes(k)) : [];
  const base = list.length ? list : [...fallback];
  const missing = keys.filter(k => !base.includes(k));
  return [...base, ...missing];
}

/* Whether every named folder is collapsed, so the collapse/expand-all
   toggle should offer "expand all". False when there are no folders. */
function allFoldersCollapsed(names, collapsed) {
  return names.length > 0 && names.every(n => collapsed.has(n));
}

/* ---------- keyboard shortcut presets (#185) ----------
   The default is Inoreader (the user's choice). Each preset is a map
   from a normalized key descriptor to an action name; the keydown
   handler dispatches through the active preset's map. A descriptor is
   built from e.code (so Shift+1 still reads as "1", not "!") with
   Ctrl+/Alt+/Shift+ prefixes. Only keys verified in the research
   (SHORTCUTS-RESEARCH-2026-11-20.md) are bound; the quick-access
   jump palette ("." and the g/d sequences that need it) is deferred,
   so "." is left unassigned in every preset. */
function keyDesc(e) {
  let base = "";
  const c = e.code || "";
  if (c.startsWith("Key")) base = c.slice(3).toLowerCase();
  else if (c.startsWith("Digit")) base = c.slice(5);
  else if (c === "Space") base = "Space";
  else if (c === "Escape") base = "Esc";
  else if (c === "Enter") base = "Enter";
  else if (c === "Tab") base = "Tab";
  else if (c === "Equal") base = "=";
  else if (c === "Minus") base = "-";
  else if (c === "BracketLeft") base = "[";
  else if (c === "BracketRight") base = "]";
  else if (c === "Slash") base = "/";
  else if (c === "Period") base = ".";
  else if (c === "Comma") base = ",";
  else if (c === "Quote") base = "'";
  else if (c === "Semicolon") base = ";";
  else if (c === "Backquote") base = "`";
  else if (c === "Backslash") base = "\\";
  else if (c === "ArrowUp") base = "ArrowUp";
  else if (c === "ArrowDown") base = "ArrowDown";
  else if (c === "ArrowLeft") base = "ArrowLeft";
  else if (c === "ArrowRight") base = "ArrowRight";
  else if (c === "PageUp") base = "PageUp";
  else if (c === "PageDown") base = "PageDown";
  else if (c === "Home") base = "Home";
  else if (c === "End") base = "End";
  else base = e.key || "";
  let d = "";
  if (e.ctrlKey) d += "Ctrl+";
  if (e.altKey) d += "Alt+";
  if (e.metaKey) d += "Meta+";
  if (e.shiftKey) d += "Shift+";
  return d + base;
}
/* Human-readable labels for the help dialog, per action. */
const ACTION_LABELS = {
  nextOpen: "Next article", prevOpen: "Previous article",
  moveNext: "Move to next article (without opening)", movePrev: "Move to previous article (without opening)",
  nextUnread: "Next unread article", prevUnread: "Previous unread article", oldestUnread: "Oldest unread article",
  openSelected: "Open selected article", openOriginal: "Open original article in a new tab",
  openBackground: "Open original in a new tab", openCurrentTab: "Open original in the current tab",
  toggleRead: "Toggle read / unread", toggleReadNext: "Toggle read, move to next", toggleReadPrev: "Toggle read, move to previous",
  markVisibleRead: "Mark all articles in this list read", markAbove: "Mark articles above the selected one read",
  markBelow: "Mark articles below the selected one read", markReadAdvance: "Mark as read and move to next",
  markUnreadSkip: "Mark as unread and move to next",
  save: "Save / unsave article", tag: "Add a tag to the open article", fullArticle: "Toggle full article / feed excerpt",
  share: "Share article", addFeed: "Add a feed", refresh: "Refresh all feeds", search: "Search articles",
  help: "Show this help", closeReader: "Back to the article list", sidebarToggle: "Show / hide the sidebar", focusMode: "Toggle focus reading mode",
  textBigger: "Larger article text", textSmaller: "Smaller article text", textReset: "Reset article text size",
  unreadView: "Show unread only", allView: "Show all articles", folderToggle: "Expand / collapse the folder",
  nextFeed: "Next feed", prevFeed: "Previous feed", parentFolder: "Select the parent folder",
  firstArticle: "First article in the list", lastArticle: "Last article in the list",
  scrollTop: "Scroll article to the top", copyUrl: "Copy article link", fullscreen: "Toggle full screen",
  unsubscribe: "Unsubscribe from this feed", editFeed: "Edit this feed's options",
  goAll: "Go to All articles", goUnread: "Go to Unread", goSaved: "Go to Saved", goSnoozed: "Go to Snoozed",
  goHighlights: "Go to Highlights", goToday: "Go to Today (Unread)", goIndex: "Go to All (Index)",
  goOrganize: "Open Folders & tags", goPrefs: "Open Settings", goStarred: "Go to Saved (Starred)",
  goFeeds: "Go to the feeds list", goHome: "Go to All (Home)"
};
/* The shared spine: these bindings are the same in nearly every
   reader, so each preset starts from them and overrides the keys
   that differ. */
const PRESET_SPINE = {
  "o": "openSelected", "Enter": "openSelected", "v": "openOriginal", "m": "toggleRead",
  "s": "save", "t": "tag", "w": "fullArticle", "r": "refresh", "/": "search",
  "Shift+/": "help", "h": "help", "Esc": "closeReader", "Ctrl+Shift+f": "focusMode",
  "g a": "goAll", "g u": "goUnread", "g s": "goSaved", "g z": "goSnoozed", "g h": "goHighlights",
  "g g": "firstArticle", "Ctrl+m": "markAbove", "Shift+m": "markBelow"
};
const PRESETS = {
  inoreader: { name: "Inoreader", keys: { ...PRESET_SPINE,
    "j": "nextOpen", "k": "prevOpen", "Space": "nextOpen", "Shift+Space": "prevOpen",
    "n": "moveNext", "p": "movePrev", "Shift+j": "nextUnread", "Shift+k": "prevUnread",
    "Shift+n": "moveNext", "Shift+p": "movePrev", "Shift+o": "openSelected",
    "a": "addFeed", "Shift+a": "markVisibleRead", "e": "share", "b": "openBackground",
    "=": "textBigger", "-": "textSmaller", "0": "textReset",
    "Shift+1": "unreadView", "Shift+2": "allView", "Shift+x": "folderToggle", "d": "sidebarToggle",
    "u": "closeReader"
  } },
  feedly: { name: "Feedly", keys: { ...PRESET_SPINE,
    "j": "nextOpen", "k": "prevOpen", "n": "moveNext", "p": "movePrev",
    "Shift+j": "nextFeed", "Shift+k": "prevFeed", "Shift+a": "markVisibleRead",
    "x": "markReadAdvance", "t": "save", "s": "save", "[": "sidebarToggle",
    "g t": "goToday", "g a": "goAll", "g l": "goSaved", "g i": "goIndex",
    "g o": "goOrganize", "g p": "goPrefs", "g f": "goStarred", "g g": "firstArticle",
    "u": "closeReader"
  } },
  newsblur: { name: "NewsBlur", keys: { ...PRESET_SPINE,
    "j": "moveNext", "k": "movePrev", "n": "nextUnread", "m": "oldestUnread", "u": "toggleRead",
    "s": "save", "Shift+a": "markVisibleRead", "Shift+j": "nextFeed", "Shift+k": "prevFeed",
    "Shift+Enter": "fullArticle", "Enter": "openSelected", "Space": "nextUnread", "Shift+Space": "prevUnread"
  } },
  feedbin: { name: "Feedbin", keys: { ...PRESET_SPINE,
    "j": "moveNext", "k": "movePrev", "ArrowDown": "moveNext", "ArrowUp": "movePrev",
    "Space": "nextUnread", "c": "fullArticle", "f": "share", "a": "addFeed",
    "e": "folderToggle", "Shift+e": "editFeed", "Shift+c": "copyUrl", "Shift+f": "fullscreen",
    "Shift+a": "markVisibleRead", "g u": "goUnread", "g s": "goSaved", "g a": "goAll",
    "u": "closeReader"
  } },
  freshrss: { name: "FreshRSS", keys: { ...PRESET_SPINE,
    "j": "nextOpen", "k": "prevOpen", "n": "moveNext", "p": "movePrev",
    "m": "toggleRead", "s": "save", "f": "fullscreen", "Shift+a": "markVisibleRead",
    "Shift+j": "nextFeed", "Shift+k": "prevFeed", "Alt+j": "nextFeed", "Alt+k": "prevFeed",
    "u": "closeReader"
  } },
  miniflux: { name: "Miniflux", keys: { ...PRESET_SPINE,
    "n": "moveNext", "j": "moveNext", "p": "movePrev", "k": "movePrev",
    "m": "toggleReadNext", "Shift+m": "toggleReadPrev", "Shift+a": "markVisibleRead",
    "f": "save", "s": "share", "d": "fullArticle", "g g": "firstArticle", "Shift+g": "lastArticle",
    "z t": "scrollTop", "Shift+r": "refresh", "#": "unsubscribe", "Shift+v": "openCurrentTab",
    "g u": "goUnread", "g b": "goStarred", "g f": "goFeeds", "g s": "goPrefs",
    "+": "addFeed", "u": "closeReader"
  } },
  oldreader: { name: "The Old Reader / Google Reader", keys: { ...PRESET_SPINE,
    "j": "nextOpen", "k": "prevOpen", "n": "moveNext", "p": "movePrev",
    "Shift+n": "nextFeed", "Shift+p": "prevFeed", "Shift+x": "folderToggle",
    "s": "save", "t": "tag", "Shift+s": "share", "e": "share", "Shift+a": "markVisibleRead",
    "f": "fullscreen", "u": "sidebarToggle", "a": "addFeed", "b": "openBackground", "x": "openSelected",
    "g h": "goHome", "g a": "goAll", "g s": "goSaved", "g u": "goUnread"
  } },
  bazqux: { name: "BazQux", keys: { ...PRESET_SPINE,
    "j": "nextOpen", "k": "prevOpen", "Shift+j": "nextFeed", "Shift+k": "prevFeed",
    "Shift+x": "folderToggle", "Shift+u": "parentFolder", "Shift+q": "markAbove", "Shift+z": "markBelow",
    "-": "textSmaller", "=": "textBigger", "Shift+-": "textSmaller", "Shift+=": "textBigger",
    "Shift+l": "markUnreadSkip", "u": "scrollTop", "Shift+a": "markVisibleRead", "s": "save", "m": "toggleRead",
    "d a": "goAll", "d s": "goSaved"
  } },
  commafeed: { name: "CommaFeed", keys: { ...PRESET_SPINE,
    "j": "nextOpen", "k": "prevOpen", "n": "moveNext", "p": "movePrev",
    "Space": "nextOpen", "m": "toggleRead", "s": "save", "Shift+j": "nextFeed", "Shift+k": "prevFeed",
    "Shift+a": "markVisibleRead", "v": "openOriginal", "u": "closeReader"
  } }
};

/* Vim is a first-class preset. The pane-navigation handler owns its
   movement keys, so remove the overlapping Inoreader bindings here. */
const vimKeys = { ...PRESETS.inoreader.keys };
for (const key of ["h", "j", "k", "d", "u", "Enter", "Space", "Shift+Space", "g g"]) delete vimKeys[key];
PRESETS.vim = { name: "Vim", keys: vimKeys };



// Shared lookup and event eligibility for contextual shortcut coaching.
function findShortcutForAction(presetName, action, presets = PRESETS) {
  const preset = presets?.[presetName];
  if (!preset?.keys || typeof action !== "string") return null;
  const match = Object.entries(preset.keys).find(([, boundAction]) => boundAction === action);
  return match?.[0] || null;
}

function isShortcutCoachPointerEvent(event, activation, now = Date.now(), maxAge = 1200) {
  return Boolean(
    event?.isTrusted === true &&
    Number(event.detail) > 0 &&
    activation?.isTrusted === true &&
    (activation.type === "mouse" || activation.type === "pen" || activation.type === "touch") &&
    Number.isFinite(activation.at) &&
    now >= activation.at &&
    now - activation.at <= maxAge
  );
}

/* Reading position (#256): a cheap deterministic hash of an
   article's body text, so a saved scroll position can be ignored when
   the content changed substantially. */
/* Article sync key (#217): a stable, cross-device identity for an
   article, derived from its canonical URL. Feed ids are random per
   device (crypto.randomUUID), so the local item id cannot be the sync
   key; the canonical URL is the same everywhere. */
function articleSyncKey(item) {
  const url = (item && (item.canonical || item.url || item.guid)) || "";
  return contentHash(canonicalUrl(url));
}
function contentHash(text) {
  const s = String(text || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h + ":" + s.length;
}

/* Reading position (#256): decide whether a saved scroll position is
   still usable for the article now open. Returns the scrollTop to
   restore, or null to start at the top. A position is stale when
   there is none, when the content hash differs (the article changed),
   or when there is nothing scrollable; a position past the end (the
   article shrank) is clamped to the end instead of discarded. */
function resolveReadingPosition(saved, currentHash, maxScroll) {
  if (!saved || typeof saved.scrollTop !== "number" || saved.hash !== currentHash) return null;
  if (!(maxScroll > 0)) return null;
  return Math.min(Math.max(0, saved.scrollTop), maxScroll);
}

/* Empty states (#273): pick the copy and action for an empty article
   list. The action names a button the app wires up: "add" opens Add a
   feed, "clear" clears the search/filter, "all" switches to All
   articles, "refresh" retries the feed(s), "activity" opens the
   Activity Center, "none" shows no button. Loading, offline, and
   failed states are distinct from a genuinely empty view. */
function emptyStateFor(view, opts) {
  const o = opts || {};
  // A refresh in progress may still fill the list: say so, don't
  // declare it empty.
  if (o.refreshing) return { title: "Loading articles\u2026", text: "Feed updates are being retrieved.", action: "none" };
  // A search or a time filter narrows the list: the empty state is
  // about the narrowing, not the view.
  if (o.query) return { title: "No articles match.", text: "No articles match \"" + o.query + "\".", action: "clear" };
  if (o.filter && o.filter !== "all") return { title: "Nothing in this time range.", text: "No articles match the current filter.", action: "clear" };
  // Offline with nothing cached: the view is empty because nothing
  // could load, not because there is nothing to read. Only an
  // explicit offline flag counts.
  if (o.online === false && !o.hasArticles) return { title: "You\u2019re offline.", text: "Articles will load when you reconnect.", action: "refresh" };
  // A single feed that failed: name the failure instead of the
  // generic copy, so an empty feed and a broken feed read differently.
  if (view === "feed" && o.feedError) return { title: "This feed failed to load.", text: o.feedError, action: "refresh" };
  // Every feed in this view failed: point at the diagnostics, not at
  // an empty library.
  if (o.viewFailed) return { title: "Feeds couldn\u2019t load.", text: "The feeds in this view failed to load. Check what went wrong.", action: "activity" };
  switch (view) {
    case "unread": return { title: "Great job! You\u2019re all caught up.", text: "You\u2019ve read everything. New articles will appear here.", action: "all" };
    case "saved": return { title: "Nothing saved yet.", text: "Save an article and it will wait for you here.", action: "all" };
    case "queue": return { title: "Nothing in your queue.", text: "Add an article to read it later.", action: "all" };
    case "podcasts": return { title: "No podcasts yet.", text: "Subscribe to a podcast feed and its episodes will appear here.", action: "all" };
    case "snoozed": return { title: "Nothing snoozed.", text: "Snoozed articles return here when their time comes.", action: "none" };
    case "tag": return { title: "No articles with this tag.", text: "No articles carry this tag.", action: "all" };
    case "savedSearch": return { title: "No articles match this saved search.", text: "Nothing matches this saved search right now.", action: "all" };
    case "feed": return { title: "No articles from this feed.", text: "This feed has no articles yet.", action: "refresh" };
    case "folder": return { title: "No articles in this folder.", text: "This folder has no articles yet.", action: "all" };
    case "highlights": return { title: "No highlights yet.", text: "Select text in an article to highlight it, with an optional note.", action: "none" };
    default: return o.hasFeeds
      ? { title: "Nothing to show.", text: "No articles in this view.", action: "all" }
      : { title: "No articles yet.", text: "Add a feed to start reading.", action: "add" };
  }
}

/* Favicon fallback (#274): initials from a feed title, for the badge
   shown when the publisher exposes no usable favicon. One or two
   uppercase letters: the first letters of the first two words, or the
   first two letters of a single word. */
/* Retrieval providers (#266): the services a feed load can go
   through. Only these names are stored or shown — never a URL or
   request data — so diagnostics carry no sensitive content. */
/* Backup reminders (#259): is a reminder due? intervalDays 0 means
   off. Due when the interval has passed since the last successful
   export (or there has never been one) and the reminder is not
   currently snoozed. Returns { due, daysSince } where daysSince is
   null when no backup has ever been exported. */
function backupReminderDue(lastBackupISO, intervalDays, snoozedUntilMs, nowMs) {
  if (!intervalDays || intervalDays <= 0) return { due: false, daysSince: null };
  const now = nowMs || Date.now();
  if (snoozedUntilMs && now < snoozedUntilMs) return { due: false, daysSince: null };
  if (!lastBackupISO) return { due: true, daysSince: null };
  const last = new Date(lastBackupISO).getTime();
  if (isNaN(last)) return { due: true, daysSince: null };
  const daysSince = Math.floor((now - last) / 86400000);
  return { due: daysSince >= intervalDays, daysSince };
}

/* Language detection (#268): entirely local, no network. Two stages:
   (1) a dominant non-Latin script decides the language (Hangul is
   Korean, hiragana/katakana is Japanese, Han alone is Chinese);
   (2) otherwise, common stopwords are counted for Latin-script
   languages. Conservative: short text, a tie, or a weak margin
   returns { lang: null, confidence: 0 } instead of guessing, so a
   low-confidence result never blocks or mislabels an article. */
const LANG_STOPWORDS = {
  en: ["the", "be", "to", "of", "and", "a", "in", "that", "it", "was", "for", "on", "are", "as", "with", "his", "they", "at", "this", "have", "from", "or", "one", "had", "by", "but", "not", "what", "all", "were", "we", "when", "your", "can", "said", "there", "use", "an", "each", "which", "she", "do", "how", "their", "if", "will"],
  es: ["el", "la", "de", "que", "y", "en", "un", "ser", "se", "no", "por", "con", "su", "para", "como", "estar", "tener", "le", "lo", "todo", "pero", "más", "hacer", "o", "poder", "decir", "este", "ir", "otro", "ese", "si", "me", "ya", "ver", "porque", "dar", "cuando", "él", "muy", "sin", "vez", "mucho", "saber", "qué", "sobre", "mi", "alguno", "mismo", "yo", "también", "hasta", "año", "dos", "querer", "entre", "así", "primero", "desde", "grande", "eso", "ni", "nos", "llegar", "pasar", "tiempo", "ella", "sí", "día", "uno", "bien", "poco", "deber", "entonces", "poner", "cosa", "tanto", "hombre", "parecer", "nuestro", "tan", "donde", "ahora", "parte", "después", "vida", "quedar", "siempre", "creer", "hablar", "llevar", "dejar", "nada", "cada", "seguir", "menos", "nuevo", "encontrar"],
  fr: ["le", "la", "de", "des", "du", "un", "une", "et", "à", "il", "être", "en", "avoir", "que", "pour", "dans", "ce", "qui", "ne", "sur", "se", "pas", "plus", "pouvoir", "par", "je", "avec", "tout", "faire", "son", "mettre", "autre", "on", "mais", "nous", "comme", "ou", "si", "leur", "y", "dire", "elle", "devoir", "avant", "deux", "même", "prendre", "aussi", "celui", "donner", "bien", "où", "fois", "vous", "encore", "nouveau", "aller", "cela", "entre", "premier", "vouloir", "déjà", "grand", "mon", "me", "moins", "aucun", "lui", "temps", "très", "savoir", "falloir", "voir", "quelque", "sans", "raison", "notre", "dont", "non", "an", "monde", "jour", "monsieur", "demander", "tenir", "après", "venir", "penser", "passer", "laisser", "trouver"],
  de: ["der", "die", "und", "in", "den", "von", "zu", "das", "mit", "sich", "des", "auf", "für", "ist", "im", "dem", "nicht", "ein", "eine", "als", "auch", "es", "an", "werden", "aus", "er", "hat", "dass", "sie", "nach", "wird", "bei", "einer", "um", "am", "sind", "noch", "wie", "einem", "über", "einen", "so", "zum", "haben", "nur", "oder", "aber", "vor", "bis", "mehr", "durch", "man", "sein", "war", "ich", "du", "haben", "sind"],
  it: ["il", "lo", "la", "di", "che", "e", "a", "da", "in", "un", "una", "per", "con", "sono", "non", "le", "si", "dei", "delle", "degli", "come", "io", "suo", "lei", "gli", "ne", "più", "anche", "ma", "sua", "o", "noi", "loro", "è", "questo", "qui", "mio", "tu", "voi", "ci", "era", "se", "cosa", "fare", "stato", "bene", "tutto", "ancora", "altro", "dopo", "prima", "lui", "quando", "molto", "senza", "perché", "sempre", "poi", "avere", "essere"],
  pt: ["o", "a", "de", "que", "e", "em", "um", "uma", "para", "com", "não", "os", "no", "se", "na", "por", "mais", "as", "dos", "como", "mas", "ao", "ele", "das", "tem", "à", "seu", "sua", "ou", "ser", "quando", "muito", "nos", "já", "eu", "também", "só", "pelo", "pela", "até", "isso", "ela", "entre", "depois", "sem", "mesmo", "aos", "quem", "nós", "ano", "você", "bem", "dois"],
  nl: ["de", "het", "een", "van", "ik", "te", "dat", "die", "in", "hij", "niet", "is", "zijn", "met", "als", "voor", "op", "aan", "bij", "was", "ook", "er", "maar", "om", "hem", "dan", "zou", "of", "wat", "mijn", "men", "dit", "zo", "door", "over", "ze", "zich", "tot", "je", "mij", "uit", "der", "daar", "haar", "naar", "heb", "hoe", "heeft", "kunnen", "deze", "u", "veel", "en"]
};
const LANG_NAMES = { en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese", nl: "Dutch", ru: "Russian", el: "Greek", ar: "Arabic", he: "Hebrew", zh: "Chinese", ja: "Japanese", ko: "Korean", hi: "Hindi", th: "Thai" };
function detectLanguage(text) {
  if (!text) return { lang: null, confidence: 0 };
  const plain = String(text).replace(/<[^>]*>/g, " ");
  const letters = plain.replace(/[^\p{L}]/gu, "");
  if (letters.length < 10) return { lang: null, confidence: 0 };
  // Script detection: a dominant non-Latin script decides.
  const scriptOf = ch => {
    const c = ch.codePointAt(0);
    if (c >= 0x0400 && c <= 0x04FF) return "ru";
    if (c >= 0x0370 && c <= 0x03FF) return "el";
    if (c >= 0x0600 && c <= 0x06FF) return "ar";
    if (c >= 0x0590 && c <= 0x05FF) return "he";
    if (c >= 0xAC00 && c <= 0xD7AF) return "ko";
    if ((c >= 0x3040 && c <= 0x309F) || (c >= 0x30A0 && c <= 0x30FF)) return "ja";
    if (c >= 0x4E00 && c <= 0x9FFF) return "zh";
    if (c >= 0x0900 && c <= 0x097F) return "hi";
    if (c >= 0x0E00 && c <= 0x0E7F) return "th";
    return null;
  };
  const counts = {};
  for (const ch of letters) {
    const s = scriptOf(ch);
    if (s) counts[s] = (counts[s] || 0) + 1;
  }
  // Japanese always uses kana; Chinese never does. So any kana at all
  // means Japanese, while Han alone is Chinese.
  const nonLatin = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (nonLatin.length) {
    const [top, topN] = nonLatin[0];
    const lang = (counts.ja || 0) >= 3 ? "ja" : top;
    const langN = lang === "ja" ? (counts.ja || 0) + (counts.zh || 0) : topN;
    if (langN / letters.length >= 0.4) return { lang, confidence: 0.9 };
  }
  // Stopword scoring for Latin-script languages.
  const words = plain.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  if (words.length < 8) return { lang: null, confidence: 0 };
  const wordSet = new Set(words);
  const scores = Object.entries(LANG_STOPWORDS).map(([lang, list]) => {
    let n = 0;
    for (const w of list) if (wordSet.has(w)) n++;
    return [lang, n];
  }).sort((a, b) => b[1] - a[1]);
  const [best, bestN] = scores[0];
  const secondN = scores[1][1];
  // Confident only with enough distinct stopwords and a clear margin.
  // A margin of 2 is not enough: mixed-language text can favor one
  // language by that much on shared short words alone.
  if (bestN >= 5 && bestN - secondN >= 3) {
    return { lang: best, confidence: Math.min(0.95, 0.5 + bestN / 20) };
  }
  if (bestN >= 10 && bestN - secondN >= 2) {
    return { lang: best, confidence: Math.min(0.9, 0.5 + bestN / 30) };
  }
  return { lang: null, confidence: 0 };
}
function languageName(code) { return LANG_NAMES[code] || code || ""; }

/* Reading goals (#269): progress for today, derived from read
   timestamps so it is consistent across sessions. An article counts
   once: its readAt is a single timestamp, and reopening it does not
   change readAt, so it cannot inflate the count. resetAtMs zeroes
   progress without touching read state (only articles read after the
   reset count). Minutes use the same estimate as the reader, about
   200 words per minute, at least 1 minute for articles of 40+ words.
   Returns { done, target, pct, met }. */
function goalProgress(items, type, target, resetAtMs, nowMs) {
  const now = nowMs || Date.now();
  if (!type || type === "off" || !target || target <= 0) return { done: 0, target: target || 0, pct: 0, met: false };
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const cutoff = Math.max(today.getTime(), resetAtMs || 0);
  const todayRead = (items || []).filter(x => x.read && x.readAt && x.readAt >= cutoff);
  let done = 0;
  if (type === "articles") {
    done = todayRead.length;
  } else if (type === "minutes") {
    for (const x of todayRead) {
      const text = String(x.fullContent || x.content || x.summary || "").replace(/<[^>]*>/g, " ");
      const words = text.split(/\s+/).filter(Boolean).length;
      if (words >= 40) done += Math.max(1, Math.round(words / 200));
    }
  }
  return { done, target, pct: Math.min(100, Math.round((done / target) * 100)), met: done >= target };
}

const VIA_LABELS = { feed: "Direct", wp: "WordPress API", proxy: "rss2json", allorigins: "AllOrigins" };
function viaLabel(via) { return VIA_LABELS[via] || String(via || ""); }
function formatAttempted(attempted) {
  if (!Array.isArray(attempted) || !attempted.length) return "";
  return attempted.map(viaLabel).join(" \u2192 ");
}
function initialsFor(title) {
  const words = String(title || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/* Failure classification (#250): turn a fetch/parsing failure into
   a plain-language message that names the category when the browser
   can tell (timeout, CORS/network, HTTP status, no feed link,
   unsupported format) and does not claim certainty when it cannot.
   `timeoutSeconds` is the fetch timeout, for the timeout message. */
function classifyError(e, wasHttp, timeoutSeconds = 30) {
  if (e && e.name === "AbortError") return "Timed out after " + timeoutSeconds + "s. The publisher did not respond in time.";
  const msg = String((e && e.message) || e || "");
  if (/Failed to fetch|NetworkError|Load failed|Network request failed/i.test(msg)) {
    // The address was http: and was rewritten to https: for the fetch, so
    // name the original scheme instead of blaming the rewritten one.
    if (wasHttp) return "Could not be reached from this browser. This feed only serves http:, which a secure page cannot load. Try the site's https address, if it has one.";
    return "Could not be reached from this browser. This usually means the publisher does not allow cross-origin requests (CORS), or the address uses http: on a secure page.";
  }
  if (/^HTTP \d+/.test(msg)) return "The publisher answered with " + msg + ".";
  if (/No feed link found/i.test(msg)) return msg;
  if (/not a supported/i.test(msg)) return msg;
  return msg || "Could not load this feed.";
}

/* Publication-date inactivity (#251): a feed is inactive when
   fetches still succeed (no error, has a last success) but its newest
   article is older than `days`. Distinct from a retrieval failure
   (error) and from a stale fetch (lastSuccess too old). */
function isInactiveFeed(feed, now = Date.now(), days = 90) {
  if (!feed || feed.error || !feed.lastSuccess || !feed.lastPublished) return false;
  return now - Number(feed.lastPublished) > days * 86400000;
}

/* Theme sets: one set covers both modes, so the light and dark variants
   of a family stay together. The mode (light/dark/system) picks which
   variant of the chosen set applies; "system" follows the device. */
const THEME_SETS = {
  default: { name: "Default", light: "light", dark: "dark" },
  dracula: { name: "Dracula", light: "alucard", dark: "dracula" },
  oled: { name: "OLED", light: "white", dark: "oled" },
};
function themeSetFor(theme) {
  if (theme === "dracula" || theme === "alucard") return "dracula";
  if (theme === "oled" || theme === "white") return "oled";
  return "default";
}
function themeModeFor(theme) {
  if (theme === "light" || theme === "alucard" || theme === "white") return "light";
  if (theme === "system") return "system";
  return "dark";
}
function resolveThemeName(themeSet, isDark) {
  const set = THEME_SETS[themeSet] || THEME_SETS.default;
  return isDark ? set.dark : set.light;
}
function migrateTheme(theme) {
  return { themeMode: themeModeFor(theme), themeSet: themeSetFor(theme) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { normalizeFeedUrl, isLoadableFeedUrl, sameFeedUrl, canonicalUrl, dedupeItems, snippet, ruleMatches, cleanSummary, moveFeedInList, namedFolderNames, allFoldersCollapsed, authorIsFeedTitle, normalizeToolbarOrder, nextFeedSort, keyDesc, PRESETS, ACTION_LABELS, findShortcutForAction, isShortcutCoachPointerEvent, isInactiveFeed, classifyError, contentHash, resolveReadingPosition, emptyStateFor, initialsFor, VIA_LABELS, viaLabel, formatAttempted, backupReminderDue, detectLanguage, languageName, LANG_NAMES, goalProgress, articleSyncKey, THEME_SETS, themeSetFor, themeModeFor, resolveThemeName, migrateTheme };
}
