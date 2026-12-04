import { test, expect } from "@playwright/test";

test("reader loads, changes appearance, and collapses its sidebar", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#heading")).toHaveText("All articles");
  await page.locator("#settings").click();
  await expect(page.locator("#settingsDialog")).toBeVisible();
  await expect(page.locator("#settingsDialog")).toBeFocused();
  // The mode is Dark by default; the OLED set card picks its dark variant.
  await page.locator('#themePreviews .theme-preview[data-theme-set="oled"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "oled");
  await page.locator("#saveSettings").click();
  await expect(page.locator("#settingsDialog")).not.toBeVisible();
  await page.locator("#sideToggle").click();
  await expect(page.locator("body")).toHaveClass(/sidebar-collapsed/);
  // Collapsed, only the rail shows: its search button is still visible.
  await expect(page.locator("#appSearch")).toBeVisible();
  await expect(page.locator(".side-panel")).toBeHidden();
});

test("Dracula theme applies the spec background and accent", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "dracula-article", feedId: "dracula-feed", feedTitle: "Dracula Feed",
        title: "Dracula article", url: "https://example.test/dracula-article",
        guid: "dracula-article", canonical: "https://example.test/dracula-article",
        summary: "An article with a link.", content: '<p>An article with a <a href="https://example.test/link">link</a>.</p>', author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "dracula-feed", url: "https://example.test/feed.xml", title: "Dracula Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#themeSelect").selectOption("dark");
  await page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
  // Mockup mapping: Background #282A36, primary accent Pink #FF79C6,
  // structural borders Selection #44475A, links Cyan #8BE9FD.
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(40, 42, 54)");
  await expect(page.locator(".rail-btn.active")).toHaveCSS("color", "rgb(255, 121, 198)");
  await expect(page.locator(".sidebar")).toHaveCSS("border-right-color", "rgb(68, 71, 90)");
  await page.locator("#saveSettings").click();
  await expect(page.locator("#settingsDialog")).not.toBeVisible();
  await page.locator('[data-item="dracula-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Dracula article");
  await expect(page.locator(".reader-body a")).toHaveCSS("color", "rgb(139, 233, 253)");
  // The choice persists across a reload.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(40, 42, 54)");
});

test("Selected article has a full accent outline around the row", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "outline-article", feedId: "outline-feed", feedTitle: "Outline Feed",
        title: "Outline article", url: "https://example.test/outline-article",
        guid: "outline-article", canonical: "https://example.test/outline-article",
        summary: "Summary.", content: "<p>Summary.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "outline-feed", url: "https://example.test/feed.xml", title: "Outline Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="outline-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Outline article");
  const row = page.locator('[data-item="outline-article"]');
  await expect(row).toHaveCSS("outline-width", "2px");
  await expect(row).toHaveCSS("outline-style", "solid");
  // The outline is the accent color, whatever the active theme is.
  // Compare in computed rgb form: the --accent token is hex, the
  // computed outline color is rgb.
  const accentRgb = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.color = "var(--accent)";
    document.body.appendChild(probe);
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    return rgb;
  });
  expect(accentRgb).not.toBe("");
  const outlineColor = await row.evaluate(el => getComputedStyle(el).outlineColor);
  expect(outlineColor).toBe(accentRgb);
});

test("Thumbnails never collapse: a missing or broken image keeps a placeholder", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    const put = (id, image) => new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id, feedId: "thumb-feed", feedTitle: "Thumb Feed",
        title: id, url: "https://example.test/" + id,
        guid: id, canonical: "https://example.test/" + id,
        summary: "Summary.", content: "<p>Summary.</p>", author: "",
        published: now, image, enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    await put("thumb-with-image", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
    await put("thumb-no-image", "");
    await put("thumb-broken-image", "https://example.test/broken.jpg");
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "thumb-feed", url: "https://example.test/feed.xml", title: "Thumb Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    // Thumbnails on for this profile.
    const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
    settings.cardImage = true;
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
    db.close();
  });
  await page.reload();
  await expect(page.locator('[data-item="thumb-with-image"] img.article-thumb')).toBeVisible();
  const noImage = page.locator('[data-item="thumb-no-image"] .article-thumb-placeholder');
  await expect(noImage).toBeVisible();
  await expect(noImage).toHaveCSS("width", "64px");
  await expect(noImage).toHaveCSS("height", "64px");
  // A broken image is replaced by the same placeholder, not removed.
  await expect.poll(async () => page.locator('[data-item="thumb-broken-image"] .article-thumb-placeholder').count()).toBe(1);
  await expect(page.locator('[data-item="thumb-broken-image"] img.article-thumb')).toHaveCount(0);
  // The grid stays aligned: the title of the no-image card starts at the
  // same x as the title of the card with an image.
  const withX = await page.locator('[data-item="thumb-with-image"] h2').evaluate(el => el.getBoundingClientRect().x);
  const noX = await page.locator('[data-item="thumb-no-image"] h2').evaluate(el => el.getBoundingClientRect().x);
  expect(noX).toBe(withX);
});

test("Reader typography: comfortable measure (Inoreader-inspired)", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "typo-article", feedId: "typo-feed", feedTitle: "Typo Feed",
        title: "Typography article", url: "https://example.test/typo-article",
        guid: "typo-article", canonical: "https://example.test/typo-article",
        summary: "First paragraph.", content: "<p>First paragraph.</p><p>Second paragraph.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "typo-feed", url: "https://example.test/feed.xml", title: "Typo Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="typo-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Typography article");
  // 1.6em at the 18px reading size is about 29px between paragraphs.
  await expect(page.locator(".reader-body p").first()).toHaveCSS("margin-bottom", "28.8px");
  await expect(page.locator("#reader h1")).toHaveCSS("font-size", "30px");
  // The column stays at the 680px comfortable measure.
  await expect(page.locator(".reader-content")).toHaveCSS("max-width", "680px");
});

test("Alucard theme applies the spec background and accent", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "alucard-article", feedId: "alucard-feed", feedTitle: "Alucard Feed",
        title: "Alucard article", url: "https://example.test/alucard-article",
        guid: "alucard-article", canonical: "https://example.test/alucard-article",
        summary: "An article with a link.", content: '<p>An article with a <a href="https://example.test/link">link</a>.</p>', author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "alucard-feed", url: "https://example.test/feed.xml", title: "Alucard Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#themeSelect").selectOption("light");
  await page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "alucard");
  // Alucard Classic tokens from the spec, same mapping as the Dracula
  // mockup: Background #FFFBEB, primary accent Pink #A3144D, structural
  // borders Selection #CFCFDE, links Cyan #036A96.
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 251, 235)");
  // The sidebar is a soft warm tint (Background Lighter), not the flat grey
  // Background Dark — that read as a dull grey block.
  await expect(page.locator(".sidebar")).toHaveCSS("background-color", "rgb(236, 233, 223)");
  await expect(page.locator(".rail-btn.active")).toHaveCSS("color", "rgb(163, 20, 77)");
  await expect(page.locator(".sidebar")).toHaveCSS("border-right-color", "rgb(207, 207, 222)");
  await page.locator("#saveSettings").click();
  await expect(page.locator("#settingsDialog")).not.toBeVisible();
  await page.locator('[data-item="alucard-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Alucard article");
  await expect(page.locator(".reader-body a")).toHaveCSS("color", "rgb(3, 106, 150)");
  // The choice persists across a reload.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "alucard");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 251, 235)");
});

test("cards default to no preview text and no thumbnails", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "default-card-article", feedId: "default-card-feed", feedTitle: "Default Card Feed",
        title: "Default card article", url: "https://example.test/default-card-article",
        guid: "default-card-article", canonical: "https://example.test/default-card-article",
        summary: "A summary that should not show as a preview.", content: "<p>A summary that should not show as a preview.</p>", author: "",
        published: now, image: "https://example.test/thumb.jpg", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "default-card-feed", url: "https://example.test/feed.xml", title: "Default Card Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    // Fresh profile: no saved settings, so the new defaults apply.
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Default card article");
  // Minimal card: no excerpt paragraph and no thumbnail.
  await expect(page.locator('[data-item="default-card-article"] p')).toHaveCount(0);
  await expect(page.locator('[data-item="default-card-article"] .article-thumb')).toHaveCount(0);
  // Settings shows the new defaults, and the options are still there.
  await page.locator("#settings").click();
  await expect(page.locator("#cardExcerptSelect")).toHaveValue("none");
  await expect(page.locator("#cardImageToggle")).not.toBeChecked();
  await expect(page.locator("#cardExcerptSelect option")).toHaveCount(3);
});

test("collapsing the sidebar shifts the article list and reader left without widening the list", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify({ sidebarWidth: 250, listWidth: 400 }));
  });
  await page.goto("/");
  const list = page.locator(".list-pane");
  const reader = page.locator("#reader");
  const beforeList = await list.boundingBox();
  const beforeReader = await reader.boundingBox();
  await page.locator("#sideToggle").click();
  await expect(page.locator("body")).toHaveClass(/sidebar-collapsed/);
  const afterList = await list.boundingBox();
  const afterReader = await reader.boundingBox();
  expect(afterList.x).toBeLessThan(beforeList.x - 150);
  expect(afterList.width).toBeCloseTo(beforeList.width, 0);
  expect(afterReader.x).toBeLessThan(beforeReader.x - 150);
  expect(afterReader.width).toBeGreaterThan(beforeReader.width + 100);
  expect(await page.locator(".layout").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await page.locator(".layout").evaluate(el => el.clientWidth));
});

test("the article list can be resized narrower after the sidebar collapses", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify({
      sidebarWidth: 250,
      listWidth: 400
    }));
  });
  await page.goto("/");
  await page.locator("#sideToggle").click();
  await expect(page.locator("body")).toHaveClass(/sidebar-collapsed/);

  const list = page.locator(".list-pane");
  const splitter = page.locator("#splitList");
  const before = await list.evaluate(el => el.getBoundingClientRect().width);
  const handle = await splitter.boundingBox();
  expect(handle).not.toBeNull();

  await page.mouse.move(handle.x + handle.width / 2, handle.y + 300);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 250, handle.y + 300, { steps: 10 });
  await page.mouse.up();

  const after = await list.evaluate(el => el.getBoundingClientRect().width);
  const reader = await page.locator("#reader").evaluate(el => el.getBoundingClientRect());
  expect(after).toBeLessThan(before - 100);
  expect(after).toBeGreaterThanOrEqual(280);
  expect(reader.width).toBeGreaterThan(320);
  expect(await list.evaluate(el => getComputedStyle(el.parentElement).gridTemplateColumns))
    .not.toContain("478px");
});

test("shortcut coaching stays disabled on mobile while remaining enabled on desktop", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify({
      shortcutCoaching: true
    }));
  });
  await page.goto("http://127.0.0.1:4173/");
  await page.locator("#mobileAdd").click();
  await expect(page.locator("#feedDialog")).toBeVisible();
  await expect(page.locator("#shortcutCoach")).not.toBeVisible();
  await page.locator("#feedDialog .x").click();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#add").click();
  await expect(page.locator("#shortcutCoach")).toContainText("Add feed");
  await expect(page.locator("#shortcutCoach")).toContainText("Shortcut: a");
  await context.close();
});

test("rail navigation reaches every view and the rail actions are direct", async ({ page }) => {
  await page.goto("/");
  // Every library view is a rail icon now (no "More library" disclosure).
  await page.locator('.side-rail [data-view="queue"]').click();
  await expect(page.locator("#heading")).toHaveText("Reading queue");
  await page.locator('.side-rail [data-view="saved"]').click();
  await expect(page.locator("#heading")).toHaveText("Saved");
  // The rail actions are direct buttons now (no More menu).
  await expect(page.locator("#railCommands")).toBeVisible();
  await expect(page.locator("#railActivity")).toBeVisible();
  await page.locator("#railCommands").click();
  await expect(page.locator("#commandDialog")).toBeVisible();
  await page.keyboard.press("Escape");
  // The rail Sign in button opens the auth dialog.
  await page.locator("#railSignIn").click();
  await expect(page.locator("#authDialog")).toBeVisible();
  await page.locator("#authCancel").click();
});

test("reading queue persists article ordering in the local library", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "fixture-article",
        feedId: "fixture-feed",
        title: "Fixture Article",
        url: "https://example.test/article",
        published: new Date().toISOString(),
        content: "A deterministic article for browser testing.",
        summary: "A deterministic article for browser testing.",
        read: false,
        saved: false,
        queued: false,
        queueOrder: 0,
        tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "fixture-feed",
      url: "https://example.test/feed.xml",
      title: "Fixture Feed",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now(),
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Fixture Article");
  await page.locator('[data-action="queue"]').click();
  await expect(page.locator("#queueCount")).toHaveText("1");
  await page.locator('[data-item="fixture-article"]').click();
  await page.locator('#reader [data-reader="queue"]').click();
  await expect(page.locator("#queueCount")).toHaveText("0");
  await page.locator('#reader [data-reader="queue"]').click();
  await expect(page.locator("#queueCount")).toHaveText("1");
  await page.locator('.side-rail [data-view="queue"]').click();
  await expect(page.locator("#articleList")).toContainText("Fixture Article");
  await page.locator("#removeQueue").click();
  await expect(page.locator("#queueCount")).toHaveText("0");
});

test("OPML preview selects every new feed by default and supports individual selection", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#opmlFile").setInputFiles({
    name: "selection.opml",
    mimeType: "text/xml",
    buffer: Buffer.from('<?xml version="1.0"?><opml version="2.0"><body><outline text="Tech"><outline text="One" type="rss" xmlUrl="https://one.example/feed.xml"/><outline text="Two" type="rss" xmlUrl="https://two.example/feed.xml"/></outline></body></opml>')
  });
  await expect(page.locator("#opmlPreviewDialog")).toBeVisible();
  const feeds = page.locator("#opmlFeedSelection input[data-opml-feed]");
  await expect(feeds).toHaveCount(2);
  await expect(feeds.nth(0)).toBeChecked();
  await expect(feeds.nth(1)).toBeChecked();
  await page.locator("#opmlSelectNone").click();
  await expect(page.locator("#opmlPreviewConfirm")).toBeDisabled();
  await feeds.nth(1).check();
  await expect(page.locator("#opmlPreviewConfirm")).toBeEnabled();
  await expect(page.locator("#opmlPreviewConfirm")).toHaveText("Import 1 feed");
  await page.locator("#opmlPreviewCancel").click();
});

test("OPML import displays a preview before changing subscriptions", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#opmlFile").setInputFiles({
    name: "fixture.opml",
    mimeType: "text/xml",
    buffer: Buffer.from('<?xml version="1.0"?><opml version="2.0"><body><outline text="Example" title="Example"><outline text="Fixture" title="Fixture" type="rss" xmlUrl="https://example.test/feed.xml"/></outline></body></opml>')
  });
  await expect(page.locator("#opmlPreviewDialog")).toBeVisible();
  await expect(page.locator("#opmlPreviewSummary")).toContainText("1 available feed");
  await page.locator("#opmlPreviewCancel").click();
  await expect(page.locator("#opmlPreviewDialog")).not.toBeVisible();
});

test("OPML import shows persistent progress and populates the feed list as it goes", async ({ page }) => {
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    const m = url.hostname === "example.test" && /^\/feed(\d+)\.xml$/.exec(url.pathname);
    if (m) {
      await new Promise(r => setTimeout(r, 600));
      const n = m[1];
      await route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/rss+xml",
        body: `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed ${n}</title><link>https://example.test/</link><description>Fixture feed ${n}</description><item><title>Item ${n}</title><link>https://example.test/${n}</link><guid>${n}</guid><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate><description>Item ${n}.</description></item></channel></rss>`
      });
      return;
    }
    await route.continue();
  });
  const outlines = Array.from({ length: 10 }, (_, i) => `<outline text="Feed ${i + 1}" type="rss" xmlUrl="https://example.test/feed${i + 1}.xml"/>`).join("");
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#opmlFile").setInputFiles({
    name: "progress.opml",
    mimeType: "text/xml",
    buffer: Buffer.from(`<?xml version="1.0"?><opml version="2.0"><body><outline text="Test">${outlines}</outline></body></opml>`)
  });
  await expect(page.locator("#opmlPreviewDialog")).toBeVisible();
  await page.locator("#opmlPreviewConfirm").click();
  // The app closes Settings when it opens the preview, so the sidebar
  // and the progress indicator are already visible.
  // The progress indicator stays visible for the whole import.
  await expect(page.locator("#importProgress")).toBeVisible();
  await expect(page.locator("#importProgressLabel")).toContainText("Importing feeds…");
  await expect(page.locator("#importProgressLabel")).toContainText("of 10");
  // The feed list populates while the import is still running, not only
  // at the end: the first feeds appear while the progress is still up.
  // Both conditions are polled together, so a slow machine cannot slip
  // the import's finish between the two checks.
  await expect.poll(async () => {
    const feedsText = await page.locator("#feeds").textContent();
    const progressVisible = await page.locator("#importProgress").isVisible();
    return (feedsText || "").includes("Feed 1") && progressVisible;
  }, { timeout: 15000 }).toBe(true);
  await expect(page.locator("#toast")).toContainText("Imported 10 feeds", { timeout: 30000 });
  await expect(page.locator("#importProgress")).toBeHidden();
  await expect(page.locator("#feeds")).toContainText("Feed 10");
});

test("Remove all feeds purges the profile after two confirmations", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "purge-feed-1", url: "https://example.test/feed1.xml", title: "Purge Feed One", site: "https://example.test/", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
      { id: "purge-feed-2", url: "https://example.test/feed2.xml", title: "Purge Feed Two", site: "https://example.test/", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ]));
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      for (const n of [1, 2]) {
        store.put({
          id: `purge-feed-${n}|a${n}`, feedId: `purge-feed-${n}`, feedTitle: `Purge Feed ${n === 1 ? "One" : "Two"}`,
          title: `Purge article ${n}`, url: `https://example.test/a${n}`, guid: `a${n}`,
          canonical: `https://example.test/a${n}`, summary: "S.", content: "<p>Seed.</p>",
          author: "", published: new Date().toISOString(), image: "", enclosure: "",
          read: false, readAt: null, saved: false, queued: false, queueOrder: 0,
          snoozedUntil: null, tags: [],
        });
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#feeds")).toContainText("Purge Feed One");
  await expect(page.locator("#feeds")).toContainText("Purge Feed Two");
  // The purge lives in Settings > Data, next to the OPML tools.
  await page.locator("#settings").click();
  await page.locator("#purgeAllFeeds").click();
  await expect(page.locator("#purgeDialog")).toBeVisible();
  await expect(page.locator("#purgeText")).toContainText("2 feeds");
  // Cancelling leaves everything in place.
  await page.locator("#purgeCancel").click();
  await expect(page.locator("#purgeDialog")).toBeHidden();
  await expect(page.locator("#feeds")).toContainText("Purge Feed One");
  // The second confirmation requires typing REMOVE; anything else
  // keeps the final button disabled.
  await page.locator("#purgeAllFeeds").click();
  await page.locator("#purgeContinue").click();
  await expect(page.locator("#purgeStage2")).toBeVisible();
  await expect(page.locator("#purgeConfirm")).toBeDisabled();
  await page.locator("#purgeConfirmInput").fill("nope");
  await expect(page.locator("#purgeConfirm")).toBeDisabled();
  await page.locator("#purgeConfirmInput").fill("REMOVE");
  await expect(page.locator("#purgeConfirm")).toBeEnabled();
  await page.locator("#purgeConfirm").click();
  await expect(page.locator("#toast")).toContainText("All feeds removed");
  await expect(page.locator("#feeds")).not.toContainText("Purge Feed One");
  await expect(page.locator("#feeds")).not.toContainText("Purge Feed Two");
  const feeds = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "null"));
  expect(feeds).toEqual([]);
  const itemCount = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const count = await new Promise((resolve, reject) => {
      const req = db.transaction("items", "readonly").objectStore("items").count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return count;
  });
  expect(itemCount).toBe(0);
});

// A short silent WAV, generated in the test, so the audio element has
// real metadata (a duration) without a network fetch. 8000 Hz, 8-bit,
// mono: 60 seconds is 480044 bytes, small enough to build per test.
function makeWav(seconds) {
  const rate = 8000, samples = rate * seconds;
  const buf = Buffer.alloc(44 + samples);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + samples, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate, 28);
  buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34);
  buf.write("data", 36); buf.writeUInt32LE(samples, 40);
  buf.fill(128, 44);
  return buf;
}
const PODCAST_FEEDS = [
  { id: "pod-feed-1", url: "https://example.test/podcast.xml", title: "Test Podcast", site: "https://example.test/", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
  { id: "text-feed-1", url: "https://example.test/blog.xml", title: "Test Blog", site: "https://example.test/", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
];
async function seedPodcastProfile(page) {
  await page.addInitScript((feeds) => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
  }, PODCAST_FEEDS);
  // Serve the episode with HTTP Range support, the way a real podcast
  // host does: without it the browser cannot seek, and setting
  // currentTime resets playback to the start instead of skipping.
  await page.route("https://example.test/ep1.mp3", (route) => {
    const buf = makeWav(60);
    const range = route.request().headers()["range"];
    const m = range && /bytes=(\d+)-(\d*)/.exec(range);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : buf.length - 1;
      return route.fulfill({
        status: 206,
        headers: { "Content-Range": `bytes ${start}-${end}/${buf.length}`, "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1) },
        contentType: "audio/wav",
        body: buf.subarray(start, end + 1),
      });
    }
    return route.fulfill({ status: 200, headers: { "Accept-Ranges": "bytes", "Content-Length": String(buf.length) }, contentType: "audio/wav", body: buf });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      store.put({
        id: "pod-feed-1|ep1", feedId: "pod-feed-1", feedTitle: "Test Podcast",
        title: "Episode One", url: "https://example.test/ep1", guid: "ep1",
        canonical: "https://example.test/ep1", summary: "First episode.", content: "<p>Show notes.</p>",
        author: "", published: new Date().toISOString(), image: "",
        enclosure: { url: "https://example.test/ep1.mp3", type: "audio/mpeg" },
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0,
        snoozedUntil: null, tags: [],
      });
      store.put({
        id: "text-feed-1|post1", feedId: "text-feed-1", feedTitle: "Test Blog",
        title: "A written post", url: "https://example.test/post1", guid: "post1",
        canonical: "https://example.test/post1", summary: "Just text.", content: "<p>Words.</p>",
        author: "", published: new Date().toISOString(), image: "", enclosure: null,
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0,
        snoozedUntil: null, tags: [],
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Episode One");
  await expect(page.locator("#articleList")).toContainText("A written post");
}

test("Podcasts view shows only podcast feeds and episodes", async ({ page }) => {
  await seedPodcastProfile(page);
  await page.locator(".side-rail [data-view=\"podcasts\"]").click();
  await expect(page.locator("#heading")).toContainText("Podcasts");
  await expect(page.locator("#articleList")).toContainText("Episode One");
  await expect(page.locator("#articleList")).not.toContainText("A written post");
  await expect(page.locator("#feeds")).toContainText("Test Podcast");
  await expect(page.locator("#feeds")).not.toContainText("Test Blog");
  // Back to All restores the full list and the full sidebar.
  await page.locator(".side-rail [data-view=\"all\"]").click();
  await expect(page.locator("#articleList")).toContainText("A written post");
  await expect(page.locator("#feeds")).toContainText("Test Blog");
});

test("Persistent podcast player keeps playing across articles and views", async ({ page }) => {
  await seedPodcastProfile(page);
  // Open the episode and start it from the reader card.
  await page.locator("#articleList").getByText("Episode One").click();
  await expect(page.locator("#podcastCardPlay")).toBeVisible();
  await page.locator("#podcastCardPlay").click();
  await expect(page.locator("#podcastBar")).toBeVisible();
  await expect(page.locator("#podcastBarTitle")).toContainText("Episode One");
  await expect(page.locator("#podcastBarShow")).toContainText("Test Podcast");
  await expect.poll(async () => page.evaluate(() => {
    const a = document.querySelector("#podcastAudio");
    return a ? !a.paused : false;
  })).toBe(true);
  // Leaving the article does not stop playback: the bar stays, and the
  // audio keeps playing while the user reads another article.
  await page.locator(".side-rail [data-view=\"all\"]").click();
  await expect(page.locator("#podcastBar")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const a = document.querySelector("#podcastAudio");
    return a ? !a.paused : false;
  })).toBe(true);
  // Play/pause, skip, and speed from the mini bar.
  await page.locator("#podcastBarPlay").click();
  await expect.poll(async () => page.evaluate(() => document.querySelector("#podcastAudio")?.paused)).toBe(true);
  await page.locator("#podcastBarPlay").click();
  await expect.poll(async () => page.evaluate(() => document.querySelector("#podcastAudio")?.paused)).toBe(false);
  const before = await page.evaluate(() => document.querySelector("#podcastAudio").currentTime);
  await page.locator("#podcastBarFwd").click();
  await expect.poll(async () => page.evaluate(() => document.querySelector("#podcastAudio").currentTime)).toBeGreaterThan(before + 20);
  await page.locator("#podcastBarSpeed").click();
  await expect(page.locator("#podcastBarSpeed")).toContainText("1.25");
  // The full player opens from the bar and closes again.
  await page.locator("#podcastBarExpand").click();
  await expect(page.locator("#podcastFull")).toBeVisible();
  await expect(page.locator("#podcastFullTitle")).toContainText("Episode One");
  await page.locator("#podcastFullClose").click();
  await expect(page.locator("#podcastFull")).toBeHidden();
  // Closing the player stops it and hides the bar.
  await page.locator("#podcastBarClose").click();
  await expect(page.locator("#podcastBar")).toBeHidden();
  await expect.poll(async () => page.evaluate(() => document.querySelector("#podcastAudio")?.paused)).toBe(true);
});

test("complete backup export produces a versioned JSON download", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#exportBackup").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("rss-reader-backup.json");
});

test("shortcut coaching and statistics are available from settings", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#shortcutCoachingToggle").check();
  await page.locator("#saveSettings").click();
  await page.locator("#add").click();
  await expect(page.locator("#shortcutCoach")).toContainText("Add feed");
  await expect(page.locator("#shortcutCoach")).toContainText("Shortcut: a");
  await page.locator("#feedDialog .x").click();

  await page.locator("#settings").click();
  // Clear the previous valid suggestion, then verify an action without a
  // shortcut leaves the coach empty.
  await page.locator("#shortcutCoach").evaluate(el => {
    el.textContent = "";
    el.classList.remove("show");
  });
  await page.locator("#openStats").click();
  await expect(page.locator("#statsDialog")).toBeVisible();
  await expect(page.locator("#shortcutCoach")).toBeEmpty();
  await page.locator("#statsRange").selectOption("7");
  await expect(page.locator("#statsBody")).toContainText("the last 7 days");
});

test("keyboard shortcuts coach like clicks do", async ({ page }) => {
  await page.goto("/");
  // A shortcut that cannot run (no article selected) coaches nothing.
  await page.keyboard.press("m");
  await expect(page.locator("#shortcutCoach")).not.toBeVisible();
  // Pressing a shortcut shows the same tutor toast as clicking its button.
  await page.keyboard.press("d");
  await expect(page.locator("#shortcutCoach")).toContainText("Toggle sidebar");
  await expect(page.locator("#shortcutCoach")).toContainText("Shortcut: d");
  // A two-key sequence coaches with both keys.
  await page.keyboard.press("g");
  await page.keyboard.press("u");
  await expect(page.locator("#shortcutCoach")).toContainText("Go to Unread");
  await expect(page.locator("#shortcutCoach")).toContainText("Shortcut: g then u");
});

test("keyboard shortcuts do not coach when coaching is off", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#shortcutCoachingToggle").uncheck();
  await page.locator("#saveSettings").click();
  await page.keyboard.press("d");
  await expect(page.locator("#shortcutCoach")).not.toBeVisible();
});

test("adding a feed through the address form creates a subscription", async ({ page }) => {
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "example.test" && url.pathname === "/feed.xml") {
      await route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/rss+xml",
        body: "<?xml version=\"1.0\"?><rss version=\"2.0\"><channel><title>Address Fixture</title><link>https://example.test/</link><description>Fixture feed</description></channel></rss>"
      });
      return;
    }
    await route.continue();
  });

  await page.goto("/");
  await page.locator("#add").click();
  await page.locator("#feedSearchInput").fill("https://example.test/feed.xml");
  await page.locator("#saveFeed").click();
  await expect(page.locator("#feeds")).toContainText("Address Fixture", { timeout: 15000 });
  await expect(page.locator("#feedDialog")).not.toBeVisible();
});

test("feed health report identifies stale subscriptions", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "stale-feed",
      url: "https://example.test/stale.xml",
      title: "Stale Fixture",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now() - 3 * 60 * 60 * 1000,
      refreshMinutes: 15,
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#openFeedHealth").click();
  await expect(page.locator("#feedHealthDialog")).toContainText("Stale Fixture");
  await expect(page.locator("#feedHealthDialog")).toContainText("Stale");
  await page.locator("#feedHealthDone").click();
});

test("retrying one failed feed does not refresh the others", async ({ page }) => {
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "example.test" && url.pathname === "/failing.xml") {
      await route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/rss+xml",
        body: "<?xml version=\"1.0\"?><rss version=\"2.0\"><channel><title>Recovered Fixture</title><link>https://example.test/</link><description>Fixture feed</description><item><title>Fresh item</title><link>https://example.test/1</link><guid>1</guid><pubDate>Mon, 24 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>"
      });
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  const before = await page.evaluate(() => {
    const healthyAt = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      {
        id: "failing-feed", url: "https://example.test/failing.xml", title: "Failing Fixture",
        site: "https://example.test/", added: new Date().toISOString(),
        lastAttempt: Date.now() - 60000, lastSuccess: Date.now() - 3600000,
        error: "Could not be reached from this browser.", via: "direct", wpRoot: "", group: ""
      },
      {
        id: "healthy-feed", url: "https://example.test/healthy.xml", title: "Healthy Fixture",
        site: "https://example.test/", added: new Date().toISOString(),
        lastAttempt: healthyAt, lastSuccess: healthyAt,
        error: "", via: "direct", wpRoot: "", group: ""
      }
    ]));
    return healthyAt;
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#openFeedHealth").click();
  await expect(page.locator("#feedHealthDialog")).toContainText("Failing Fixture");
  await page.locator("[data-health-retry=\"failing-feed\"]").click();
  // The failing feed recovers (its error clears and it gains a fresh
  // success), while the healthy feed was never retried: its last
  // attempt is unchanged.
  await page.waitForFunction(() => {
    const feeds = JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]");
    const failing = feeds.find(f => f.id === "failing-feed");
    return failing && !failing.error && failing.lastSuccess > Date.now() - 60000;
  });
  const after = await page.evaluate(() => {
    const feeds = JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]");
    return feeds.find(f => f.id === "healthy-feed").lastAttempt;
  });
  expect(after).toBe(before);
  await page.locator("#feedHealthDone").click();
});

test("unsubscribe states how many articles it removes and keeps saved ones", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      const base = {
        feedId: "doomed-feed", url: "https://example.test/article",
        published: "2026-11-20T00:00:00.000Z", content: "x", summary: "x",
        read: false, queued: false, saved: false, tags: []
      };
      store.put({ ...base, id: "doomed-1", title: "Doomed one" });
      store.put({ ...base, id: "doomed-2", title: "Doomed two" });
      store.put({ ...base, id: "doomed-saved", title: "Doomed saved", saved: true });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "doomed-feed", url: "https://example.test/doomed.xml", title: "Doomed Fixture",
      site: "https://example.test/", added: new Date().toISOString(),
      lastAttempt: Date.now(), lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#organize").click();
  await page.locator("[data-org-unsub=\"doomed-feed\"]").click();
  await expect(page.locator("#toast")).toContainText("removes 2 articles");
  await expect(page.locator("#toast")).toContainText("Export a backup first");
  // One click only arms it: canceling leaves the feed in place.
  await expect(page.locator("#organizeBody")).toContainText("Doomed Fixture");
  await page.locator("[data-org-unsub=\"doomed-feed\"]").click();
  await page.waitForFunction(() => {
    const feeds = JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]");
    return !feeds.some(f => f.id === "doomed-feed");
  });
  // The saved article survives in Saved.
  const saved = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readonly");
      const req = tx.objectStore("items").get("doomed-saved");
      req.onsuccess = () => resolve(!!req.result);
      req.onerror = () => reject(req.error);
    });
  });
  expect(saved).toBe(true);
  await page.locator("#organizeDone").click();
});

test("deleting a tag states how many articles carry it", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      const base = {
        feedId: "tag-feed", url: "https://example.test/article",
        published: "2026-11-20T00:00:00.000Z", content: "x", summary: "x",
        read: false, queued: false, saved: false, tags: ["doomed-tag"]
      };
      store.put({ ...base, id: "tagged-1", title: "Tagged one" });
      store.put({ ...base, id: "tagged-2", title: "Tagged two" });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.tags.v1", JSON.stringify(["doomed-tag"]));
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "tag-feed", url: "https://example.test/tag.xml", title: "Tag Fixture",
      site: "https://example.test/", added: new Date().toISOString(),
      lastAttempt: Date.now(), lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#organize").click();
  await page.locator("[data-org-delete-tag=\"doomed-tag\"]").click();
  await expect(page.locator("#toast")).toContainText("from 2 articles");
  await expect(page.locator("#organizeBody")).toContainText("doomed-tag");
  await page.locator("[data-org-delete-tag=\"doomed-tag\"]").click();
  await page.waitForFunction(() => {
    const tags = JSON.parse(localStorage.getItem("rss-reader.tags.v1") || "[]");
    return !tags.includes("doomed-tag");
  });
  await page.locator("#organizeDone").click();
});

test("feed health report identifies inactive subscriptions and dismisses them", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "inactive-feed",
      url: "https://example.test/inactive.xml",
      title: "Inactive Fixture",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now(),
      lastPublished: Date.now() - 100 * 86400000,
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#openFeedHealth").click();
  await expect(page.locator("#feedHealthDialog")).toContainText("Inactive Fixture");
  await expect(page.locator("#feedHealthDialog")).toContainText("Inactive");
  await expect(page.locator("#feedHealthDialog")).toContainText("Last article:");
  await expect(page.locator("#feedHealthDialog")).toContainText("has not posted in over 90 days");
  await page.locator("[data-health-dismiss=\"inactive-feed\"]").click();
  await expect(page.locator("#feedHealthDialog")).not.toContainText("Inactive Fixture");
  await page.locator("#feedHealthDone").click();
});

test("retention cleanup preserves saved and queued articles", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      const base = {
        feedId: "retention-feed",
        url: "https://example.test/article",
        published: "2020-01-01T00:00:00.000Z",
        content: "Old content",
        summary: "Old content",
        read: false,
        queued: false,
        saved: false,
        tags: []
      };
      store.put({ ...base, id: "old-ordinary", title: "Old ordinary article" });
      store.put({ ...base, id: "old-saved", title: "Old saved article", saved: true });
      store.put({ ...base, id: "old-queued", title: "Old queued article", queued: true, queueOrder: 1 });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "retention-feed",
      url: "https://example.test/feed.xml",
      title: "Retention Fixture",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now(),
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator("#settings").click();
  await expect(page.locator("#settingsDialog")).toBeVisible();
  await page.locator("#retentionDaysSelect").selectOption("30");
  page.once("dialog", dialog => dialog.accept());
  await page.locator("#previewCleanup").scrollIntoViewIfNeeded();
  await page.locator("#previewCleanup").click();
  await page.locator("#saveSettings").click();
  const remainingIds = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records = await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readonly");
      const request = tx.objectStore("items").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return records.map(item => item.id);
  });
  expect(remainingIds).not.toContain("old-ordinary");
  expect(remainingIds).toContain("old-saved");
  expect(remainingIds).toContain("old-queued");
});

test("invalid profile backups are rejected before changing local data", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#backupFile").setInputFiles({
    name: "broken-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"rss-reader-backup","version":999}')
  });
  await expect(page.locator("#toast")).toContainText("Backup validation failed");
  await expect(page.locator("#settingsDialog")).toBeVisible();
});

test("narrow mobile viewport keeps the reader within the screen", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded", timeout: 10000 });
  await expect(page.locator("#heading")).toBeVisible({ timeout: 10000 });
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  await context.close();
});

test("the page itself never zooms or shifts sideways on mobile", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    hasTouch: true,
  });
  const page = await context.newPage();
  // The viewport locks the scale, so pinch and double-tap zoom cannot
  // happen; the page pins touch to vertical panning, so a sideways
  // swipe cannot shift it.
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded", timeout: 10000 });
  await expect(page.locator("#heading")).toBeVisible({ timeout: 10000 });
  const meta = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(meta).toContain("maximum-scale=1");
  expect(meta).toContain("user-scalable=no");
  const touch = await page.evaluate(() => ({
    html: getComputedStyle(document.documentElement).touchAction,
    body: getComputedStyle(document.body).touchAction,
  }));
  expect(touch.html).toBe("pan-y");
  expect(touch.body).toBe("pan-y");
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
  // The reader's own horizontal scrolling still works: a wide table
  // inside an article scrolls sideways on its own, even though the
  // page cannot.
  await page.addInitScript(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "wide-feed-1", url: "https://example.test/wide.xml", title: "Wide Feed", site: "https://example.test/", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ]));
  });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded", timeout: 10000 });
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const wideRow = "<tr>" + "<td>Column</td>".repeat(20) + "</tr>";
      tx.objectStore("items").put({
        id: "wide-feed-1|wide1", feedId: "wide-feed-1", feedTitle: "Wide Feed",
        title: "Wide table", url: "https://example.test/wide1", guid: "wide1",
        canonical: "https://example.test/wide1", summary: "A wide table.", content: "<table>" + wideRow + "</table>",
        author: "", published: new Date().toISOString(), image: "", enclosure: null,
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0,
        snoozedUntil: null, tags: [],
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Wide table");
  await page.locator("#articleList").getByText("Wide table").click();
  const table = page.locator("#body table").first();
  await expect(table).toBeVisible();
  const canScroll = await table.evaluate((el) => {
    if (el.scrollWidth <= el.clientWidth) return false;
    el.scrollLeft = 40;
    return el.scrollLeft === 40;
  });
  expect(canScroll).toBe(true);
  await context.close();
});

test("service worker installs and serves the shell after network loss", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4173/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect(page.locator("#heading")).toHaveText("All articles");
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#heading")).toHaveText("All articles");
  await context.setOffline(false);
  await context.close();
});

test("backup restore can replace the existing profile", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
    id: "existing-feed",
    url: "https://existing.test/feed.xml",
    title: "Existing Feed",
    site: "https://existing.test/",
    added: new Date().toISOString(),
    lastAttempt: Date.now(),
    lastSuccess: Date.now(),
    error: "",
    via: "direct",
    wpRoot: "",
    group: ""
  }])));
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#backupFile").setInputFiles({
    name: "replace-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "rss-reader-backup",
      version: 1,
      profile: { feeds: [], settings: {} },
      items: [],
      highlights: []
    }))
  });
  await expect(page.locator("#restorePreviewDialog")).toBeVisible();
  await expect(page.locator("#restorePreviewDetails")).toContainText("Feeds");
  await page.locator("#restorePreviewReplace").click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]").length === 0);
  const restoredFeeds = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]"));
  expect(restoredFeeds).toHaveLength(0);
});

test("backup restore can merge subscriptions without replacing the current profile", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
    id: "existing-feed",
    url: "https://existing.test/feed.xml",
    title: "Existing Feed",
    site: "https://existing.test/",
    added: new Date().toISOString(),
    lastAttempt: Date.now(),
    lastSuccess: Date.now(),
    error: "",
    via: "direct",
    wpRoot: "",
    group: ""
  }])));
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#backupFile").setInputFiles({
    name: "merge-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({
      format: "rss-reader-backup",
      version: 1,
      profile: {
        feeds: [{
          id: "backup-feed",
          url: "https://backup.test/feed.xml",
          title: "Backup Feed",
          site: "https://backup.test/",
          added: new Date().toISOString(),
          lastAttempt: Date.now(),
          lastSuccess: Date.now(),
          error: "",
          via: "direct",
          wpRoot: "",
          group: ""
        }],
        settings: {}
      },
      items: [],
      highlights: []
    }))
  });
  await expect(page.locator("#restorePreviewDialog")).toBeVisible();
  await expect(page.locator("#restorePreviewDetails")).toContainText("Feeds");
  await page.locator("#restorePreviewMerge").click();
  await page.waitForFunction(() => {
    const feeds = JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]");
    return feeds.some(feed => feed.title === "Existing Feed") && feeds.some(feed => feed.title === "Backup Feed");
  });
  const restoredFeeds = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]"));
  expect(restoredFeeds.map(feed => feed.title)).toEqual(expect.arrayContaining(["Existing Feed", "Backup Feed"]));
});


test("Vim preset navigates panes and preserves the focused pane after reload", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    if (!localStorage.getItem("rss-reader.settings.v1")) {
      localStorage.setItem("rss-reader.settings.v1", JSON.stringify({
        shortcutPreset: "vim",
        vimPane: "list"
      }));
    }
  });
  await page.goto("/");
  await expect(page.locator("body")).toHaveClass(/vim-navigation-enabled/);
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "list");

  await page.locator(".list-pane").click({ position: { x: 20, y: 20 } });
  await page.keyboard.press("l");
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "article");
  await page.keyboard.press("h");
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "list");
  await page.keyboard.press("h");
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "sidebar");

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}").vimPane)).toBe("sidebar");
  await page.reload();
  await expect(page.locator("body")).toHaveClass(/vim-navigation-enabled/);
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "sidebar");
  // Give keyboard navigation a predictable document focus after reload.
  await page.locator(".list-pane").click({ position: { x: 20, y: 20 } });

  const handledKeys = await page.evaluate(() => {
    window.__vimHandledKeys = [];
    window.addEventListener("keydown", event => {
      if (["j", "k", "d", "u", "g"].includes(event.key)) {
        window.__vimHandledKeys.push({ key: event.key, prevented: event.defaultPrevented });
      }
    });
  });
  await page.keyboard.press("j");
  await page.keyboard.press("k");
  await page.keyboard.press("d");
  await page.keyboard.press("u");
  await page.keyboard.press("g");
  const results = await page.evaluate(() => window.__vimHandledKeys);
  expect(results).toHaveLength(5);
  expect(results.every(result => result.prevented)).toBe(true);

  // Escape leaves an input in the current pane. A second Escape in
  // Normal mode moves focus to the sidebar; D toggles its collapsed state.
  await page.locator(".list-pane").click({ position: { x: 20, y: 20 } });
  await page.locator("#search").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#search")).not.toBeFocused();
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "list");
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).toHaveAttribute("data-vim-pane", "sidebar");
  await expect(page.locator("#shortcutBar")).toBeVisible();
  await expect(page.locator("#shortcutBar")).toContainText("D");
  await page.keyboard.press("D");
  await expect(page.locator("body")).toHaveClass(/sidebar-collapsed/);
  await page.keyboard.press("D");
  await expect(page.locator("body")).not.toHaveClass(/sidebar-collapsed/);

  // The persistent reference strip can be disabled independently.
  await page.locator("#settings").click();
  await page.locator("#shortcutBarToggle").uncheck();
  await expect(page.locator("#shortcutBar")).toBeHidden();
  await page.locator("#settingsDialog .x").click();
});
test("toast clears the keyboard shortcut bar on desktop", async ({ page }) => {
  await page.goto("/");
  // The shortcut bar is on by default on desktop.
  await expect(page.locator("#shortcutBar")).toBeVisible();
  await expect(page.locator("body")).toHaveClass(/shortcut-bar-visible/);
  const showToast = () => page.evaluate(() => {
    const t = document.querySelector("#toast");
    t.textContent = "Test toast message";
    t.classList.add("show");
  });
  const noOverlap = async () => {
    // The toast animates its bottom position (transition .2s) when the bar
    // class lands, so wait until it settles at the raised spot before
    // measuring, or the boxes are read mid-transition.
    await expect.poll(async () => await page.evaluate(() => getComputedStyle(document.querySelector("#toast")).bottom)).toBe("58px");
    const t = await page.locator("#toast").boundingBox();
    const bar = await page.locator("#shortcutBar").boundingBox();
    expect(t).not.toBeNull();
    expect(bar).not.toBeNull();
    // The toast's bottom edge sits above the bar's top edge.
    expect(t.y + t.height).toBeLessThanOrEqual(bar.y);
  };
  await showToast();
  await noOverlap();
  // With the bar off, the toast returns to its normal spot at the bottom.
  await page.locator("#settings").click();
  await page.locator("#shortcutBarToggle").uncheck();
  await expect(page.locator("#shortcutBar")).toBeHidden();
  await expect(page.locator("body")).not.toHaveClass(/shortcut-bar-visible/);
  await page.locator("#settingsDialog .x").click();
  await showToast();
  // The toast animates its bottom position (transition .2s), so poll until
  // it settles at the normal spot instead of reading it mid-transition.
  await expect.poll(async () => await page.evaluate(() => getComputedStyle(document.querySelector("#toast")).bottom)).toBe("20px");
});



test("settings modal is usable on narrow screens and with keyboard input", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.locator("#menu").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.locator("#settings").click();

  const dialog = page.locator("#settingsDialog");
  const content = page.locator("#settingsDialog .settings-scroll");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".settings-section")).toHaveCount(4);
  await expect(page.locator('[data-settings-section="data"] #installAppSetting')).toHaveCount(1);

  const hasHorizontalOverflow = await content.evaluate(el => el.scrollWidth > el.clientWidth);
  expect(hasHorizontalOverflow).toBe(false);

  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();

  await page.locator("#menu").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.locator("#settings").click();
  await content.evaluate(el => { el.scrollTop = el.scrollHeight; });
  const dialogBox = await dialog.boundingBox();
  const closeBox = await dialog.locator(".x").boundingBox();
  expect(closeBox).not.toBeNull();
  expect(closeBox.y).toBeGreaterThanOrEqual(dialogBox.y - 1);
  expect(closeBox.y).toBeLessThan(dialogBox.y + 70);

  await dialog.locator(".x").click();
  await expect(dialog).not.toBeVisible();
});


test("PWA install prompt invokes the native browser prompt and updates after installation", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#pwaInstallBanner")).toBeHidden();

  await page.evaluate(() => {
    window.__installPromptCalls = 0;
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => { window.__installPromptCalls += 1; };
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
  });

  const banner = page.locator("#pwaInstallBanner");
  await expect(banner).toBeVisible();
  await banner.locator("#pwaInstallBannerAction").click();
  await expect.poll(() => page.evaluate(() => window.__installPromptCalls)).toBe(1);
  await expect(page.locator(".pwa-install-dialog")).toBeVisible();
  await expect(page.locator("#pwaInstallStatus")).toContainText("Installation started");

  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(banner).toBeHidden();
  await page.locator("#settings").click();
  await expect(page.locator("#installAppSetting")).toBeHidden();
});

test("PWA install dismissal persists and Settings reopens installation guidance", async ({ page }) => {
  await page.goto("/");
  const dispatchPrompt = () => page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(event);
  });

  await dispatchPrompt();
  const banner = page.locator("#pwaInstallBanner");
  await expect(banner).toBeVisible();
  await banner.locator("#pwaInstallDismiss").click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(banner).toBeHidden();

  await page.locator("#settings").click();
  await page.locator("#installAppSetting").click();
  await expect(page.locator(".pwa-install-dialog")).toBeVisible();
  await expect(page.locator("#pwaInstallInstructions")).toContainText("browser menu");
});

test("iOS Safari receives Add to Home Screen instructions", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "iPhone" });
  });
  await page.goto("/");
  await expect(page.locator("#pwaInstallBanner")).toBeVisible();
  await page.locator("#pwaInstallBannerAction").click();
  await expect(page.locator("#pwaInstallInstructions")).toContainText("Share button");
  await expect(page.locator("#pwaInstallInstructions")).toContainText("Add to Home Screen");
  await context.close();
});

test("installed display mode suppresses all PWA installation UI", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = query => query === "(display-mode: standalone)"
      ? { matches: true, addEventListener() {} }
      : original(query);
  });
  await page.goto("/");
  await expect(page.locator("#pwaInstallBanner")).toBeHidden();
  await page.locator("#settings").click();
  await expect(page.locator("#installAppSetting")).toBeHidden();
});


test("macOS Safari receives Add to Dock instructions", async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15"
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
  });
  await page.goto("/");
  await expect(page.locator("#pwaInstallBanner")).toBeVisible();
  await page.locator("#pwaInstallBannerAction").click();
  await expect(page.locator("#pwaInstallInstructions")).toContainText("File");
  await expect(page.locator("#pwaInstallInstructions")).toContainText("Add to Dock");
  await context.close();
});


test("mobile reader returns to the article list on a deliberate right swipe", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(async () => {
    const request = indexedDB.open("rss-reader-cache", 3);
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "swipe-back-article",
        feedId: "swipe-back-feed",
        feedTitle: "Swipe Test Feed",
        title: "Swipe back test article",
        url: "https://example.com/swipe-back",
        summary: "A test article for swipe navigation.",
        content: "<p>Swipe navigation test content.</p>",
        published: new Date().toISOString(),
        read: true,
        saved: false,
        queued: false,
        tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="swipe-back-article"]').click();
  const reader = page.locator("#reader");
  await expect(reader).toHaveClass(/open/);

  await reader.dispatchEvent("pointerdown", {
    pointerId: 7, pointerType: "touch", isPrimary: true,
    clientX: 150, clientY: 300, button: 0
  });
  await reader.dispatchEvent("pointermove", {
    pointerId: 7, pointerType: "touch", isPrimary: true,
    clientX: 275, clientY: 304, button: 0
  });
  await reader.dispatchEvent("pointerup", {
    pointerId: 7, pointerType: "touch", isPrimary: true,
    clientX: 275, clientY: 304, button: 0
  });

  await expect(reader).not.toHaveClass(/open/);
  await expect(page.locator('[data-item="swipe-back-article"]')).toBeVisible();
});

test("mobile reader ignores vertical scrolling and left-edge navigation gestures", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(async () => {
    const request = indexedDB.open("rss-reader-cache", 3);
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "swipe-guard-article",
        feedId: "swipe-guard-feed",
        feedTitle: "Swipe Test Feed",
        title: "Swipe guard test article",
        url: "https://example.com/swipe-guard",
        summary: "A test article for swipe guard behavior.",
        content: "<p>Swipe guard test content.</p>",
        published: new Date().toISOString(),
        read: true,
        saved: false,
        queued: false,
        tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="swipe-guard-article"]').click();
  const reader = page.locator("#reader");

  await reader.dispatchEvent("pointerdown", {
    pointerId: 8, pointerType: "touch", isPrimary: true,
    clientX: 150, clientY: 300, button: 0
  });
  await reader.dispatchEvent("pointermove", {
    pointerId: 8, pointerType: "touch", isPrimary: true,
    clientX: 158, clientY: 390, button: 0
  });
  await reader.dispatchEvent("pointerup", {
    pointerId: 8, pointerType: "touch", isPrimary: true,
    clientX: 158, clientY: 390, button: 0
  });
  await expect(reader).toHaveClass(/open/);

  await reader.dispatchEvent("pointerdown", {
    pointerId: 9, pointerType: "touch", isPrimary: true,
    clientX: 10, clientY: 300, button: 0
  });
  await reader.dispatchEvent("pointermove", {
    pointerId: 9, pointerType: "touch", isPrimary: true,
    clientX: 150, clientY: 304, button: 0
  });
  await reader.dispatchEvent("pointerup", {
    pointerId: 9, pointerType: "touch", isPrimary: true,
    clientX: 150, clientY: 304, button: 0
  });
  await expect(reader).toHaveClass(/open/);
});


test("reading position is saved and restored, and a changed article starts at the top", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const longBody = Array.from({ length: 60 }, (_, i) => `<p>Paragraph ${i + 1} of a long deterministic article for reading-position testing.</p>`).join("");
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "long-article",
        feedId: "fixture-feed",
        title: "Long Article",
        url: "https://example.test/long",
        published: new Date().toISOString(),
        content: longBody,
        summary: "A long article.",
        read: false, saved: false, queued: false, queueOrder: 0, tags: []
      });
      tx.objectStore("items").put({
        id: "short-article",
        feedId: "fixture-feed",
        title: "Short Article",
        url: "https://example.test/short",
        published: new Date().toISOString(),
        content: "A short article.",
        summary: "A short article.",
        read: false, saved: false, queued: false, queueOrder: 0, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "fixture-feed",
      url: "https://example.test/feed.xml",
      title: "Fixture Feed",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now(),
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Long Article");
  await page.locator('[data-item="long-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Long Article");
  // Scroll partway down and let the debounced save (500ms) fire.
  await page.evaluate(() => { document.querySelector("#reader").scrollTop = 400; });
  await page.waitForTimeout(700);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.readingPositions.v1") || "{}"));
  expect(saved["long-article"]?.scrollTop).toBeGreaterThan(0);
  // Switch to another article, then back: the saved position is restored.
  await page.locator('[data-item="short-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Short Article");
  await page.locator('[data-item="long-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Long Article");
  const restored = await page.evaluate(() => document.querySelector("#reader").scrollTop);
  expect(restored).toBeGreaterThan(0);
  // "Start from beginning" clears the position and scrolls to the top.
  await expect(page.locator("[data-reader-restart]")).toBeVisible();
  await page.locator("[data-reader-restart]").click();
  expect(await page.evaluate(() => document.querySelector("#reader").scrollTop)).toBe(0);
  const cleared = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.readingPositions.v1") || "{}"));
  expect(cleared["long-article"]).toBeUndefined();
  // A changed article body makes the saved position stale.
  await page.evaluate(() => { document.querySelector("#reader").scrollTop = 400; });
  await page.waitForTimeout(700);
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const req = tx.objectStore("items").get("long-article");
      req.onsuccess = () => {
        const item = req.result;
        item.content = "<p>Completely different replacement text.</p>";
        tx.objectStore("items").put(item);
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="long-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Long Article");
  expect(await page.evaluate(() => document.querySelector("#reader").scrollTop)).toBe(0);
});

test("muted feeds are excluded from bulk refresh and OPML does not carry muted state", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const past = Date.now() - 2 * 60 * 60 * 1000;
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      {
        id: "muted-feed",
        url: "https://example.test/muted.xml",
        title: "Muted Feed",
        site: "https://example.test/",
        added: new Date().toISOString(),
        lastAttempt: past,
        lastSuccess: past,
        error: "",
        via: "direct",
        wpRoot: "",
        group: "",
        muted: true
      },
      {
        id: "active-feed",
        url: "https://example.test/active.xml",
        title: "Active Feed",
        site: "https://example.test/",
        added: new Date().toISOString(),
        lastAttempt: past,
        lastSuccess: past,
        error: "",
        via: "direct",
        wpRoot: "",
        group: ""
      }
    ]));
  });
  await page.reload();
  await expect(page.locator("#articleList")).toBeVisible();
  // Refresh all: the active feed is attempted (lastAttempt moves), the
  // muted feed is skipped (lastAttempt stays at the seeded value).
  await page.locator("#refresh").click();
  await page.waitForTimeout(3000);
  const attempts = await page.evaluate(() => {
    const feeds = JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]");
    return Object.fromEntries(feeds.map(f => [f.id, f.lastAttempt]));
  });
  const past = Date.now() - 2 * 60 * 60 * 1000;
  expect(attempts["active-feed"]).toBeGreaterThan(past);
  expect(attempts["muted-feed"]).toBeLessThanOrEqual(past + 1000);
  // The OPML export carries no muted attribute, and Settings documents
  // that muted feeds import back as enabled.
  await page.locator("#settings").click();
  const download = page.waitForEvent("download");
  await page.locator("#exportOpml").click();
  const file = await download;
  const path = await file.path();
  const fs = await import("fs");
  const opml = fs.readFileSync(path, "utf8");
  expect(opml).not.toMatch(/\bmuted\s*=/);
  expect(opml).toContain("Muted Feed");
  await expect(page.locator("text=OPML does not carry the muted state")).toBeVisible();
});

test("Refresh toast is a short summary and never names a feed", async ({ page }) => {
  test.setTimeout(60000);
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    // Abort every external request outright: the failing feed's
    // fallback stages (WordPress, rss2json, AllOrigins, favicons)
    // would otherwise hang on the test proxy until their 30s
    // timeout, and the refresh would never reach the toast.
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost"
        && url.hostname !== "example.test") {
      await route.abort();
      return;
    }
    if (url.pathname.includes("/wp-json/")) {
      await route.fulfill({ status: 404, body: "Not found" });
      return;
    }
    if (url.hostname === "example.test" && url.pathname === "/good.xml") {
      await route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/rss+xml",
        body: "<?xml version=\"1.0\"?><rss version=\"2.0\"><channel><title>Good Fixture</title><link>https://example.test/</link><description>Fixture feed</description><item><title>Fresh item</title><link>https://example.test/1</link><guid>1</guid><pubDate>Mon, 24 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>"
      });
      return;
    }
    if (url.hostname === "example.test" && url.pathname === "/bad.xml") {
      await route.fulfill({ status: 404, body: "Not found" });
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      {
        id: "good-feed", url: "https://example.test/good.xml", title: "Good Fixture",
        site: "https://example.test/", added: new Date().toISOString(),
        lastAttempt: Date.now(), lastSuccess: Date.now(),
        error: "", via: "direct", wpRoot: "", group: ""
      },
      {
        id: "bad-feed", url: "https://example.test/bad.xml", title: "Bad Fixture With A Long Name",
        site: "https://example.test/", added: new Date().toISOString(),
        lastAttempt: Date.now(), lastSuccess: 0,
        error: "", via: "direct", wpRoot: "", group: ""
      }
    ]));
  });
  await page.reload();
  // The app auto-refreshes on load, which arms the 2s refresh
  // debounce; wait past it or this click is swallowed silently.
  await page.waitForTimeout(3000);
  await page.locator("#railRefresh").click();
  // One feed refreshed, one failed: a short count, no feed names.
  await expect(page.locator("#toast")).toHaveText("Feeds refreshed \u2014 1 couldn\u2019t load.", { timeout: 30000 });
  await expect(page.locator("#toast")).not.toContainText("Bad Fixture");
  await expect(page.locator("#toast")).not.toContainText("Good Fixture");
});

test("Text alignment: justify and center apply to the article body and persist", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "align-article", feedId: "align-feed", feedTitle: "Align Feed",
        title: "Align article", url: "https://example.test/align-article",
        guid: "align-article", canonical: "https://example.test/align-article",
        summary: "Summary.", content: "<p>Body text for alignment.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "align-feed", url: "https://example.test/feed.xml", title: "Align Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="align-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Align article");
  // Default is left (computed as "start" in modern browsers).
  await expect(page.locator("#reader .reader-body")).toHaveCSS("text-align", "start");
  // Justify applies to the body (not the title or byline).
  await page.locator("#settings").click();
  await page.locator("#textAlignSelect").selectOption("justify");
  await expect(page.locator("#reader .reader-body")).toHaveCSS("text-align", "justify");
  await expect(page.locator("#reader h1")).toHaveCSS("text-align", "start");
  // Center applies too.
  await page.locator("#textAlignSelect").selectOption("center");
  await expect(page.locator("#reader .reader-body")).toHaveCSS("text-align", "center");
  // The choice persists across a reload.
  await page.locator("#settingsDialog .x").click();
  await page.reload();
  await page.locator('[data-item="align-article"]').click();
  await expect(page.locator("#reader .reader-body")).toHaveCSS("text-align", "center");
});

test("Theme set cards pick a set and stay in sync with the mode", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  const previews = page.locator("#themePreviews .theme-preview");
  await expect(previews).toHaveCount(3);
  // Each card names its set, and shows its light and dark variants side
  // by side.
  for (const name of ["Default", "Dracula", "OLED"]) {
    await expect(page.locator("#themePreviews")).toContainText(name);
  }
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="dracula"] .theme-preview-swatch')).toHaveCount(2);
  // The card matching the saved set is selected; the select holds the mode.
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="default"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#themeSelect")).toHaveValue("dark");
  // Clicking a set applies its dark variant (the mode is Dark) and keeps
  // the mode select as it is.
  await page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]').click();
  await expect(page.locator("#themeSelect")).toHaveValue("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="default"]')).toHaveAttribute("aria-pressed", "false");
  // Switching the mode to Light applies the same set's light variant.
  await page.locator("#themeSelect").selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "alucard");
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]')).toHaveAttribute("aria-pressed", "true");
  // The choice persists across a reload (settings are saved on change).
  await page.locator("#settingsDialog .x").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "alucard");
});

test("System mode follows the device color scheme", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#themeSelect").selectOption("system");
  // The Default set: dark device -> dark, light device -> light.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("A saved single theme migrates to its mode and set", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify({ theme: "dracula" }));
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
  await page.locator("#settings").click();
  await expect(page.locator("#themeSelect")).toHaveValue("dark");
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#settingsDialog .x").click();
  // And a light legacy theme migrates the other way.
  await page.evaluate(() => {
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify({ theme: "alucard" }));
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "alucard");
  await page.locator("#settings").click();
  await expect(page.locator("#themeSelect")).toHaveValue("light");
  await expect(page.locator('#themePreviews .theme-preview[data-theme-set="dracula"]')).toHaveAttribute("aria-pressed", "true");
});

test("Rail theme toggle flips the mode between Light and Dark", async ({ page }) => {
  await page.goto("/");
  // The default mode is Dark.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator("#railTheme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.locator("#settings").click();
  await expect(page.locator("#themeSelect")).toHaveValue("light");
  await page.locator("#settingsDialog .x").click();
  await page.locator("#railTheme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("UI uses the system font and sentence-case labels", async ({ page }) => {
  await page.goto("/");
  // The UI face is the system stack, not the Inter webfont.
  const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(family).toContain("system-ui");
  expect(family).not.toContain("Inter");
  // Sidebar section labels are sentence case.
  await expect(page.locator("#feedsSection summary span").first()).toHaveText("Your feeds");
  await expect(page.locator("#tagsHead .side-label")).toHaveText("Tags");
  await expect(page.locator("#savedSearchesHead .side-label")).toHaveText("Saved searches");
  // Settings section headings are sentence case, not uppercased by CSS.
  await page.locator("#settings").click();
  const heading = page.locator("#settingsReadingTitle");
  await expect(heading).toHaveText("Reading");
  await expect(heading).toHaveCSS("text-transform", "none");
  await expect(heading).toHaveCSS("font-size", "15px");
  // The settings dialog has no eyebrow at all.
  await expect(page.locator("#settingsDialog .eyebrow")).toHaveCount(0);
});

test("Empty reader is an editorial page, not a centered icon", async ({ page }) => {
  await page.goto("/");
  const empty = page.locator(".reader-empty");
  await expect(empty.locator("h2")).toHaveText("Nothing open yet");
  // No icon, and the text sits left-aligned in the reading column.
  await expect(empty.locator("svg")).toHaveCount(0);
  await expect(empty).toHaveCSS("text-align", "left");
  await expect(empty.locator(".reader-content")).toHaveCount(1);
  // The headline renders at article-headline size, not body size.
  await expect(empty.locator("h2")).toHaveCSS("font-size", "30px");
});

test("Reader ends cleanly: no source-note footer after the body", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "ending-article", feedId: "ending-feed", feedTitle: "Ending Feed",
        title: "Ending article", url: "https://example.test/ending-article",
        guid: "ending-article", canonical: "https://example.test/ending-article",
        summary: "Summary.", content: "<p>Body text.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "ending-feed", url: "https://example.test/feed.xml", title: "Ending Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator('[data-item="ending-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Ending article");
  await expect(page.locator("#reader .reader-footer")).toHaveCount(0);
  await expect(page.locator("#reader")).not.toContainText("Content supplied by the publisher");
  await expect(page.locator("#reader")).not.toContainText("Full article text, extracted");
  // The body is the last content in the reader.
  await expect(page.locator("#reader #body")).toContainText("Body text.");
});

test("Consistency: same radius serves the same role", async ({ page }) => {
  await page.goto("/");
  // Buttons and inputs share 5px; surfaces and media share 6px;
  // dialogs share 8px. These are the audited values.
  const radii = await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).borderRadius : null;
    };
    return {
      primary: r(".primary"),
      dialogInput: r("dialog input[type=url]"),
      thumb: r(".article-thumb"),
      toast: r("#toast"),
      dialog: r("dialog"),
      settingsDialog: r("#settingsDialog"),
      railBtn: r(".rail-btn"),
    };
  });
  // Buttons and inputs: 5px.
  expect(radii.primary).toBe("5px");
  // Surfaces and media: 6px. (The thumb only exists when a card has one;
  // the toast is always present.)
  expect(radii.toast).toBe("6px");
  if (radii.thumb) expect(radii.thumb).toBe("6px");
  // Dialogs: 8px, the same for both.
  expect(radii.dialog).toBe("8px");
  expect(radii.settingsDialog).toBe("8px");
  // Large rail buttons: 8px.
  expect(radii.railBtn).toBe("8px");
});

test("Shortcut bar shows many shortcuts, as many as fit", async ({ page }) => {
  await page.setViewportSize({ width: 1919, height: 998 });
  await page.goto("/");
  const bar = page.locator("#shortcutBar");
  await expect(bar).toBeVisible();
  // The bar used to show only 7 shortcuts; it now shows the useful ones.
  for (const label of ["Full article", "Add feed", "Refresh feeds", "Toggle sidebar", "Unread only", "All articles", "Mark all read", "All shortcuts"]) {
    await expect(bar).toContainText(label);
  }
  const count = await bar.locator(".shortcut-bar-item").count();
  expect(count).toBeGreaterThanOrEqual(12);
  // All items fit: no horizontal overflow, so the last item is not clipped.
  const overflow = await bar.evaluate(el => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("Shortcut bar hides the widest items instead of overflowing on a narrow desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/");
  const bar = page.locator("#shortcutBar");
  await expect(bar).toBeVisible();
  const overflow = await bar.evaluate(el => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // The help item always stays visible.
  await expect(bar).toContainText("All shortcuts");
});

test("empty states name the view and offer the matching action", async ({ page }) => {
  await page.goto("/");
  // No feeds at all: All articles offers Add a feed.
  await expect(page.locator("#articleList")).toContainText("No articles yet.");
  await expect(page.locator("#emptyAction")).toHaveText("Add a feed");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "read-article",
        feedId: "fixture-feed",
        title: "Already Read",
        url: "https://example.test/read",
        published: new Date().toISOString(),
        content: "An article that is already read.",
        summary: "An article that is already read.",
        read: true,
        saved: false,
        queued: false,
        queueOrder: 0,
        tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "fixture-feed",
      url: "https://example.test/feed.xml",
      title: "Fixture Feed",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now(),
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
    db.close();
  });
  await page.reload();
  // Unread is empty (the only article is read): congratulatory copy.
  await page.locator('.side-rail [data-view="unread"]').click();
  await expect(page.locator("#articleList")).toContainText("Great job! You’re all caught up.");
  await expect(page.locator("#emptyAction")).toHaveText("Show all articles");
  // Saved is empty: its own copy, and the action returns to All.
  await page.locator('.side-rail [data-view="saved"]').click();
  await expect(page.locator("#articleList")).toContainText("Nothing saved yet.");
  await page.locator("#emptyAction").click();
  await expect(page.locator("#articleList")).toContainText("Already Read");
  // Queue is empty: its own copy.
  await page.locator('.side-rail [data-view="queue"]').click();
  await expect(page.locator("#articleList")).toContainText("Nothing in your queue.");
  // A search with no matches: the search copy and Clear search.
  await page.locator("#search").fill("zzz-no-match");
  await expect(page.locator("#articleList")).toContainText("No articles match.");
  await expect(page.locator("#emptyAction")).toHaveText("Clear search");
  await page.locator("#emptyAction").click();
  // Clearing returns to the Queue view (still empty), and its own
  // action then returns to All.
  await expect(page.locator("#articleList")).toContainText("Nothing in your queue.");
  await page.locator("#emptyAction").click();
  await expect(page.locator("#articleList")).toContainText("Already Read");
});

test("a feed with a broken favicon falls back to initials and is not re-requested", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "broken-favicon-feed",
      url: "https://example.test/feed.xml",
      title: "Broken Favicon Feed",
      site: "https://example.test/",
      added: new Date().toISOString(),
      lastAttempt: Date.now(),
      lastSuccess: Date.now(),
      error: "",
      via: "direct",
      wpRoot: "",
      group: ""
    }]));
  });
  await page.reload();
  // The favicon at example.test/favicon.ico cannot load: the img is
  // hidden, the initials badge underneath shows, and the failure is
  // recorded.
  await expect(page.locator('.feed-initials').first()).toBeVisible();
  await expect(page.locator('.feed-initials').first()).toHaveText("BF");
  await page.waitForFunction(() => {
    const failed = JSON.parse(localStorage.getItem("rss-reader.failedFavicons.v1") || "[]");
    return failed.includes("https://example.test/favicon.ico");
  });
  await expect(page.locator('.feed-favicon').first()).toBeHidden();
  // After a reload the known-failed favicon is not rendered at all:
  // the initials badge is the only mark, with no <img> to re-request.
  await page.reload();
  await expect(page.locator('.feed-initials').first()).toBeVisible();
  expect(await page.locator('.feed-favicon').count()).toBe(0);
});

test("complex article content (wide table, code, footnotes, video) does not break the reader layout", async ({ page }) => {
  await page.goto("/");
  const complexContent = `
    <p>An intro paragraph.</p>
    <table><thead><tr><th>Column one</th><th>Column two</th><th>Column three</th><th>Column four</th><th>Column five</th><th>Column six</th></tr></thead>
    <tbody><tr><td>aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</td><td>bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb</td><td>cccccccccccccccccccccccccccccc</td><td>dddddddddddddddddddddddddddddd</td><td>eeeeeeeeeeeeeeeeeeeeeeeeeeeeee</td><td>ffffffffffffffffffffffffffffff</td></tr></tbody></table>
    <pre><code>const veryLongLine = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";</code></pre>
    <p>Text with a footnote.<sup id="fnref1"><a href="#fn1">1</a></sup></p>
    <video width="640" height="360" controls src="https://example.test/video.mp4"></video>
    <figure><img src="https://example.test/wide.jpg" alt="wide"><figcaption>A wide figure caption.</figcaption></figure>
    <section class="footnotes"><ol><li id="fn1">The footnote text. <a href="#fnref1" class="footnote-backref">&#8617;</a></li></ol></section>`;
  await page.evaluate(async (content) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "complex-article", feedId: "complex-feed", feedTitle: "Complex Feed",
        title: "Complex article", url: "https://example.test/article",
        guid: "complex-article", canonical: "https://example.test/article",
        summary: "An intro paragraph.", content, author: "Tester",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "complex-feed", url: "https://example.test/feed.xml", title: "Complex Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  }, complexContent);
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Complex article");
  await page.locator('[data-item="complex-article"]').click();
await expect(page.locator("#reader")).toBeVisible();
  await expect(page.locator(".reader-body table")).toBeVisible();
  await expect(page.locator(".reader-body pre")).toBeVisible();
  await expect(page.locator(".reader-body video")).toBeVisible();
  await expect(page.locator(".reader-body .footnotes")).toBeVisible();
  // The reader itself never overflows horizontally, whatever the content.
  const overflow = await page.evaluate(() => {
    const reader = document.querySelector("#reader");
    const body = document.querySelector(".reader-body");
    const video = document.querySelector(".reader-body video");
    const table = document.querySelector(".reader-body table");
    return {
      readerOverflow: reader.scrollWidth - reader.clientWidth,
      bodyOverflow: body.scrollWidth - body.clientWidth,
      videoWidth: video ? video.getBoundingClientRect().width : null,
      bodyWidth: body.getBoundingClientRect().width,
      // A wide table either scrolls inside itself or wraps its cells;
      // either way it must not stick out past the body.
      tableWidth: table ? table.getBoundingClientRect().width : null
    };
  });
  expect(overflow.readerOverflow).toBeLessThanOrEqual(1);
  expect(overflow.bodyOverflow).toBeLessThanOrEqual(1);
  expect(overflow.videoWidth).toBeLessThanOrEqual(overflow.bodyWidth + 1);
  // The wide table stays inside the body (scrolling internally or
  // wrapping its cells) rather than pushing the reader out.
  expect(overflow.tableWidth).toBeLessThanOrEqual(overflow.bodyWidth + 1);
  // Footnote links are present and point at the footnote section.
  await expect(page.locator('.reader-body sup a[href="#fn1"]')).toBeVisible();
  await expect(page.locator('.reader-body .footnotes #fn1')).toBeVisible();
});

test("blocking third-party extraction sends no requests to reader services", async ({ page }) => {
  await page.goto("/");
  // Count any request to the third-party extraction services.
  let thirdPartyHits = 0;
  await page.route("**/r.jina.ai/**", async route => { thirdPartyHits++; await route.abort(); });
  await page.route("**/api.allorigins.win/**", async route => { thirdPartyHits++; await route.abort(); });
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "blocked-article", feedId: "blocked-feed", feedTitle: "Blocked Feed",
        title: "Blocked article", url: "https://example.test/blocked",
        guid: "blocked-article", canonical: "https://example.test/blocked",
        summary: "The feed summary.", content: "<p>The feed summary.</p>", author: "Tester",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "blocked-feed", url: "https://example.test/feed.xml", title: "Blocked Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    // Turn on the privacy setting; it must survive a reload.
    const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
    settings.disableExternalExtraction = true;
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Blocked article");
  await page.locator('[data-item="blocked-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Blocked article");
  // The setting survived the reload and the checkbox reflects it.
  await page.locator("#settings").click();
  await expect(page.locator("#disableExternalExtractionToggle")).toBeChecked();
  await page.locator("#settingsDialog .x").click();
  // Ask for the full article: the direct fetch fails (example.test does
  // not resolve) and no third-party service is contacted.
  await page.locator('[data-reader="fulltext"]').click();
  await expect(page.locator("#toast")).toContainText("third-party extraction is turned off", { timeout: 15000 });
  expect(thirdPartyHits).toBe(0);
  // The reader still shows the feed summary, not full text.
  await expect(page.locator(".reader-body")).toContainText("The feed summary.");
});

test("blocking external images prevents requests until the per-article override", async ({ page }) => {
  await page.goto("/");
  // Count requests for the article's images.
  let imageHits = 0;
  await page.route("**/example.test/*.jpg", async route => { imageHits++; await route.abort(); });
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "image-article", feedId: "image-feed", feedTitle: "Image Feed",
        title: "Image article", url: "https://example.test/image-article",
        guid: "image-article", canonical: "https://example.test/image-article",
        summary: "Text with a picture.", content: '<p>Text with a picture.</p><p><img src="https://example.test/pic.jpg" alt="a picture"></p>', author: "Tester",
        published: now, image: "https://example.test/thumb.jpg", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "image-feed", url: "https://example.test/feed.xml", title: "Image Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
    settings.blockExternalImages = true;
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Image article");
  // No thumbnail request in the list while blocking is on.
  expect(imageHits).toBe(0);
  expect(await page.locator(".article-thumb").count()).toBe(0);
  await page.locator('[data-item="image-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("Image article");
  // The text is there, the image was never requested, and the override
  // button names how many were blocked.
  await expect(page.locator(".reader-body")).toContainText("Text with a picture.");
  expect(imageHits).toBe(0);
  await expect(page.locator(".blocked-images-bar")).toContainText("Load images (1 blocked)");
  expect(await page.locator(".reader-body img").count()).toBe(1);
  // The per-article override loads just this article's images.
  const imageRequest = page.waitForRequest("**/example.test/pic.jpg");
  await page.locator(".blocked-images-bar button").click();
  await imageRequest;
  await page.waitForFunction(() => {
    const imgs = document.querySelectorAll(".reader-body img");
    return imgs.length === 1 && imgs[0].getAttribute("src") === "https://example.test/pic.jpg";
  });
  expect(imageHits).toBe(1);
  await expect(page.locator(".blocked-images-bar")).toHaveCount(0);
  // The setting persisted and the checkbox reflects it.
  await page.locator("#settings").click();
  await expect(page.locator("#blockExternalImagesToggle")).toBeChecked();
  await page.locator("#settingsDialog .x").click();
});

test("feed diagnostics distinguish attempted providers from the one that succeeded", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "diag-feed", url: "https://example.test/feed.xml", title: "Diag Feed",
      site: "https://example.test/", added: new Date().toISOString(),
      lastAttempt: now, lastSuccess: now - 3600000, error: "Feed timed out",
      lastError: "Feed timed out", lastErrorAt: now, via: "proxy", wpRoot: "",
      group: "", retrievalPath: "proxy",
      lastAttempted: ["feed", "proxy", "allorigins"], consecutiveFailures: 2
    }]));
  });
  await page.reload();
  // The failed feed shows a "!" button; its dialog names what was tried
  // and which provider returned usable content. A real mouse click opens
  // it: the row buttons lay out in flow now (#373), so nothing covers it.
  await expect(page.locator('[data-feed="diag-feed"]')).toBeVisible();
  await page.locator('[data-feed-err="diag-feed"]').click();
  await expect(page.locator("#feedErrorDialog")).toBeVisible();
  await expect(page.locator("#feedErrorText")).toContainText("Attempted: Direct \u2192 rss2json \u2192 AllOrigins");
  await expect(page.locator("#feedErrorText")).toContainText("Retrieved via: rss2json");
  // No URL or request data is shown — only provider names.
  await expect(page.locator("#feedErrorText")).not.toContainText("example.test");
  await expect(page.locator("#feedErrorText")).not.toContainText("https://");
});

test("Reading statistics button shows the 30-day count, not the click event (#372)", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "stats-article", feedId: "stats-feed", feedTitle: "Stats Feed",
        title: "Stats article", url: "https://example.test/stats-article",
        guid: "stats-article", canonical: "https://example.test/stats-article",
        summary: "x", content: "<p>x</p>", author: "",
        published: now, image: "", enclosure: "", read: true, readAt: Date.now(),
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "stats-feed", url: "https://example.test/feed.xml", title: "Stats Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "feed", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator("#settings").click();
  await page.locator("#openStats").click();
  await expect(page.locator("#statsDialog")).toBeVisible();
  await expect(page.locator("#statsBody")).toContainText("1 articles marked read during the last 30 days");
  await expect(page.locator("#statsBody")).not.toContainText("[object");
});

test("Opening an article leaves it unread when 'Mark articles read when opening' is off (#374)", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      for (const n of [1, 2]) {
        store.put({
          id: "mro-" + n, feedId: "mro-feed", feedTitle: "MRO Feed",
          title: "MRO article " + n, url: "https://example.test/mro-" + n,
          guid: "mro-" + n, canonical: "https://example.test/mro-" + n,
          summary: "x", content: "<p>x</p>", author: "",
          published: now, image: "", enclosure: "", read: false, readAt: null,
          saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
        });
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "mro-feed", url: "https://example.test/feed.xml", title: "MRO Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "feed", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await expect(page.locator('[data-item="mro-1"]')).toBeVisible();
  await page.locator("#settings").click();
  await page.locator("#markReadOnOpenToggle").uncheck();
  // Live-apply: unchecking saves at once; Done just closes.
  await page.locator("#saveSettings").click();
  await expect(page.locator("#settingsDialog")).not.toBeVisible();
  await page.locator('[data-item="mro-1"]').click();
  await expect(page.locator("#reader h1")).toHaveText("MRO article 1");
  // Still unread: the row keeps its unread styling and the count holds.
  await expect(page.locator('[data-item="mro-1"]')).toHaveClass(/unread/);
  await expect(page.locator("#unreadCount")).toHaveText("2");
});

test("Settings dialog states that changes are saved automatically (#375)", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await expect(page.locator("#settingsDialog")).toContainText("Changes are saved automatically.");
  await expect(page.locator("#saveSettings")).toHaveText("Done");
  await page.locator("#settingsDialog .x").click();
  await expect(page.locator("#settingsDialog")).not.toBeVisible();
});

test("Add-feed box rejects a mistyped address instead of searching (#376)", async ({ page }) => {
  await page.route("**/*", route => {
    const url = route.request().url();
    if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) route.continue();
    else route.abort();
  });
  await page.goto("/");
  await page.locator("#add").click();
  await expect(page.locator("#feedDialog")).toBeVisible();
  const input = page.locator("#feedSearchInput");
  const status = page.locator("#feedSearchStatus");
  const bad = "That doesn't look like a feed address. Use an https:// address, or search by name or topic.";
  await input.fill("ftp://example.test/feed.xml");
  await expect(status).toHaveText(bad);
  await expect(page.locator("#feedSearchResults")).toBeEmpty();
  await input.fill("https://");
  await expect(status).toHaveText(bad);
  // Plain words are still a directory search, not an error.
  await input.fill("space news");
  await expect(status).toContainText("unique feeds found");
  // Enter on a mistyped address does not search either.
  await input.fill("ftp://example.test/feed.xml");
  await input.press("Enter");
  await expect(status).toHaveText(bad);
});

test("A failed feed's empty state names the failure; a healthy empty feed does not (#377)", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "empty-feed", url: "https://example.test/empty.xml", title: "Empty Feed", site: "https://example.test/", added: new Date().toISOString(), lastAttempt: now, lastSuccess: now, error: "", via: "feed", wpRoot: "", group: "" },
      { id: "failed-feed", url: "https://example.test/failed.xml", title: "Failed Feed", site: "https://example.test/", added: new Date().toISOString(), lastAttempt: now, lastSuccess: now - 3600000, error: "Could not be reached from this browser.", lastError: "Could not be reached from this browser.", lastErrorAt: now, via: "feed", wpRoot: "", group: "" }
    ]));
  });
  await page.reload();
  await page.locator('[data-feed="failed-feed"]').click();
  await expect(page.locator(".empty h2")).toHaveText("This feed failed to load.");
  await expect(page.locator(".empty p")).toContainText("Could not be reached from this browser.");
  await expect(page.locator("#emptyAction")).toHaveText("Refresh feeds");
  await page.locator('[data-feed="empty-feed"]').click();
  await expect(page.locator(".empty h2")).toHaveText("No articles from this feed.");
});

test("Feed-row buttons take no space until hover, and the name truncates when they appear (#378)", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "shift-feed", url: "https://example.test/feed.xml",
      title: "A Very Long Feed Name That Should Reach The Edge Of The Panel",
      site: "https://example.test/", added: new Date().toISOString(), lastAttempt: now,
      lastSuccess: now, error: "", via: "feed", wpRoot: "", group: ""
    }]));
  });
  await page.reload();
  const wrap = page.locator('.feed-row-wrap:has([data-feed="shift-feed"])');
  const name = wrap.locator(".feed-name");
  await expect(page.locator('[data-feed="shift-feed"]')).toBeVisible();
  // Before hover the tools take no space: hidden, and the name runs to the edge.
  await expect(wrap.locator(".feed-mute")).toBeHidden();
  await expect(wrap.locator(".feed-opts")).toBeHidden();
  await expect(wrap.locator(".feed-unsub")).toBeHidden();
  const gapBefore = await wrap.evaluate(el => {
    const nameEl = el.querySelector(".feed-name");
    return el.getBoundingClientRect().right - nameEl.getBoundingClientRect().right;
  });
  expect(gapBefore).toBeLessThanOrEqual(16);
  const wide = await name.evaluate(el => el.getBoundingClientRect().width);
  await wrap.hover();
  // On hover the tools appear in flow and the name truncates to make room.
  await expect(wrap.locator(".feed-mute")).toBeVisible();
  await expect(wrap.locator(".feed-opts")).toBeVisible();
  await expect(wrap.locator(".feed-unsub")).toBeVisible();
  const narrow = await name.evaluate(el => el.getBoundingClientRect().width);
  expect(narrow).toBeLessThan(wide);
});

test("Sidebar rows are compact, Inoreader-like density", async ({ page, browser }) => {
  const seed = () => {
    const now = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "dense-a", url: "https://example.test/a.xml", title: "Alpha Feed", site: "https://example.test/", group: "Test Folder", lastAttempt: now, lastSuccess: now },
      { id: "dense-b", url: "https://example.test/b.xml", title: "Beta Feed", site: "https://example.test/", group: "Test Folder", lastAttempt: now, lastSuccess: now },
      { id: "dense-c", url: "https://example.test/c.xml", title: "Gamma Feed", site: "https://example.test/", group: "", lastAttempt: now, lastSuccess: now },
    ]));
    localStorage.setItem("rss-reader.folders.v1", JSON.stringify(["Test Folder"]));
  };
  const measure = (p) => p.evaluate(() => ({
    head: document.querySelector(".folder-head").getBoundingClientRect().height,
    wraps: [...document.querySelectorAll(".feed-row-wrap")].map((el) => el.getBoundingClientRect().height),
  }));
  await page.goto("/");
  await page.evaluate(seed);
  await page.reload();
  await expect(page.locator(".folder-head").first()).toBeVisible();
  const desktop = await measure(page);
  expect(desktop.head).toBeLessThanOrEqual(34);
  for (const h of desktop.wraps) expect(h).toBeLessThanOrEqual(33);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const mobile = await context.newPage();
  await mobile.goto("/");
  await mobile.evaluate(seed);
  await mobile.reload();
  await mobile.locator("#menu").click();
  await expect(mobile.locator(".folder-head").first()).toBeVisible();
  const m = await measure(mobile);
  expect(m.head).toBeLessThanOrEqual(34);
  for (const h of m.wraps) expect(h).toBeLessThanOrEqual(33);
  await context.close();
});

test("Mobile bottom bar shows six actions plus More, at comfortable sizes", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const mobile = await context.newPage();
  await mobile.goto("/");
  await mobile.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "bar-article", feedId: "bar-a", feedTitle: "Bar Feed",
        title: "Bar article", url: "https://example.test/bar-article",
        guid: "bar-article", canonical: "https://example.test/bar-article",
        summary: "", content: "<p>Bar article.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const stamp = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "bar-a", url: "https://example.test/a.xml", title: "Bar Feed", site: "https://example.test/", group: "", lastAttempt: stamp, lastSuccess: stamp },
    ]));
  });
  await mobile.reload();
  await mobile.locator('[data-item="bar-article"]').click();
  await expect(mobile.locator("#reader .reader-actions")).toBeVisible();
  const bar = mobile.locator("#reader .reader-actions");
  // Six actions in the user's toolbar order, then the More button.
  await expect.poll(async () => await bar.evaluate(el =>
    [...el.children].filter(c => c.getBoundingClientRect().width > 0).length)).toBe(7);
  const keys = await bar.evaluate(el =>
    [...el.querySelectorAll(":scope > .reader-btn")].filter(b => b.getBoundingClientRect().width > 0).map(b => b.dataset.reader));
  expect(keys).toEqual(["back", "save", "tags", "read", "fulltext", "listen"]);
  // Every visible slot is a comfortable touch target, and the bar fits.
  const widths = await bar.evaluate(el =>
    [...el.children].filter(c => c.getBoundingClientRect().width > 0).map(c => c.getBoundingClientRect().width));
  for (const w of widths) expect(w).toBeGreaterThanOrEqual(44);
  expect(await bar.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  // The rest live in the More menu, in order, and work from there.
  await mobile.locator("[data-reader-more]").click();
  const menu = mobile.locator(".reader-overflow .menu");
  await expect(menu).toBeVisible();
  const menuKeys = await menu.evaluate(el => [...el.querySelectorAll("button")].map(b => b.dataset.reader));
  expect(menuKeys).toEqual(["note", "share", "snooze", "open", "focus", "queue"]);
  await menu.locator('[data-reader="queue"]').click();
  await expect(mobile.locator("#toast")).toContainText("Added to reading queue.");
  await context.close();
});

test("Mobile bottom bar hides a reordered Back button instead of duplicating it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const mobile = await context.newPage();
  await mobile.goto("/");
  await mobile.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "bar-article", feedId: "bar-a", feedTitle: "Bar Feed",
        title: "Bar article", url: "https://example.test/bar-article",
        guid: "bar-article", canonical: "https://example.test/bar-article",
        summary: "", content: "<p>Bar article.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const stamp = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "bar-a", url: "https://example.test/a.xml", title: "Bar Feed", site: "https://example.test/", group: "", lastAttempt: stamp, lastSuccess: stamp },
    ]));
    // Back last: it must overflow into the menu and hide in the bar, not
    // stay visible as well (its display rule used to beat [hidden]).
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify({
      toolbarOrder: ["save", "tags", "read", "fulltext", "listen", "note", "share", "snooze", "open", "focus", "close", "back"],
    }));
  });
  await mobile.reload();
  await mobile.locator('[data-item="bar-article"]').click();
  await expect(mobile.locator("#reader .reader-actions")).toBeVisible();
  const bar = mobile.locator("#reader .reader-actions");
  await expect.poll(async () => await bar.evaluate(el =>
    [...el.children].filter(c => c.getBoundingClientRect().width > 0).length)).toBe(7);
  const back = mobile.locator('#reader .reader-actions > [data-reader="back"]');
  await expect(back).toBeHidden();
  await mobile.locator("[data-reader-more]").click();
  const menu = mobile.locator(".reader-overflow .menu");
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-reader="back"]')).toBeVisible();
  await context.close();
});

test("All Feeds row sits at the top of the sidebar and opens the all view", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "allfeeds-article", feedId: "allfeeds-a", feedTitle: "Alpha Feed",
        title: "Alpha article", url: "https://example.test/alpha-article",
        guid: "allfeeds-article", canonical: "https://example.test/alpha-article",
        summary: "", content: "<p>Alpha article.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const stamp = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "allfeeds-a", url: "https://example.test/a.xml", title: "Alpha Feed", site: "https://example.test/", group: "", lastAttempt: stamp, lastSuccess: stamp },
      { id: "allfeeds-b", url: "https://example.test/b.xml", title: "Beta Feed", site: "https://example.test/", group: "", lastAttempt: stamp, lastSuccess: stamp },
    ]));
  });
  await page.reload();
  await expect(page.locator('[data-feed="allfeeds-a"]')).toBeVisible();
  const row = page.locator(".all-feeds-row");
  await expect(row).toBeVisible();
  // First row in the feed list, above the feeds, with the unread count.
  const firstRow = await page.locator("#feeds > *").first().evaluate((el) => el.className);
  expect(firstRow).toContain("all-feeds-row");
  await expect(row.locator(".feed-name")).toHaveText("All Feeds");
  await expect(row.locator(".feed-count")).toHaveText("1");
  // From a single-feed view, the row returns to All.
  await page.locator('[data-feed="allfeeds-a"]').click();
  await expect(page.locator("#heading")).toHaveText("Alpha Feed");
  await row.click();
  await expect(page.locator("#heading")).toHaveText("All articles");
  await expect(row).toHaveClass(/active/);
});

test("App opens on All Feeds after a single-feed session", async ({ page }) => {
  await page.addInitScript(() => {
    const stamp = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "row-a", url: "https://example.test/a.xml", title: "Alpha Feed", site: "https://example.test/", group: "", lastAttempt: stamp, lastSuccess: stamp },
    ]));
    localStorage.setItem("rss-reader.session.v1", JSON.stringify({
      view: "feed", feed: "row-a", folder: null, tag: null, savedSearch: null,
      selected: null, query: "", filter: "all", sort: "newest",
      listScroll: 0, readerScroll: 0, savedAt: Date.now()
    }));
  });
  await page.goto("/");
  await expect(page.locator("#heading")).toHaveText("All articles");
  await expect(page.locator(".all-feeds-row")).toHaveClass(/active/);
});

test("Folder names truncate instead of wrapping in a narrow sidebar", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "wrap-a", url: "https://example.test/a.xml", title: "Alpha Feed", site: "https://example.test/", group: "A Very Long Folder Name That Should Truncate", lastAttempt: now, lastSuccess: now },
    ]));
    localStorage.setItem("rss-reader.folders.v1", JSON.stringify(["A Very Long Folder Name That Should Truncate"]));
  });
  await page.reload();
  await expect(page.locator(".folder-head").first()).toBeVisible();
  await page.evaluate(() => document.documentElement.style.setProperty("--side-w", "220px"));
  const head = await page.locator(".folder-head").first().evaluate((el) => el.getBoundingClientRect().height);
  expect(head).toBeLessThanOrEqual(34);
  const btn = await page.locator(".folder-open").first().evaluate((el) => el.getBoundingClientRect().height);
  expect(btn).toBeLessThanOrEqual(33);
});

test("Rail buttons have labels, subtle badges, and Settings sits above the account button", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "rail-label-article", feedId: "rail-label-feed", feedTitle: "Label Feed",
        title: "Label article", url: "https://example.test/label-article",
        guid: "rail-label-article", canonical: "https://example.test/label-article",
        summary: "", content: "<p>Label article.</p>", author: "",
        published: new Date().toISOString(), image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const stamp = Date.now();
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "rail-label-feed", url: "https://example.test/a.xml", title: "Label Feed", site: "https://example.test/", group: "", lastAttempt: stamp, lastSuccess: stamp },
    ]));
  });
  await page.reload();
  await expect(page.locator("#unreadCount")).toHaveText("1");
  // Every rail button carries a visible small label, in rail order.
  const labels = await page.locator(".side-rail .rail-btn .rail-label, .side-rail .rail-btn .rail-signin-label").allTextContents();
  expect(labels).toEqual(["Collapse", "All", "Unread", "Saved", "Queue", "Podcasts", "Snoozed", "Highlights", "Add feed", "Search", "Refresh", "Commands", "Activity", "Theme", "Settings", "Sign in"]);
  // Badges are quiet: muted panel background and muted text, not the accent.
  await expect(page.locator("#unreadCount")).toHaveCSS("background-color", "rgb(35, 39, 32)");
  await expect(page.locator("#unreadCount")).toHaveCSS("color", "rgb(162, 165, 151)");
  // The rail is 64px wide and the collapse toggle is a full-size rail button
  // with a real chevron icon, not the old cramped 34px text glyph.
  await expect(page.locator(".side-rail")).toHaveCSS("width", "64px");
  await expect(page.locator("#sideToggle")).toHaveCSS("width", "56px");
  await expect(page.locator("#sideToggle svg")).toBeVisible();
  await expect(page.locator("#sideToggle svg")).toHaveCSS("width", "24px");
  await expect(page.locator("#sideToggle svg")).toHaveCSS("height", "24px");
  await expect(page.locator("#sideToggle svg")).toHaveCSS("transform", "none");
  // The chevron animates when it flips: a transform transition is present.
  await expect(page.locator("#sideToggle svg")).toHaveCSS("transition-duration", "0.2s");
  // Sections: Theme and Settings sit at the base, Settings directly above the account button.
  const order = await page.locator(".side-rail > *").evaluateAll((els) => els.map((el) => el.id || el.className.split(" ")[0]));
  expect(order.slice(order.indexOf("rail-spacer"))).toEqual(["rail-spacer", "railTheme", "settings", "railSignIn"]);
  // The collapse toggle's label flips with the sidebar state, and so does its chevron.
  await page.locator("#sideToggle").click();
  await expect(page.locator("body")).toHaveClass(/sidebar-collapsed/);
  await expect(page.locator("#sideToggle .rail-label")).toHaveText("Expand");
  await expect(page.locator("#sideToggle svg")).toHaveCSS("transform", "matrix(-1, 0, 0, -1, 0, 0)");
  // Collapsed, the sidebar is exactly the 64px rail: no overflow from a stale
  // narrower grid column.
  const collapsedWidth = await page.locator("#sidebar").evaluate((el) => Math.round(el.getBoundingClientRect().width));
  expect(collapsedWidth).toBe(64);
  await page.locator("#sideToggle").click();
  await expect(page.locator("#sideToggle .rail-label")).toHaveText("Collapse");
});

test("OPML import preserves nested folders, url= feeds, and titles", async ({ page }) => {
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "example.test" && (url.pathname === "/feed.xml" || url.pathname === "/feed2.xml")) {
      const title = url.pathname === "/feed.xml" ? "Address Fixture" : "Second Fixture";
      await route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/rss+xml",
        body: `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title><link>https://example.test/</link><description>Fixture feed</description></channel></rss>`
      });
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#opmlFile").setInputFiles({
    name: "nested.opml",
    mimeType: "text/xml",
    buffer: Buffer.from('<?xml version="1.0"?><opml version="2.0"><body><outline text="Outer"><outline text="Inner"><outline text="Nested Feed" type="rss" xmlUrl="https://example.test/feed.xml"/></outline></outline><outline text="Url Variant" type="rss" url="https://example.test/feed2.xml"/></body></opml>')
  });
  await expect(page.locator("#opmlPreviewDialog")).toBeVisible();
  // Both feeds are found (xmlUrl= and the url= variant) and the nested
  // folder path is shown.
  await expect(page.locator("#opmlPreviewSummary")).toContainText("2 available feeds");
  await expect(page.locator("#opmlPreviewDetails")).toContainText("Outer / Inner");
  await page.locator("#opmlPreviewConfirm").click();
  // The nested feed keeps its full folder path and the OPML title (which
  // differs from the feed's own title) is kept as a custom title.
  await expect(page.locator("#feeds")).toContainText("Outer / Inner", { timeout: 15000 });
  await expect(page.locator("#feeds")).toContainText("Nested Feed");
  await expect(page.locator("#feeds")).toContainText("Url Variant");
  const feeds = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]"));
  const nested = feeds.find(f => f.url === "https://example.test/feed.xml");
  expect(nested.group).toBe("Outer / Inner");
  expect(nested.customTitle).toBe("Nested Feed");
  const variant = feeds.find(f => f.url === "https://example.test/feed2.xml");
  expect(variant.customTitle).toBe("Url Variant");
});

test("storage usage shows a per-category breakdown", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "storage-article", feedId: "storage-feed", feedTitle: "Storage Feed",
        title: "Storage article", url: "https://example.test/storage-article",
        guid: "storage-article", canonical: "https://example.test/storage-article",
        summary: "A body of text.", content: "<p>A body of text.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "storage-feed", url: "https://example.test/feed.xml", title: "Storage Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await page.locator("#settings").click();
  await expect(page.locator("#storageUsage")).toContainText("Approximate browser storage");
  await expect(page.locator("#storageUsage")).toContainText("Articles (approx.)");
  await expect(page.locator("#storageUsage")).toContainText("(1 articles)");
  await expect(page.locator("#storageUsage")).toContainText("Subscriptions & settings (approx.)");
  await expect(page.locator("#storageUsage")).toContainText("Other browser data");
});

test("TTS voice falls back to the default when the saved voice is unavailable", async ({ page }) => {
  // Headless Chrome has no speech voices, so speaking fails at once and
  // hides the bar. Stub the speech API with one voice so narration runs.
  // Narration stays in progress until stopped: a real paragraph takes
  // seconds to speak, and auto-finishing it in 10ms hides the bar (the
  // bar hides when narration ends) before the test's final Stop click,
  // so that click retried until the 30s test timeout.
  await page.addInitScript(() => {
    const voices = [{ name: "Test Voice", lang: "en-US" }];
    const synth = {
      getVoices: () => voices,
      speak: () => {},
      cancel: () => {}, pause: () => {}, resume: () => {},
      get speaking() { return false; },
      addEventListener: () => {}
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; }
    };
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "tts-article", feedId: "tts-feed", feedTitle: "TTS Feed",
        title: "TTS article", url: "https://example.test/tts-article",
        guid: "tts-article", canonical: "https://example.test/tts-article",
        summary: "A short paragraph to listen to.", content: "<p>A short paragraph to listen to.</p>", author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "tts-feed", url: "https://example.test/feed.xml", title: "TTS Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    // A saved voice that does not exist in this browser, plus a rate.
    const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
    settings.ttsVoice = "No Such Voice";
    settings.ttsRate = 1.5;
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("TTS article");
  await page.locator('[data-item="tts-article"]').click();
  await expect(page.locator("#reader h1")).toHaveText("TTS article");
  await page.locator('[data-reader="listen"]').click();
  // Listening starts despite the missing voice, the bar shows the
  // persisted rate, and the voice selector falls back to the default.
  await expect(page.locator("#ttsBar")).toBeVisible();
  await expect(page.locator("#ttsSpeed")).toHaveValue("1.5");
  await expect(page.locator("#ttsVoice")).toHaveValue("");
  await expect(page.locator("#ttsVoice option").first()).toHaveText("Default voice");
  // The stubbed voice is offered; choosing it persists its name.
  await expect(page.locator("#ttsVoice option").nth(1)).toHaveText("Test Voice (en-US)");
  await page.locator("#ttsVoice").selectOption("Test Voice");
  let settings = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}"));
  expect(settings.ttsVoice).toBe("Test Voice");
  expect(settings.ttsRate).toBe(1.5);
  await page.locator('[data-tts="stop"]').click();
});

test("TTS sleep timer stops listening at expiry and can be cancelled", async ({ page }) => {
  await page.addInitScript(() => {
    const voices = [{ name: "Test Voice", lang: "en-US" }];
    const synth = {
      getVoices: () => voices,
      speak: utterance => setTimeout(() => utterance.onend && utterance.onend(), 10),
      cancel: () => {}, pause: () => {}, resume: () => {},
      get speaking() { return false; },
      addEventListener: () => {}
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; }
    };
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    // A long article, so it does not finish on its own before the timer.
    const body = "<p>" + "A long paragraph to listen to. ".repeat(400) + "</p>";
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "sleep-article", feedId: "sleep-feed", feedTitle: "Sleep Feed",
        title: "Sleep article", url: "https://example.test/sleep-article",
        guid: "sleep-article", canonical: "https://example.test/sleep-article",
        summary: "A long article.", content: body, author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "sleep-feed", url: "https://example.test/feed.xml", title: "Sleep Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Sleep article");
  await page.locator('[data-item="sleep-article"]').click();
  await page.locator('[data-reader="listen"]').click();
  await expect(page.locator("#ttsBar")).toBeVisible();
  // A 5-minute timer shows its countdown; turning it off cancels it.
  await page.locator("#ttsSleep").selectOption("5");
  await expect(page.locator("#ttsSleepLeft")).toContainText("left");
  await page.locator("#ttsSleep").selectOption("0");
  await expect(page.locator("#ttsSleepLeft")).toHaveCount(0);
  // A ~1-second timer (set through the same select) stops listening at
  // expiry, and no timer is left running.
  await page.evaluate(() => {
    const sel = document.querySelector("#ttsSleep");
    const opt = document.createElement("option");
    opt.value = "0.02";
    opt.textContent = "test";
    sel.appendChild(opt);
    sel.value = "0.02";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.locator("#ttsSleepLeft")).toContainText("left");
  await expect(page.locator("#ttsBar")).toBeHidden({ timeout: 10000 });
  await expect(page.locator("#toast")).toContainText("Sleep timer finished");
  await expect(page.locator("#ttsSleepLeft")).toHaveCount(0);
});

test("TTS marks an article read only when narration reaches the end", async ({ page }) => {
  await page.addInitScript(() => {
    const voices = [{ name: "Test Voice", lang: "en-US" }];
    const synth = {
      getVoices: () => voices,
      speak: utterance => setTimeout(() => utterance.onend && utterance.onend(), 10),
      cancel: () => {}, pause: () => {}, resume: () => {},
      get speaking() { return false; },
      addEventListener: () => {}
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; }
    };
  });
  const seed = async (id, title, body, markRead) => {
    await page.evaluate(async ({ id, title, body, markRead }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("rss-reader-cache");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const now = new Date().toISOString();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("items", "readwrite");
        tx.objectStore("items").put({
          id, feedId: "mr-feed", feedTitle: "Mark Read Feed",
          title, url: "https://example.test/" + id,
          guid: id, canonical: "https://example.test/" + id,
          summary: "Short.", content: body, author: "",
          published: now, image: "", enclosure: "", read: false, readAt: null,
          saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
        });
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
        id: "mr-feed", url: "https://example.test/feed.xml", title: "Mark Read Feed",
        site: "https://example.test/", added: now, lastAttempt: Date.now(),
        lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
      }]));
      const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
      settings.ttsMarkRead = markRead;
      localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
      db.close();
    }, { id, title, body, markRead });
  };
  const readState = async id => page.evaluate(async id => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const item = await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readonly");
      const req = tx.objectStore("items").get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return !!item?.read;
  }, id);
  await page.goto("/");
  // Completion with the setting on marks the article read. Opening it
  // marks it read first, so mark it unread, then listen to the end.
  await seed("mr-short", "Short listen", "<p>A short paragraph to listen to.</p>", true);
  await page.reload();
  await page.locator('[data-item="mr-short"]').click();
  await page.locator('[data-reader="read"]').click();
  await expect.poll(() => readState("mr-short")).toBe(false);
  await page.locator('[data-reader="listen"]').click();
  await expect(page.locator("#toast")).toContainText("Finished reading.", { timeout: 10000 });
  await expect.poll(() => readState("mr-short")).toBe(true);
  // Stopping early leaves it unread, even with the setting on.
  await seed("mr-long", "Long listen", "<p>" + "A long paragraph to listen to. ".repeat(400) + "</p>", true);
  await page.reload();
  await page.locator('[data-item="mr-long"]').click();
  await page.locator('[data-reader="read"]').click();
  await page.locator('[data-reader="listen"]').click();
  await expect(page.locator("#ttsBar")).toBeVisible();
  await page.locator('[data-tts="pause"]').click();
  await page.locator('[data-tts="stop"]').click();
  await expect.poll(() => readState("mr-long")).toBe(false);
  // With the setting off, finishing leaves it unread.
  await seed("mr-off", "Off listen", "<p>A short paragraph to listen to.</p>", false);
  await page.reload();
  await page.locator('[data-item="mr-off"]').click();
  await page.locator('[data-reader="read"]').click();
  await page.locator('[data-reader="listen"]').click();
  await expect(page.locator("#toast")).toContainText("Finished reading.", { timeout: 10000 });
  await expect.poll(() => readState("mr-off")).toBe(false);
});

test("Backup reminder shows when overdue, snoozes, and never touches the backup date", async ({ page }) => {
  const DAY = 86400000;
  const setState = async (daysAgo, snoozedUntil) => {
    await page.evaluate(({ daysAgo, snoozedUntil, DAY }) => {
      const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
      settings.backupReminderDays = 7;
      localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
      if (daysAgo == null) localStorage.removeItem("rss-reader.lastBackupExport.v1");
      else localStorage.setItem("rss-reader.lastBackupExport.v1", new Date(Date.now() - daysAgo * DAY).toISOString());
      localStorage.setItem("rss-reader.backupReminder.v1", JSON.stringify({ snoozedUntil: snoozedUntil || 0 }));
    }, { daysAgo, snoozedUntil, DAY });
  };
  const lastBackup = () => page.evaluate(() => localStorage.getItem("rss-reader.lastBackupExport.v1"));
  await page.goto("/");
  // Overdue (10 days, interval 7) shows the banner with the day count.
  await setState(10, 0);
  await page.reload();
  await expect(page.locator("#backupReminder")).toBeVisible();
  await expect(page.locator("#backupReminder")).toContainText("10 days since your last complete backup");
  const before = await lastBackup();
  // "Remind me later" hides it, persists the snooze, and leaves the
  // backup date alone.
  await page.locator('[data-backup-reminder="later"]').click();
  await expect(page.locator("#backupReminder")).toHaveCount(0);
  expect(await lastBackup()).toBe(before);
  const snoozedUntil = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.backupReminder.v1") || "{}").snoozedUntil || 0);
  expect(snoozedUntil).toBeGreaterThan(Date.now());
  // It stays hidden across a reload while snoozed.
  await page.reload();
  await expect(page.locator("#backupReminder")).toHaveCount(0);
  // A fresh backup is not due, so no banner.
  await setState(0, 0);
  await page.reload();
  await expect(page.locator("#backupReminder")).toHaveCount(0);
  // Overdue again: dismissing also hides it without touching the date.
  await setState(10, 0);
  await page.reload();
  await expect(page.locator("#backupReminder")).toBeVisible();
  const before2 = await lastBackup();
  await page.locator('[data-backup-reminder="dismiss"]').click();
  await expect(page.locator("#backupReminder")).toHaveCount(0);
  expect(await lastBackup()).toBe(before2);
  // No backup at all is due when the reminder is on.
  await setState(null, 0);
  await page.reload();
  await expect(page.locator("#backupReminder")).toContainText("not exported a complete backup yet");
});

test("Language detection shows the language and filters the list", async ({ page }) => {
  const enBody = "<p>The government announced that the prices will fall for families and the time will be good for the people in the country and the economy will grow.</p>";
  const esBody = "<p>El gobierno anunció que los precios bajarán para las familias y que el tiempo será bueno para la gente en el país y que la economía crecerá.</p>";
  await page.goto("/");
  await page.evaluate(async ({ enBody, esBody }) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    const seed = (id, title, body) => new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id, feedId: "lang-feed", feedTitle: "Language Feed",
        title, url: "https://example.test/" + id,
        guid: id, canonical: "https://example.test/" + id,
        summary: "Short.", content: body, author: "",
        published: now, image: "", enclosure: "", read: false, readAt: null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    await seed("lang-en", "English article", enBody);
    await seed("lang-es", "Artículo en español", esBody);
    await seed("lang-short", "Hi", "<p>Hi.</p>");
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "lang-feed", url: "https://example.test/feed.xml", title: "Language Feed",
      site: "https://example.test/", added: now, lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    db.close();
  }, { enBody, esBody });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("English article");
  // The reader shows the detected language when confident.
  await page.locator('[data-item="lang-en"]').click();
  await expect(page.locator(".byline")).toContainText("Language: English");
  await page.locator('[data-item="lang-es"]').click();
  await expect(page.locator(".byline")).toContainText("Language: Spanish");
  // A very short article shows no language (unknown, handled conservatively).
  await page.locator('[data-item="lang-short"]').click();
  await expect(page.locator(".byline")).not.toContainText("Language:");
  // The language filter narrows the list to that language only.
  await page.locator("#langFilter").selectOption("es");
  await expect(page.locator("#articleList")).toContainText("Artículo en español");
  await expect(page.locator("#articleList")).not.toContainText("English article");
  await page.locator("#langFilter").selectOption("all");
  await expect(page.locator("#articleList")).toContainText("English article");
});

test("Reading goal shows today's progress, does not double-count, and resets", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date();
    // readAt must be "today" for the goal to count it. One hour ago crosses
    // midnight when the test runs in the first hour after midnight, so seed
    // readAt at the current instant (always today, never in the future).
    const today = new Date(now.getTime() - 3600000); // 1 hour ago, for published
    const seed = (id, title, readAt) => new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id, feedId: "goal-feed", feedTitle: "Goal Feed",
        title, url: "https://example.test/" + id,
        guid: id, canonical: "https://example.test/" + id,
        summary: "Short.", content: "<p>A short article.</p>", author: "",
        published: today.toISOString(), image: "", enclosure: "",
        read: !!readAt, readAt: readAt ? readAt.getTime() : null,
        saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: []
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    await seed("goal-a", "Goal article one", now);
    await seed("goal-b", "Goal article two", now);
    await seed("goal-c", "Goal article unread", null);
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([{
      id: "goal-feed", url: "https://example.test/feed.xml", title: "Goal Feed",
      site: "https://example.test/", added: today.toISOString(), lastAttempt: Date.now(),
      lastSuccess: Date.now(), error: "", via: "direct", wpRoot: "", group: ""
    }]));
    const settings = JSON.parse(localStorage.getItem("rss-reader.settings.v1") || "{}");
    settings.goalType = "articles";
    settings.goalTarget = 2;
    settings.goalResetAt = 0;
    localStorage.setItem("rss-reader.settings.v1", JSON.stringify(settings));
    db.close();
  });
  await page.reload();
  await expect(page.locator("#goalProgress")).toBeVisible();
  await expect(page.locator("#goalProgress")).toContainText("Today: 2 of 2 articles");
  await expect(page.locator("#goalProgress")).toContainText("Goal reached");
  // Reopening an article that is already read does not inflate the count.
  await page.locator('[data-item="goal-a"]').click();
  await expect(page.locator("#goalProgress")).toContainText("Today: 2 of 2 articles");
  // Resetting today's progress zeroes it without changing read state.
  await page.locator("#settings").click();
  await page.locator("#goalResetBtn").click();
  await expect(page.locator("#toast")).toContainText("progress was reset");
  await page.locator("#settingsDialog .x").click();
  await expect(page.locator("#goalProgress")).toContainText("Today: 0 of 2 articles");
  await expect(page.locator("#goalProgress")).not.toContainText("Goal reached");
  // Turning the goal off hides the progress line.
  await page.locator("#settings").click();
  await page.locator("#goalTypeSelect").selectOption("off");
  await page.locator("#saveSettings").click();
  await expect(page.locator("#goalProgress")).toBeHidden();
});

test("Mobile sidebar scrolls as a whole (feed list is not a nested scroller)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const feeds = Array.from({ length: 20 }, (_, i) => ({
      id: "mfeed-" + i, url: "https://example.test/feed" + i + ".xml",
      title: "Mobile Feed " + (i + 1), site: "https://example.test/",
      added: now, lastAttempt: Date.now(), lastSuccess: Date.now(),
      error: "", via: "direct", wpRoot: "", group: ""
    }));
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
  });
  await page.reload();
  // Open the mobile drawer.
  await page.locator("#menu").click();
  await expect(page.locator("#sidebar.open")).toBeVisible();
  // The feeds panel is the scroll container: its content is taller
  // than the viewport, so it scrolls (the rail stays pinned).
  const panel = page.locator(".side-panel");
  const scrollable = await panel.evaluate(el => el.scrollHeight > el.clientHeight);
  expect(scrollable).toBe(true);
  // Scrolling the panel actually moves it.
  await panel.evaluate(el => { el.scrollTop = 200; });
  expect(await panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  // The feed list is not a nested scroller on mobile: it has no
  // overflow of its own (its height fits its content).
  const feeds = page.locator("#feeds");
  const feedsNested = await feeds.evaluate(el => {
    const cs = getComputedStyle(el);
    return cs.overflowY !== "visible" && el.scrollHeight > el.clientHeight;
  });
  expect(feedsNested).toBe(false);
});

test("Mobile sidebar last feed is not cut off by the bottom navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const feeds = Array.from({ length: 20 }, (_, i) => ({
      id: "mfeed-" + i, url: "https://example.test/feed" + i + ".xml",
      title: "Mobile Feed " + (i + 1), site: "https://example.test/",
      added: now, lastAttempt: Date.now(), lastSuccess: Date.now(),
      error: "", via: "direct", wpRoot: "", group: ""
    }));
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
  });
  await page.reload();
  await page.locator("#menu").click();
  await expect(page.locator("#sidebar.open")).toBeVisible();
  const panel = page.locator(".side-panel");
  // Scroll the panel to the very bottom.
  await panel.evaluate(el => { el.scrollTop = el.scrollHeight; });
  // The last feed row must sit fully above the bottom navigation bar.
  const boxes = await page.evaluate(() => {
    const rows = document.querySelectorAll("#feeds .feed-row");
    const last = rows[rows.length - 1].getBoundingClientRect();
    const nav = document.querySelector("#mobileNavigation").getBoundingClientRect();
    return { lastBottom: last.bottom, navTop: nav.top, lastTitle: rows[rows.length - 1].textContent.trim() };
  });
  expect(boxes.lastTitle).toContain("Mobile Feed 20");
  expect(boxes.lastBottom).toBeLessThanOrEqual(boxes.navTop);
});

test("Account sign-in with Google and email, and sign-out", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  // The account section leads with one big Google button and an email link.
  await expect(page.locator("#authGoogleBtn")).toHaveClass(/primary/);
  await expect(page.locator("#authGoogleBtn")).toHaveText("Sign in with Google");
  await expect(page.locator("#authEmailBtn")).toHaveClass(/linklike/);
  await page.locator("#settingsDialog .x").click();
  // Block the real Firebase SDK so the stub below is the only firebase.
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(() => {
    let user = null;
    const listeners = [];
    const fire = (u) => { user = u; listeners.forEach(cb => cb(user)); };
    const authObj = {
      get currentUser() { return user; },
      onAuthStateChanged(cb) { listeners.push(cb); cb(user); return () => {}; },
      signInWithPopup() { fire({ uid: "u1", email: "test@example.com", displayName: "Test User" }); return Promise.resolve({ user }); },
      signInWithEmailAndPassword(email) { fire({ uid: "u2", email, displayName: null }); return Promise.resolve({ user }); },
      createUserWithEmailAndPassword(email) { fire({ uid: "u3", email, displayName: null }); return Promise.resolve({ user }); },
      signOut() { fire(null); return Promise.resolve(); },
    };
    function GoogleAuthProvider() {}
    function EmailAuthProvider() {}
    window.firebase = {
      apps: [],
      initializeApp() { const app = {}; window.firebase.apps.push(app); return app; },
      app() { return window.firebase.apps[0]; },
      auth: Object.assign(() => authObj, { GoogleAuthProvider, EmailAuthProvider }),
      firestore: () => ({}),
    };
  });
  await page.goto("/");
  await page.locator("#settings").click();
  await expect(page.locator("#authStatus")).toContainText("Not signed in");
  // Google sign-in
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as test@example.com");
  // Sign out asks for confirmation first.
  await page.locator("#authSignOutBtn").click();
  await expect(page.locator("#signOutDialog")).toBeVisible();
  await expect(page.locator("#signOutText")).toContainText("not backed up");
  await page.locator("#signOutConfirm").click();
  await expect(page.locator("#authStatus")).toContainText("Not signed in");
  // Email sign-in via the dialog
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("secret123");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await expect(page.locator("#authDialog")).toBeHidden();
});

const FIREBASE_STUB = () => {
  let user = null;
  const listeners = [];
  const calls = [];
  window.__authCalls = calls;
  const fire = (u) => { user = u; listeners.forEach(cb => cb(user)); };
  // A stub Auth user with the account-management methods (#352). The
  // password the test signs in with is "correct-password"; reauth with
  // anything else fails, the way a wrong current password does.
  const makeUser = (uid, email, providerId) => ({
    uid, email, displayName: null,
    providerData: [{ providerId, email }],
    delete: async () => { fire(null); },
    updateEmail: async (newEmail) => { calls.push({ method: "updateEmail", email: newEmail }); user.email = newEmail; fire(user); },
    // verifyBeforeUpdateEmail sends the verification link to the new
    // address; the email itself only changes after the link is clicked,
    // so the stub leaves user.email alone (mirrors real Firebase).
    verifyBeforeUpdateEmail: async (newEmail, settings) => { calls.push({ method: "verifyBeforeUpdateEmail", email: newEmail, settings }); },
    updatePassword: async (newPassword) => { calls.push({ method: "updatePassword", password: newPassword }); user._password = newPassword; },
    sendEmailVerification: async () => { calls.push({ method: "sendEmailVerification", email: user.email }); },
    reauthenticateWithCredential: async (cred) => {
      calls.push({ method: "reauthenticateWithCredential", email: cred.email, password: cred.password });
      if (cred.password !== "correct-password") { const e = new Error("The password is invalid."); e.code = "auth/wrong-password"; throw e; }
    },
    reauthenticateWithPopup: async () => { calls.push({ method: "reauthenticateWithPopup" }); },
  });
  const authObj = {
    get currentUser() { return user; },
    onAuthStateChanged(cb) { listeners.push(cb); cb(user); return () => {}; },
    signInWithPopup() { fire(makeUser("u1", "test@example.com", "google.com")); return Promise.resolve({ user }); },
    signInWithEmailAndPassword(email, password) { calls.push({ method: "signInWithEmailAndPassword", email }); fire(makeUser("u2", email, "password")); user._password = password; return Promise.resolve({ user }); },
    createUserWithEmailAndPassword(email) { calls.push({ method: "createUserWithEmailAndPassword", email }); fire(makeUser("u3", email, "password")); return Promise.resolve({ user }); },
    signOut() { fire(null); return Promise.resolve(); },
    sendPasswordResetEmail: async (email) => { calls.push({ method: "sendPasswordResetEmail", email }); },
    checkActionCode: async (code) => { calls.push({ method: "checkActionCode", code }); return { data: { email: "new@example.com", previousEmail: user ? user.email : null } }; },
    applyActionCode: async (code) => {
      calls.push({ method: "applyActionCode", code });
      if (user) { user.email = "new@example.com"; fire(user); }
    },
  };
  function GoogleAuthProvider() {}
  function EmailAuthProvider() {}
  EmailAuthProvider.credential = (email, password) => ({ email, password });
  const store = new Map();
  const collListeners = new Map();
  const docListeners = new Map();
  function docSnap(path) {
    const data = store.get(path);
    return { exists: data !== undefined, id: path.split("/").pop(), data: () => (data === undefined ? null : data) };
  }
  function collSnap(collPath, changedPath, changeType) {
    const docs = [];
    for (const [k, v] of store) {
      if (k.startsWith(collPath + "/") && !k.slice(collPath.length + 1).includes("/")) docs.push({ id: k.split("/").pop(), data: () => v });
    }
    return {
      docs,
      forEach: (fn) => docs.forEach(fn),
      docChanges: () => changedPath
        ? [{ type: changeType, doc: { id: changedPath.split("/").pop(), data: () => store.get(changedPath) } }]
        : docs.map(d => ({ type: "added", doc: d })),
    };
  }
  function notifyDoc(path, changeType) {
    const cbs = docListeners.get(path);
    if (cbs) cbs.forEach(cb => cb(docSnap(path)));
    const collPath = path.slice(0, path.lastIndexOf("/"));
    const ccbs = collListeners.get(collPath);
    if (ccbs) ccbs.forEach(cb => cb(collSnap(collPath, path, changeType || "modified")));
  }
  function docRef(path) {
    return {
      collection: (sub) => collRef(path + "/" + sub),
      get: async () => docSnap(path),
      set: async (data) => { const isNew = !store.has(path); store.set(path, data); notifyDoc(path, isNew ? "added" : "modified"); },
      delete: async () => { store.delete(path); notifyDoc(path, "removed"); },
      onSnapshot: (cb) => {
        if (!docListeners.has(path)) docListeners.set(path, new Set());
        docListeners.get(path).add(cb);
        cb(docSnap(path));
        return () => docListeners.get(path).delete(cb);
      },
    };
  }
  function collRef(path) {
    return {
      doc: (id) => docRef(path + "/" + id),
      get: async () => collSnap(path),
      onSnapshot: (cb) => {
        if (!collListeners.has(path)) collListeners.set(path, new Set());
        collListeners.get(path).add(cb);
        cb(collSnap(path));
        return () => collListeners.get(path).delete(cb);
      },
    };
  }
  window.firebase = {
    apps: [],
    initializeApp() { const app = {}; window.firebase.apps.push(app); return app; },
    app() { return window.firebase.apps[0]; },
    auth: Object.assign(() => authObj, { GoogleAuthProvider, EmailAuthProvider }),
    firestore: () => ({ collection: (path) => collRef(path) }),
  };
  window.__cloud = {
    set: (path, data) => { const isNew = !store.has(path); store.set(path, data); notifyDoc(path, isNew ? "added" : "modified"); },
    delete: (path) => { store.delete(path); notifyDoc(path, "removed"); },
    get: (path) => store.get(path) || null,
    docs: (collPath) => {
      const out = [];
      for (const [k, v] of store) if (k.startsWith(collPath + "/") && !k.slice(collPath.length + 1).includes("/")) out.push({ id: k.split("/").pop(), data: v });
      return out;
    },
  };
};

test("Account: change email re-authenticates, updates, and sends verification", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await expect(page.locator("#authChangeEmailBtn")).toBeVisible();
  await expect(page.locator("#authChangePasswordBtn")).toBeVisible();
  await expect(page.locator("#authPasswordNote")).toBeHidden();
  // A wrong current password is refused and the dialog stays open.
  await page.locator("#authChangeEmailBtn").click();
  await expect(page.locator("#changeEmailDialog")).toBeVisible();
  await expect(page.locator("#changeEmailCurrent")).toContainText("reader@example.com");
  await page.locator("#changeEmailNew").fill("new@example.com");
  await page.locator("#changeEmailPassword").fill("wrong-password");
  await page.locator("#changeEmailSave").click();
  await expect(page.locator("#changeEmailError")).toContainText("incorrect");
  await expect(page.locator("#changeEmailDialog")).toBeVisible();
  // The right password sends a verification link to the new address.
  // The email itself stays on the old address until the link is clicked,
  // and the stale wrong-password error is cleared (#355).
  await page.locator("#changeEmailPassword").fill("correct-password");
  await page.locator("#changeEmailSave").click();
  await expect(page.locator("#changeEmailDialog")).toBeHidden();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await expect(page.locator("#toast")).toContainText("A verification email was sent to new@example.com");
  await expect(page.locator("#changeEmailError")).toHaveText("");
  const calls = await page.evaluate(() => window.__authCalls);
  expect(calls).toContainEqual(expect.objectContaining({ method: "reauthenticateWithCredential", password: "correct-password" }));
  expect(calls).toContainEqual(expect.objectContaining({ method: "verifyBeforeUpdateEmail", email: "new@example.com", settings: expect.objectContaining({ handleCodeInApp: false, url: expect.stringContaining("emailChanged=1&email=new%40example.com") }) }));
  expect(calls).not.toContainEqual(expect.objectContaining({ method: "updateEmail" }));
});

test("Account: returning from the email-change link signs in with the new address", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/?emailChanged=1&email=new%40example.com");
  // The app says the email changed, prefills the sign-in form with the
  // new address, and takes the params out of the URL.
  await expect(page.locator("#toast")).toContainText("Your email is now new@example.com. Please sign in with it.");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await expect(page.locator("#authEmail")).toHaveValue("new@example.com");
  expect(page.url()).not.toContain("emailChanged");
});

test("Account: change password re-authenticates and updates", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await page.locator("#authChangePasswordBtn").click();
  await expect(page.locator("#changePasswordDialog")).toBeVisible();
  // A mismatched confirmation is refused.
  await page.locator("#changePasswordCurrent").fill("correct-password");
  await page.locator("#changePasswordNew").fill("newpass123");
  await page.locator("#changePasswordConfirm").fill("different");
  await page.locator("#changePasswordSave").click();
  await expect(page.locator("#changePasswordError")).toContainText("do not match");
  await expect(page.locator("#changePasswordDialog")).toBeVisible();
  // A matching confirmation changes the password.
  await page.locator("#changePasswordConfirm").fill("newpass123");
  await page.locator("#changePasswordSave").click();
  await expect(page.locator("#changePasswordDialog")).toBeHidden();
  await expect(page.locator("#toast")).toContainText("Password changed.");
  await expect(page.locator("#changePasswordError")).toHaveText("");
  const calls = await page.evaluate(() => window.__authCalls);
  expect(calls).toContainEqual(expect.objectContaining({ method: "updatePassword", password: "newpass123" }));
});

test("Account: Enter in the change-password dialog submits it (#384)", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await page.locator("#authChangePasswordBtn").click();
  await expect(page.locator("#changePasswordDialog")).toBeVisible();
  await page.locator("#changePasswordCurrent").fill("correct-password");
  await page.locator("#changePasswordNew").fill("newpass123");
  await page.locator("#changePasswordConfirm").fill("newpass123");
  await page.locator("#changePasswordConfirm").press("Enter");
  await expect(page.locator("#changePasswordDialog")).toBeHidden();
  await expect(page.locator("#toast")).toContainText("Password changed.");
  const calls = await page.evaluate(() => window.__authCalls);
  expect(calls).toContainEqual(expect.objectContaining({ method: "updatePassword", password: "newpass123" }));
});

test("Account: forgot password sends a reset email", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authForgotBtn").click();
  await expect(page.locator("#toast")).toContainText("Password reset email sent to reader@example.com");
  const calls = await page.evaluate(() => window.__authCalls);
  expect(calls).toContainEqual(expect.objectContaining({ method: "sendPasswordResetEmail", email: "reader@example.com" }));
});

test("Account: a Google account has no password to change", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as test@example.com");
  await expect(page.locator("#authChangeEmailBtn")).toBeVisible();
  await expect(page.locator("#authChangePasswordBtn")).toBeHidden();
  await expect(page.locator("#authPasswordNote")).toBeVisible();
  await expect(page.locator("#authPasswordNote")).toContainText("signed in with Google");
  // The change-email dialog offers Google re-auth instead of a password.
  await page.locator("#authChangeEmailBtn").click();
  await expect(page.locator("#changeEmailDialog")).toBeVisible();
  await expect(page.locator("#changeEmailPasswordWrap")).toBeHidden();
  await expect(page.locator("#changeEmailGoogleNote")).toBeVisible();
  await page.locator("#changeEmailNew").fill("google-new@example.com");
  await page.locator("#changeEmailSave").click();
  await expect(page.locator("#changeEmailDialog")).toBeHidden();
  await expect(page.locator("#authStatus")).toContainText("Signed in as test@example.com");
  await expect(page.locator("#toast")).toContainText("A verification email was sent to google-new@example.com");
  const calls = await page.evaluate(() => window.__authCalls);
  expect(calls).toContainEqual(expect.objectContaining({ method: "reauthenticateWithPopup" }));
  expect(calls).toContainEqual(expect.objectContaining({ method: "verifyBeforeUpdateEmail", email: "google-new@example.com" }));
});

test("Account: change email dialog fits a phone screen", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  // On a phone the Settings button lives in the sidebar drawer.
  await page.locator("#menu").click();
  await expect(page.locator("#sidebar")).toHaveClass(/open/);
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await page.locator("#authChangeEmailBtn").click();
  const dialog = page.locator("#changeEmailDialog");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box.width).toBeLessThanOrEqual(390);
  expect(box.x).toBeGreaterThanOrEqual(0);
  // The inputs do not trigger iOS zoom: font-size 16px.
  const fontSize = await page.locator("#changeEmailNew").evaluate(el => getComputedStyle(el).fontSize);
  expect(fontSize).toBe("16px");
  // The actions stack full-width on a phone.
  const saveBox = await page.locator("#changeEmailSave").boundingBox();
  const cancelBox = await page.locator("#changeEmailCancel").boundingBox();
  expect(saveBox.y).toBeGreaterThan(cancelBox.y);
  await context.close();
});

test("Account: Enter in the sign-in dialog signs in instead of closing it (#357)", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authPassword").press("Enter");
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await expect(page.locator("#authDialog")).toBeHidden();
});

test("Account: double-clicking Sign in fires only one sign-in request (#358)", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.evaluate(() => { document.querySelector("#authSignIn").click(); document.querySelector("#authSignIn").click(); });
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  const calls = await page.evaluate(() => window.__authCalls);
  expect(calls.filter(c => c.method === "signInWithEmailAndPassword").length).toBe(1);
});

test("Account: deleting re-authenticates first, so a stale sign-in cannot half-delete (#360)", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  await page.evaluate(() => window.__cloud.set("users/u2/feeds/feed-x", { id: "feed-x", url: "https://example.com/x.xml", title: "X" }));
  // Arm, then confirm: the delete dialog asks for the current password.
  await page.locator("#authDeleteBtn").click();
  await expect(page.locator("#authDeleteBtn")).toHaveText("Sure? This deletes your cloud data.");
  await page.locator("#authDeleteBtn").click();
  await expect(page.locator("#deleteAccountDialog")).toBeVisible();
  await expect(page.locator("#deleteAccountPasswordWrap")).toBeVisible();
  // A wrong password is refused and nothing is deleted.
  await page.locator("#deleteAccountPassword").fill("wrong-password");
  await page.locator("#deleteAccountConfirm").click();
  await expect(page.locator("#deleteAccountError")).toContainText("incorrect");
  await expect(page.locator("#deleteAccountDialog")).toBeVisible();
  expect(await page.evaluate(() => window.__cloud.get("users/u2/feeds/feed-x"))).not.toBeNull();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  // The right password deletes the cloud data and the account.
  await page.locator("#deleteAccountPassword").fill("correct-password");
  await page.locator("#deleteAccountConfirm").click();
  await expect(page.locator("#deleteAccountDialog")).toBeHidden();
  await expect(page.locator("#authStatus")).toContainText("Not signed in.");
  await expect(page.locator("#toast")).toContainText("Your account and cloud data were deleted.");
  expect(await page.evaluate(() => window.__cloud.get("users/u2/feeds/feed-x"))).toBeNull();
});

test("Account: the Delete button does not stay armed across sign-out and sign-in (#362)", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  // Arm the button, then sign out and back in.
  await page.locator("#authDeleteBtn").click();
  await expect(page.locator("#authDeleteBtn")).toHaveText("Sure? This deletes your cloud data.");
  await page.locator("#settingsDialog").evaluate(el => el.close());
  await page.locator("#railSignIn").click();
  await expect(page.locator("#signOutDialog")).toBeVisible();
  await page.locator("#signOutConfirm").click();
  await expect(page.locator("#authStatus")).toContainText("Not signed in.");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authPassword").fill("correct-password");
  await page.locator("#authSignIn").click();
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
  // The button is disarmed: one click arms it instead of deleting.
  await expect(page.locator("#authDeleteBtn")).toHaveText("Delete account & cloud data");
  await page.locator("#authDeleteBtn").click();
  await expect(page.locator("#authDeleteBtn")).toHaveText("Sure? This deletes your cloud data.");
  await expect(page.locator("#authStatus")).toContainText("Signed in as reader@example.com");
});

test("Account: forgot password closes the sign-in dialog on success (#364)", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authEmailBtn").click();
  await page.locator("#authEmail").fill("reader@example.com");
  await page.locator("#authForgotBtn").click();
  await expect(page.locator("#authDialog")).toBeHidden();
  await expect(page.locator("#toast")).toContainText("Password reset email sent to reader@example.com");
});

test("OPML preview counts unloadable addresses as invalid, not available (#365)", async ({ page }) => {
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#opmlFile").setInputFiles({
    name: "mixed.opml",
    mimeType: "text/xml",
    buffer: Buffer.from('<?xml version="1.0"?><opml version="2.0"><body><outline text="Good" type="rss" xmlUrl="https://good.example/feed.xml"/><outline text="Not a URL" type="rss" xmlUrl="not a url"/><outline text="FTP" type="rss" xmlUrl="ftp://example.com/feed.xml"/></body></opml>')
  });
  await expect(page.locator("#opmlPreviewDialog")).toBeVisible();
  await expect(page.locator("#opmlPreviewSummary")).toContainText("1 available feed");
  await expect(page.locator("#opmlPreviewSummary")).toContainText("2 invalid URLs");
  await page.locator("#opmlPreviewCancel").click();
});

test("Sync: sign-in offers migration, upload sends feeds to the cloud, remote feed is pulled in", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    const feeds = [
      { id: "feed-a", url: "https://example.com/a.xml", title: "Feed A", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
      { id: "feed-b", url: "https://example.com/b.xml", title: "Feed B", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ];
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
    localStorage.setItem("rss-reader.folders.v1", JSON.stringify(["Tech"]));
  });
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await expect(page.locator("#syncPreview")).toContainText("This device: 2 feeds, 1 folder. Cloud: 0 feeds, 0 folders.");
  await page.locator("#syncUpload").click();
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/feeds").length)).toBe(2);
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
  // A feed added to the cloud from another device is pulled into the list.
  await page.evaluate(() => window.__cloud.set("users/u1/feeds/feed-remote", {
    id: "feed-remote", url: "https://example.com/remote.xml", title: "Feed Remote", site: "https://example.com",
    added: "2026-01-02T00:00:00.000Z", group: "", via: "feed", updatedAt: Date.now(),
  }));
  await expect(page.locator("#feeds")).toContainText("Feed Remote");
});

test("Sync: once set up, signing in does not re-show the migration dialog", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    const feeds = [
      { id: "feed-a", url: "https://example.com/a.xml", title: "Feed A", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ];
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
    // Sync was already set up for this account on this device (as if a
    // previous session chose a migration direction).
    localStorage.setItem("rss-reader.syncEnabled.v1", "u1");
  });
  await page.goto("/");
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  // No migration dialog: sync resumes silently.
  await expect(page.locator("#syncDialog")).toBeHidden();
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
});

test("Sign-out from the rail clears the local profile", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify([
      { id: "seed-feed", url: "https://example.test/feed.xml", title: "Seed Feed", site: "https://example.test/", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ]));
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      tx.objectStore("items").put({
        id: "seed-feed|a1", feedId: "seed-feed", feedTitle: "Seed Feed",
        title: "Seed article", url: "https://example.test/a1", guid: "a1",
        canonical: "https://example.test/a1", summary: "S.", content: "<p>Seed.</p>",
        author: "", published: new Date().toISOString(), image: "", enclosure: "",
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0,
        snoozedUntil: null, tags: [],
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#feeds")).toContainText("Seed Feed");
  // Sign in. The migration dialog appears (local has a feed, the cloud
  // does not); decline it, so sync stays off and there is no cloud copy.
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await page.locator("#syncCancel").click();
  await page.locator("#settingsDialog .x").click();
  // The rail button at the base of the sidebar now offers sign-out.
  await expect(page.locator("#railSignIn .rail-signin-label")).toHaveText("Sign out");
  await expect(page.locator("#railSignIn")).toHaveAttribute("aria-label", "Sign out");
  // Signing out warns the feeds are not backed up, then clears the
  // profile from this device.
  await page.locator("#railSignIn").click();
  await expect(page.locator("#signOutDialog")).toBeVisible();
  await expect(page.locator("#signOutText")).toContainText("not backed up");
  await page.locator("#signOutConfirm").click();
  await expect(page.locator("#toast")).toContainText("Signed out");
  await expect(page.locator("#railSignIn .rail-signin-label")).toHaveText("Sign in");
  await expect(page.locator("#feeds")).not.toContainText("Seed Feed");
  const feeds = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "null"));
  expect(feeds).toBeNull();
  const itemCount = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("rss-reader-cache");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const count = await new Promise((resolve, reject) => {
      const req = db.transaction("items", "readonly").objectStore("items").count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return count;
  });
  expect(itemCount).toBe(0);
});

test("Sign-out with sync set up keeps the cloud copy", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    // Sync was already set up for this account on this device.
    localStorage.setItem("rss-reader.syncEnabled.v1", "u1");
  });
  await page.goto("/");
  // A feed already in the cloud, as if another device had uploaded it.
  await page.evaluate(() => window.__cloud.set("users/u1/feeds/cloud-feed", {
    id: "cloud-feed", url: "https://example.com/cloud.xml", title: "Cloud Feed",
    site: "https://example.com", added: "2026-01-02T00:00:00.000Z", group: "",
    via: "feed", updatedAt: Date.now(),
  }));
  // Sign in: sync resumes silently and the cloud feed is pulled in.
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
  await expect(page.locator("#feeds")).toContainText("Cloud Feed");
  await page.locator("#settingsDialog .x").click();
  // Signing out says the profile is backed up, and the local clear must
  // not push deletions to the cloud.
  await page.locator("#railSignIn").click();
  await expect(page.locator("#signOutDialog")).toBeVisible();
  await expect(page.locator("#signOutText")).toContainText("backed up to your account");
  await page.locator("#signOutConfirm").click();
  await expect(page.locator("#toast")).toContainText("Signed out");
  await expect(page.locator("#feeds")).not.toContainText("Cloud Feed");
  const feeds = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "null"));
  expect(feeds).toBeNull();
  const cloudFeeds = await page.evaluate(() => window.__cloud.docs("users/u1/feeds").length);
  expect(cloudFeeds).toBe(1);
});

test("Sync: download brings cloud feeds onto an empty device", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.goto("/");
  await page.evaluate(() => {
    window.__cloud.set("users/u1/feeds/feed-c", {
      id: "feed-c", url: "https://example.com/c.xml", title: "Feed C", site: "https://example.com",
      added: "2026-01-02T00:00:00.000Z", group: "", via: "feed", updatedAt: Date.now(),
    });
    window.__cloud.set("users/u1/folders/main", { names: ["News"], updatedAt: Date.now() });
  });
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await expect(page.locator("#syncPreview")).toContainText("Cloud: 1 feed, 1 folder.");
  await page.locator("#syncDownload").click();
  await expect(page.locator("#feeds")).toContainText("Feed C");
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
});

test("Sync: marking an article read and saved pushes to the cloud; a remote read marks it read", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    const feeds = [
      { id: "feed-a", url: "https://example.com/a.xml", title: "Feed A", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ];
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
  });
  await page.goto("/");
  // Seed two articles into IndexedDB, then reload once so the app loads them.
  // (The stubbed sign-in does not persist across a reload, so all seeding
  // happens before signing in.)
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("rss-reader-cache");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction("items", "readwrite");
    const store = tx.objectStore("items");
    for (const n of [1, 2]) {
      store.put({
        id: "feed-a|https://example.com/article-" + n, feedId: "feed-a", feedTitle: "Feed A",
        title: "Article " + (n === 1 ? "One" : "Two"), url: "https://example.com/article-" + n, guid: "https://example.com/article-" + n,
        canonical: "https://example.com/article-" + n, summary: "Article " + n + ".", content: "<p>Article " + n + ".</p>",
        author: "", published: new Date().toISOString(), image: "", enclosure: null,
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: [],
      });
    }
    await new Promise((resolve) => { tx.oncomplete = resolve; });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Article One");
  await expect(page.locator("#articleList")).toContainText("Article Two");
  // Sign in and upload (local has 1 feed; cloud is empty).
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await page.locator("#syncUpload").click();
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
  // Close Settings so the article list is clickable again.
  await page.locator("#settingsDialog .x").click();
  // Open Article One (marks it read) and save it.
  await page.locator('[data-item="feed-a|https://example.com/article-1"]').click();
  await expect(page.locator("#reader")).toContainText("Article One");
  await page.locator('[data-reader="save"]').click();
  // The read and saved docs reach the cloud.
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/readState").length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/saved").length)).toBe(1);
  // Only Article Two is unread now.
  await expect(page.locator("#unreadCount")).toHaveText("1");
  // Compute the sync key the same way the app does (hash of canonical URL).
  const syncKey2 = await page.evaluate(() => {
    const s = "https://example.com/article-2";
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h + ":" + s.length;
  });
  await page.evaluate((k) => window.__cloud.set("users/u1/readState/" + k, {
    url: "https://example.com/article-2", read: true, readAt: Date.now(), updatedAt: Date.now(),
  }), syncKey2);
  // The remote read marks Article Two read locally.
  await expect(page.locator("#unreadCount")).toHaveText("0");
});

test("Sync: queue, saved searches, rules, and tags push to the cloud; a remote queue marks it queued", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    const feeds = [
      { id: "feed-a", url: "https://example.com/a.xml", title: "Feed A", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ];
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
    localStorage.setItem("rss-reader.savedSearches.v1", JSON.stringify([
      { id: "ss1", name: "Test search", query: "Article", scope: "all", tag: "", unreadOnly: false },
    ]));
    localStorage.setItem("rss-reader.rules.v1", JSON.stringify([
      { id: "rule1", name: "Test rule", scope: "all", keyword: "Article", author: "", tag: "test-tag", save: true, markRead: false, enabled: true },
    ]));
    localStorage.setItem("rss-reader.tags.v1", JSON.stringify(["test-tag"]));
  });
  await page.goto("/");
  // Seed two articles into IndexedDB, then reload once so the app loads them.
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("rss-reader-cache");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction("items", "readwrite");
    const store = tx.objectStore("items");
    for (const n of [1, 2]) {
      store.put({
        id: "feed-a|https://example.com/article-" + n, feedId: "feed-a", feedTitle: "Feed A",
        title: "Article " + (n === 1 ? "One" : "Two"), url: "https://example.com/article-" + n, guid: "https://example.com/article-" + n,
        canonical: "https://example.com/article-" + n, summary: "Article " + n + ".", content: "<p>Article " + n + ".</p>",
        author: "", published: new Date().toISOString(), image: "", enclosure: null,
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: [],
      });
    }
    await new Promise((resolve) => { tx.oncomplete = resolve; });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Article One");
  // Sign in and upload (local has 1 feed, 1 search, 1 rule, 1 tag; cloud is empty).
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await page.locator("#syncUpload").click();
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
  // The seeded search, rule, and global tag list reach the cloud.
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/savedSearches").length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/rules").length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__cloud.get("users/u1/tags/main")?.names?.length)).toBe(1);
  // Close Settings and queue Article One from the reader.
  await page.locator("#settingsDialog .x").click();
  await page.locator('[data-item="feed-a|https://example.com/article-1"]').click();
  await expect(page.locator("#reader")).toContainText("Article One");
  await page.locator('[data-reader="queue"]').click();
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/queue").length)).toBe(1);
  // A remote queue doc for Article Two marks it queued (Queue count 1 -> 2).
  await expect(page.locator("#queueCount")).toHaveText("1");
  const syncKey2 = await page.evaluate(() => {
    const s = "https://example.com/article-2";
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h + ":" + s.length;
  });
  await page.evaluate((k) => window.__cloud.set("users/u1/queue/" + k, {
    url: "https://example.com/article-2", title: "Article Two", queueOrder: 1, queuedAt: Date.now(), updatedAt: Date.now(),
  }), syncKey2);
  await expect(page.locator("#queueCount")).toHaveText("2");
});

test("Sync: notes and highlights push to the cloud; a remote note appears locally", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    const feeds = [
      { id: "feed-a", url: "https://example.com/a.xml", title: "Feed A", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ];
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
  });
  await page.goto("/");
  // Seed two articles into IndexedDB, then reload once so the app loads them.
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("rss-reader-cache");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction("items", "readwrite");
    const store = tx.objectStore("items");
    for (const n of [1, 2]) {
      store.put({
        id: "feed-a|https://example.com/article-" + n, feedId: "feed-a", feedTitle: "Feed A",
        title: "Article " + (n === 1 ? "One" : "Two"), url: "https://example.com/article-" + n, guid: "https://example.com/article-" + n,
        canonical: "https://example.com/article-" + n, summary: "Article " + n + ".", content: "<p>Article " + n + " is worth reading.</p>",
        author: "", published: new Date().toISOString(), image: "", enclosure: null,
        read: false, readAt: null, saved: false, queued: false, queueOrder: 0, snoozedUntil: null, tags: [],
      });
    }
    await new Promise((resolve) => { tx.oncomplete = resolve; });
    db.close();
  });
  await page.reload();
  await expect(page.locator("#articleList")).toContainText("Article One");
  // Sign in and upload (local has 1 feed; cloud is empty).
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await page.locator("#syncUpload").click();
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
  // Close Settings and open Article One.
  await page.locator("#settingsDialog .x").click();
  await page.locator('[data-item="feed-a|https://example.com/article-1"]').click();
  await expect(page.locator("#reader")).toContainText("Article One");
  // Add a note to Article One.
  await page.locator('[data-reader="note"]').click();
  await expect(page.locator("#articleNoteDialog")).toBeVisible();
  await page.locator("#articleNoteText").fill("Test note for sync.");
  await page.locator("#articleNoteSave").click();
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/notes").length)).toBe(1);
  // Highlight a passage in Article One.
  await page.evaluate(() => {
    const p = document.querySelector("#body p");
    const range = document.createRange();
    range.selectNodeContents(p);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await expect(page.locator("#hlBtn")).toBeVisible();
  await page.locator("#hlBtn").click();
  await expect(page.locator("#hlDialog")).toBeVisible();
  await expect(page.locator("#hlQuote")).toContainText("worth reading");
  await page.locator("#hlSave").click();
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/highlights").length)).toBe(1);
  // A remote note for Article Two appears locally.
  const syncKey2 = await page.evaluate(() => {
    const s = "https://example.com/article-2";
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h + ":" + s.length;
  });
  await page.evaluate((k) => window.__cloud.set("users/u1/notes/" + k, {
    url: "https://example.com/article-2", note: "Remote note.", updatedAt: Date.now(),
  }), syncKey2);
  await expect.poll(() => page.evaluate(() => {
    const notes = JSON.parse(localStorage.getItem("rss-reader.notes.v1") || "{}");
    return notes["feed-a|https://example.com/article-2"] || "";
  })).toBe("Remote note.");
});

test("Sync: a duplicate feed URL is not added twice; deleting the account clears the cloud", async ({ page }) => {
  await page.route((url) => url.href.includes("gstatic.com/firebasejs") || url.href.includes("firebase-bundle.js"), (route) => route.abort());
  await page.addInitScript(FIREBASE_STUB);
  await page.addInitScript(() => {
    const feeds = [
      { id: "feed-a", url: "https://example.com/a.xml", title: "Feed A", site: "https://example.com", added: "2026-01-01T00:00:00.000Z", error: "", via: "feed", wpRoot: "", group: "", lastAttempt: 0, lastSuccess: 0, retrievalPath: "feed", lastAttempted: ["feed"], consecutiveFailures: 0 },
    ];
    localStorage.setItem("rss-reader.feeds.v1", JSON.stringify(feeds));
  });
  await page.goto("/");
  await expect(page.locator("#articleList")).toBeVisible();
  // Sign in and upload (local has 1 feed; cloud is empty).
  await page.locator("#settings").click();
  await page.locator("#authGoogleBtn").click();
  await expect(page.locator("#syncDialog")).toBeVisible();
  await page.locator("#syncUpload").click();
  await expect(page.locator("#syncStatusLine")).toContainText("Synced.");
  // A remote feed with the same URL but a different id does not duplicate.
  await page.evaluate(() => window.__cloud.set("users/u1/feeds/feed-other", {
    id: "feed-other", url: "https://example.com/a.xml", title: "Feed A (other device)", site: "https://example.com",
    added: "2026-01-01T00:00:00.000Z", group: "", customTitle: "", autoFull: false, cardExcerpt: "auto", cardImage: "auto",
    sort: "newest", muted: false, wpRoot: "", via: "feed", refreshMinutes: 0, updatedAt: Date.now(),
  }));
  await page.waitForTimeout(500);
  const feedCount = await page.evaluate(() => JSON.parse(localStorage.getItem("rss-reader.feeds.v1") || "[]").length);
  expect(feedCount).toBe(1);
  // Delete the account (arm, confirm, re-auth in the dialog) and
  // confirm the cloud is empty.
  await expect(page.locator("#authDeleteBtn")).toBeVisible();
  await page.locator("#authDeleteBtn").click();
  await expect(page.locator("#authDeleteBtn")).toContainText("Sure?");
  await page.locator("#authDeleteBtn").click();
  await expect(page.locator("#deleteAccountDialog")).toBeVisible();
  await expect(page.locator("#deleteAccountGoogleNote")).toBeVisible();
  await page.locator("#deleteAccountConfirm").click();
  await expect.poll(() => page.evaluate(() => window.__cloud.docs("users/u1/feeds").length)).toBe(0);
  await expect(page.locator("#authStatus")).toContainText("Not signed in.");
});
