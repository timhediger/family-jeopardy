// Shared connection code for the host board and the player buzzer page.
const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";

export const TEAM_COLORS = ["#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00acc1", "#d81b60"];

export function cleanCode(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

// Returns null if Firebase isn't set up yet, so the board still works without buzzers.
export async function connect() {
  let cfg;
  try { cfg = (await import("./firebase-config.js")).firebaseConfig; } catch (e) { return null; }
  if (!cfg || !cfg.databaseURL || /PASTE/.test(cfg.apiKey + cfg.databaseURL)) return null;
  try {
    const appMod = await import(SDK + "firebase-app.js");
    const d = await import(SDK + "firebase-database.js");
    const app = appMod.initializeApp(cfg);
    const db = d.getDatabase(app);
    const r = (path) => d.ref(db, path);
    return {
      set: (p, v) => d.set(r(p), v),
      update: (p, v) => d.update(r(p), v),
      push: (p, v) => d.push(r(p), v),
      remove: (p) => d.remove(r(p)),
      get: async (p) => (await d.get(r(p))).val(),
      listen: (p, fn) => d.onValue(r(p), (snap) => fn(snap.val())),
      removeOnDisconnect: (p) => d.onDisconnect(r(p)).remove(),
      now: () => d.serverTimestamp()
    };
  } catch (e) {
    console.warn("Buzzers unavailable:", e);
    return null;
  }
}

// Earliest buzz per team, in order. buzzes = {key: {team, name, at}}
export function rankBuzzes(buzzes) {
  const list = Object.values(buzzes || {})
    .filter((b) => b && typeof b.at === "number")
    .sort((a, b) => a.at - b.at);
  const seen = new Set(), out = [];
  for (const b of list) { if (!seen.has(b.team)) { seen.add(b.team); out.push(b); } }
  return out;
}
