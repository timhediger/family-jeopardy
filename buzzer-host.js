// Buzzer controls for the game board (host side).
import { connect, rankBuzzes, cleanCode, TEAM_COLORS } from "./buzz-net.js";

const CODE_KEY = "fgn-buzz-code";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1 (easy to mix up)

function newCode() {
  let c = "";
  for (let i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return c;
}
function el(tag, props = {}, kids = []) {
  const e = Object.assign(document.createElement(tag), props);
  for (const k of [].concat(kids)) e.append(k);
  return e;
}

const net = await connect();
if (net) start();

function start() {
  let code;
  try { code = cleanCode(localStorage.getItem(CODE_KEY)); } catch (e) {}
  if (!code) code = newCode();
  try { localStorage.setItem(CODE_KEY, code); } catch (e) {}

  let G = "games/" + code;
  let round = { id: 0, open: false, locked: {} };
  let players = {};
  let ranked = [];
  let area = null;          // the clue screen's buzzer area, when a clue is showing
  let stopBuzzListen = null;
  let lastFirstKey = null;

  const joinUrl = () => new URL("buzz.html?g=" + code, location.href).href;
  const names = () => (typeof getTeamNames === "function" ? getTeamNames() : []);

  /* ----- header button + join panel ----- */
  const btn = el("button", { className: "btn", textContent: "📱 Buzzers: " + code });
  document.querySelector("header h1").after(btn);
  const panel = document.getElementById("joinPanel");
  btn.onclick = () => { renderJoin(); panel.classList.add("show"); };
  document.getElementById("closeJoin").onclick = () => panel.classList.remove("show");
  document.getElementById("copyJoin").onclick = async (e) => {
    try { await navigator.clipboard.writeText(joinUrl()); e.target.textContent = "✓ Link copied"; }
    catch (err) { e.target.textContent = "Couldn't copy — read the link out instead"; }
  };
  document.getElementById("newCode").onclick = async () => {
    await net.remove(G).catch(() => {});
    code = newCode(); G = "games/" + code;
    try { localStorage.setItem(CODE_KEY, code); } catch (e) {}
    btn.textContent = "📱 Buzzers: " + code;
    players = {}; listenPlayers(); publishBase(); renderJoin(); renderPlayers();
  };

  function renderJoin() {
    document.getElementById("joinUrl").textContent = joinUrl().replace(/^https?:\/\//, "");
    document.getElementById("joinCode").textContent = code;
    const box = document.getElementById("joinTeams");
    box.replaceChildren(...names().map((n, i) => {
      const who = Object.values(players).filter((p) => p.team === i).map((p) => p.name);
      const d = el("div", {}, [el("b", { textContent: n }), el("br"),
        el("span", { textContent: who.length ? who.join(", ") : "nobody yet" })]);
      d.style.borderTop = "5px solid " + TEAM_COLORS[i % TEAM_COLORS.length];
      return d;
    }));
  }

  /* ----- shared state ----- */
  function publishBase() {
    net.set(G + "/teams", names());
    net.set(G + "/round", { id: round.id, open: false, label: "", locked: {} });
  }
  function listenPlayers() {
    const myCode = code;
    net.listen(G + "/players", (v) => {
      if (myCode !== code) return;
      players = v || {};
      renderPlayers();
      if (panel.classList.contains("show")) renderJoin();
    });
  }
  function renderPlayers() {
    document.querySelectorAll(".plist").forEach((d) => {
      const i = +d.dataset.i;
      const who = Object.values(players).filter((p) => p.team === i).map((p) => p.name);
      d.textContent = who.length ? "📱 " + who.join(", ") : "";
    });
  }

  /* ----- rounds ----- */
  async function openBuzzers() {
    if (!area) return;
    round = { id: round.id + 1, open: true, label: area.dataset.label || "", locked: round.locked || {} };
    ranked = []; lastFirstKey = null;
    if (stopBuzzListen) stopBuzzListen();
    await net.remove(G + "/buzzes").catch(() => {});
    await net.set(G + "/round", round);
    const id = round.id;
    stopBuzzListen = net.listen(G + "/buzzes/" + id, (v) => {
      if (id !== round.id) return;
      ranked = rankBuzzes(v).filter((b) => !round.locked[b.team]);
      if (ranked.length && round.open) firstBuzzSound();
      renderArea();
    });
    renderArea();
  }
  function closeBuzzers() {
    if (!round.open) return;
    round.open = false;
    net.update(G + "/round", { open: false });
    renderArea();
  }

  function firstBuzzSound() {
    const k = ranked[0].team + ":" + ranked[0].at;
    if (k === lastFirstKey) return;
    lastFirstKey = k;
    try {
      const ctx = firstBuzzSound.ctx || (firstBuzzSound.ctx = new AudioContext());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square"; o.frequency.value = 520;
      g.gain.setValueAtTime(0.15, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.5);
    } catch (e) {}
  }

  function renderArea() {
    if (!area || !area.isConnected) return;
    const n = names();
    const kids = [];
    const anyLocked = Object.keys(round.locked).length > 0;
    if (!round.open && !ranked.length) {
      const b = el("button", { className: "btn gold", textContent: anyLocked ? "🔔 Re-open buzzers for other teams (B)" : "🔔 Open buzzers (B)" });
      b.onclick = openBuzzers;
      kids.push(el("div", { className: "bz-row" }, [b]));
    } else if (round.open && !ranked.length) {
      const b = el("button", { className: "btn", textContent: "Close buzzers" });
      b.onclick = closeBuzzers;
      kids.push(el("div", { className: "bz-row" }, [el("span", { className: "bz-status bz-open", textContent: "🔔 BUZZERS OPEN" }), b]));
    } else {
      const f = ranked[0];
      const first = el("div", { className: "bz-first", textContent: (n[f.team] || "Team " + (f.team + 1)) + " — " + f.name });
      first.style.borderBottom = "8px solid " + TEAM_COLORS[f.team % TEAM_COLORS.length];
      kids.push(first);
      if (ranked.length > 1) {
        kids.push(el("div", { className: "bz-list", textContent: "Then: " + ranked.slice(1).map((b, i) => (i + 2) + ". " + (n[b.team] || "Team " + (b.team + 1))).join("   ") }));
      }
      const reopen = el("button", { className: "btn", textContent: "Re-open buzzers (B)" });
      reopen.onclick = openBuzzers;
      kids.push(el("div", { className: "bz-row", style: "margin-top:8px" }, [reopen]));
    }
    area.replaceChildren(...kids);
    // spotlight the buzzing team's score buttons
    document.querySelectorAll("#award button").forEach((b) =>
      b.classList.toggle("award-hl", !!ranked.length && +b.dataset.t === ranked[0].team && b.classList.contains("green")));
  }

  /* ----- hooks the board calls ----- */
  window.buzz = {
    attach(container, label) {
      area = container; area.dataset.label = label;
      round.locked = {}; ranked = [];
      closeBuzzers(); renderArea();
    },
    markWrong(team) {
      round.locked[team] = true;
      ranked = ranked.filter((b) => b.team !== team);
      round.open = false;
      net.update(G + "/round", { open: false, locked: round.locked });
      renderArea();
    },
    close() { closeBuzzers(); ranked = []; area = null; round.locked = {}; },
    teamsChanged() { net.set(G + "/teams", names()); renderPlayers(); }
  };

  document.addEventListener("keydown", (e) => {
    if ((e.key === "b" || e.key === "B") && area && area.isConnected &&
        !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
      e.preventDefault();
      if (round.open && !ranked.length) closeBuzzers(); else openBuzzers();
    }
  });

  // continue round numbering from any earlier session with this code
  net.get(G + "/round").then((r) => {
    if (r && r.id) round.id = r.id;
    publishBase();
  });
  listenPlayers();
  renderPlayers();
}
