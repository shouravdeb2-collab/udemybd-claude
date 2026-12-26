// One active login per employee: each login replaces the previous
// session id, so the browser that signed in earlier stops being valid.
// Admins are exempt.
//
// Ids are cached in memory so the frequent "am I still signed in?"
// checks don't hit the database. This assumes a single API process; if
// you ever run several, drop the cache and read the database each time.
import crypto from "node:crypto";
import { sql } from "./db.js";

const cache = new Map(); // user id -> current session id (or null)

export async function startSession(userId) {
  const sessionId = crypto.randomUUID();
  await sql`UPDATE users SET session_id = ${sessionId} WHERE id = ${userId}`;
  cache.set(userId, sessionId);
  return sessionId;
}

export async function isCurrentSession(userId, sessionId) {
  if (!sessionId) return false;
  if (!cache.has(userId)) {
    const [row] = await sql`SELECT session_id FROM users WHERE id = ${userId}`;
    // A login may have finished while we were waiting; keep its value.
    if (!cache.has(userId)) cache.set(userId, row?.session_id ?? null);
  }
  return cache.get(userId) === sessionId;
}
