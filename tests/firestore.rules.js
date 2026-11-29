// Firestore security rules tests (#217, stage 5).
// Run against the Firebase Local Emulator Suite:
//   npm run test:rules
// (firebase.json points the emulator at firestore.rules.)
// These tests prove the rules enforce per-user access: a signed-in user
// can read and write only their own data, only in the whitelisted
// collections, and only with a sane document shape.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require("@firebase/rules-unit-testing");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { doc, collection, getDoc, setDoc, deleteDoc, getDocs } = require("firebase/firestore");

const PROJECT_ID = "rss-reader-rules-test";
const RULES_PATH = join(__dirname, "..", "firestore.rules");

let testEnv;

// The mock auth token carries the user id in "sub" (the JWT subject);
// the rules see it as request.auth.uid. "uid" is no longer accepted.
const ALICE = { sub: "alice" };
const BOB = { sub: "bob" };
const COLLECTIONS = [
  "feeds", "folders", "settings", "savedSearches", "rules",
  "tags", "notes", "highlights", "queue", "readState", "saved",
];

function userPath(uid, coll, docId = "doc1") {
  return `users/${uid}/${coll}/${docId}`;
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(RULES_PATH, "utf8"), host: "127.0.0.1", port: 8080 },
  });
});

after(async () => {
  await testEnv.cleanup();
});

describe("Firestore rules (firestore.rules)", () => {
  test("unauthenticated users cannot read or write any user data", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, userPath("alice", "feeds"))));
    await assertFails(setDoc(doc(db, userPath("alice", "feeds")), { url: "https://example.com/a.xml" }));
    await assertFails(getDoc(doc(db, "users/alice")));
    await assertFails(setDoc(doc(db, "users/alice"), { name: "Alice" }));
  });

  test("a signed-in user can read and write their own data in every whitelisted collection", async () => {
    const db = testEnv.authenticatedContext("alice", ALICE).firestore();
    for (const coll of COLLECTIONS) {
      const ref = doc(db, userPath("alice", coll));
      await assertSucceeds(setDoc(ref, { field: "value" }));
      await assertSucceeds(getDoc(ref));
      await assertSucceeds(deleteDoc(ref));
    }
    // The top-level user document.
    await assertSucceeds(setDoc(doc(db, "users/alice"), { name: "Alice" }));
    await assertSucceeds(getDoc(doc(db, "users/alice")));
    await assertSucceeds(deleteDoc(doc(db, "users/alice")));
  });

  test("a signed-in user cannot read or write another user's data", async () => {
    // Alice writes her own doc first (as an admin seed), then Bob tries.
    const aliceDb = testEnv.authenticatedContext("alice", ALICE).firestore();
    await assertSucceeds(setDoc(doc(aliceDb, userPath("alice", "feeds")), { url: "https://example.com/a.xml" }));
    const bobDb = testEnv.authenticatedContext("bob", BOB).firestore();
    await assertFails(getDoc(doc(bobDb, userPath("alice", "feeds"))));
    await assertFails(setDoc(doc(bobDb, userPath("alice", "feeds")), { url: "https://example.com/b.xml" }));
    await assertFails(deleteDoc(doc(bobDb, userPath("alice", "feeds"))));
    await assertFails(getDoc(doc(bobDb, "users/alice")));
    await assertFails(setDoc(doc(bobDb, "users/alice"), { name: "Bob" }));
  });

  test("a signed-in user cannot write to a collection that is not whitelisted", async () => {
    const db = testEnv.authenticatedContext("alice", ALICE).firestore();
    await assertFails(setDoc(doc(db, "users/alice/secrets/doc1"), { secret: "x" }));
    await assertFails(setDoc(doc(db, "users/alice/anything/doc1"), { a: 1 }));
    await assertFails(getDoc(doc(db, "users/alice/secrets/doc1")));
  });

  test("a document with more than 100 fields is rejected", async () => {
    const db = testEnv.authenticatedContext("alice", ALICE).firestore();
    const big = {};
    for (let i = 0; i < 101; i++) big["field" + i] = i;
    await assertFails(setDoc(doc(db, userPath("alice", "feeds")), big));
    // Exactly 100 fields is allowed.
    const ok = {};
    for (let i = 0; i < 100; i++) ok["field" + i] = i;
    await assertSucceeds(setDoc(doc(db, userPath("alice", "feeds")), ok));
    await assertSucceeds(deleteDoc(doc(db, userPath("alice", "feeds"))));
  });

  test("listing a whitelisted collection works for the owner and fails for anyone else", async () => {
    const aliceDb = testEnv.authenticatedContext("alice", ALICE).firestore();
    await assertSucceeds(setDoc(doc(aliceDb, userPath("alice", "feeds", "f1")), { url: "https://example.com/a.xml" }));
    await assertSucceeds(getDocs(collection(aliceDb, "users/alice/feeds")));
    const bobDb = testEnv.authenticatedContext("bob", BOB).firestore();
    await assertFails(getDocs(collection(bobDb, "users/alice/feeds")));
  });
});
