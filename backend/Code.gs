/**
 * Spoils of the Fall: Google Sheet backend.
 * Paste this into Extensions > Apps Script of the campaign sheet. See backend/SETUP.md.
 *
 * GET  <web app url>          -> { settings, warbands, games }   (anyone can read)
 * POST <web app url>  body = JSON text { password, action, data } (edits need the group password)
 *   actions: check, saveWarband, deleteWarband, saveGame, deleteGame, saveSettings
 */

const COLS = {
  Warbands: ["id", "name", "faction", "player", "color", "rating", "roster", "token_foothold", "token_explored", "token_image"],
  Games: ["id", "date", "warbands", "winner", "scenario", "district", "result", "story", "photos", "discord", "updated"],
  Settings: ["key", "value"]
};
const LIMITS = { short: 200, long: 8000, roster: 20000 };

function doGet() {
  return json_(readAll_());
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: "Bad request." }); }
  const pw = PropertiesService.getScriptProperties().getProperty("EDIT_PASSWORD");
  if (!pw) return json_({ ok: false, error: "No edit password is set on the sheet yet." });
  if (String(req.password || "") !== pw) return json_({ ok: false, error: "Wrong password." });
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const d = req.data || {};
    switch (req.action) {
      case "check": return json_({ ok: true });
      case "saveWarband": upsert_("Warbands", cleanWarband_(d)); break;
      case "deleteWarband": {
        const used = readTable_("Games").some(g => String(g.warbands).split(",").map(s => s.trim()).includes(d.id));
        if (used) return json_({ ok: false, error: "This warband has games logged. Delete or change those games first." });
        remove_("Warbands", d.id); break;
      }
      case "saveGame": upsert_("Games", cleanGame_(d)); break;
      case "deleteGame": remove_("Games", d.id); break;
      case "saveSettings": saveSettings_(d); break;
      default: return json_({ ok: false, error: "Unknown action." });
    }
    return json_(Object.assign({ ok: true }, readAll_()));
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- reading ---------- */
function readAll_() {
  const s = {};
  readTable_("Settings").forEach(r => { s[r.key] = r.value; });
  return {
    settings: {
      name: String(s.name || "Spoils of the Fall"),
      startDistricts: String(s.startDistricts || "").split(",").map(x => x.trim()).filter(Boolean),
      discordChannelUrl: String(s.discordChannelUrl || "")
    },
    warbands: readTable_("Warbands").filter(w => w.id).map(w => Object.assign(w, {
      id: String(w.id), rating: w.rating === "" ? null : Number(w.rating)
    })),
    games: readTable_("Games").filter(g => g.id).map(g => Object.assign(g, {
      id: String(g.id),
      date: g.date instanceof Date ? Utilities.formatDate(g.date, "UTC", "yyyy-MM-dd") : String(g.date),
      warbands: String(g.warbands).split(",").map(x => x.trim()).filter(Boolean),
      photos: String(g.photos || "").split(/\s+/).filter(Boolean)
    }))
  };
}
function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}
function readTable_(name) {
  const vals = sheet_(name).getDataRange().getValues();
  if (vals.length < 2) return [];
  const head = vals[0].map(String);
  return vals.slice(1).map(row => Object.fromEntries(head.map((h, i) => [h, row[i]])));
}

/* ---------- writing ---------- */
function upsert_(name, obj) {
  const sh = sheet_(name), cols = COLS[name], vals = sh.getDataRange().getValues();
  const row = cols.map(c => safeCell_(obj[c]));
  const idx = vals.findIndex((r, i) => i > 0 && String(r[0]) === obj.id);
  if (idx > 0) sh.getRange(idx + 1, 1, 1, cols.length).setValues([row]);
  else sh.appendRow(row);
}
function remove_(name, id) {
  const sh = sheet_(name), vals = sh.getDataRange().getValues();
  const idx = vals.findIndex((r, i) => i > 0 && String(r[0]) === id);
  if (idx > 0) sh.deleteRow(idx + 1);
}
function saveSettings_(d) {
  const sh = sheet_("Settings");
  sh.clearContents();
  sh.getRange(1, 1, 4, 2).setValues([
    ["key", "value"],
    ["name", safeCell_(str_(d.name, LIMITS.short).trim() || "Spoils of the Fall")],
    ["startDistricts", (d.startDistricts || []).map(slug_).filter(Boolean).join(",")],
    ["discordChannelUrl", url_(d.discordChannelUrl)]
  ]);
}

/* ---------- cleaning ---------- */
function str_(v, max) { return String(v == null ? "" : v).slice(0, max); }
function slug_(v) { return String(v || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60); }
function url_(v) { const s = str_(v, 1000).trim(); return /^https:\/\//.test(s) ? s : ""; }
function path_(v) { const s = str_(v, 1000).trim(); return /^(tokens\/[A-Za-z0-9._-]+|https:\/\/\S+)$/.test(s) ? s : ""; }
/* Text starting with = + - @ would be read by Sheets as a formula; a leading apostrophe keeps it plain text. */
function safeCell_(v) { return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v; }
function newId_(prefix) { return prefix + Utilities.getUuid().slice(0, 8); }

function cleanWarband_(d) {
  const name = str_(d.name, LIMITS.short).trim();
  if (!name) throw new Error("A warband needs a name.");
  const r = Number(d.rating);
  return {
    id: slug_(d.id) || newId_("w-"),
    name: name, faction: str_(d.faction, LIMITS.short).trim(), player: str_(d.player, LIMITS.short).trim(),
    color: /^#[0-9a-fA-F]{6}$/.test(d.color || "") ? d.color : "#888888",
    rating: d.rating === "" || d.rating == null || isNaN(r) ? "" : Math.round(r),
    roster: str_(d.roster, LIMITS.roster), // a link, or the roster as plain text
    token_foothold: path_(d.token_foothold), token_explored: path_(d.token_explored), token_image: path_(d.token_image)
  };
}
function cleanGame_(d) {
  const ids = (d.warbands || []).map(slug_).filter(Boolean);
  if (ids.length < 2) throw new Error("A game needs at least two warbands.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || "")) throw new Error("The date is missing.");
  const winner = slug_(d.winner);
  if (winner && ids.indexOf(winner) < 0) throw new Error("The winner must be one of the warbands in the game.");
  return {
    id: slug_(d.id) || newId_("g-"),
    date: "'" + d.date, // stored as text so Sheets does not turn it into a date
    warbands: ids.join(","), winner: winner, scenario: str_(d.scenario, LIMITS.short).trim(), district: slug_(d.district),
    result: str_(d.result, LIMITS.short).trim(), story: str_(d.story, LIMITS.long).trim(),
    photos: (d.photos || []).map(url_).filter(Boolean).join("\n"), discord: url_(d.discord),
    updated: new Date().toISOString()
  };
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- one-time setup: run once from the Apps Script editor ---------- */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const games = ss.getSheetByName("Games");
  if (games && games.getLastRow() > 1) throw new Error("The sheet already has games. setup() would wipe them, so it stopped. Delete the Warbands, Games and Settings tabs first if you really want to start over.");
  Object.keys(COLS).forEach(name => {
    const sh = sheet_(name);
    sh.clear();
    sh.getRange(1, 1, 1, COLS[name].length).setValues([COLS[name]]).setFontWeight("bold");
    sh.setFrozenRows(1);
  });
  saveSettings_(SEED.settings);
  SEED.warbands.forEach(w => upsert_("Warbands", cleanWarband_(w)));
  SEED.games.forEach(g => upsert_("Games", cleanGame_(g)));
  ss.getSheets().forEach(sh => { if (!COLS[sh.getName()] && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh); });
}

/* Campaign data from the Miro board, loaded by setup(). */
const SEED = {
 "settings": {
  "name": "Spoils of the Fall",
  "startDistricts": [
   "middle-bridge"
  ],
  "discordChannelUrl": ""
 },
 "warbands": [
  {
   "id": "red-vigil",
   "name": "The Order of the Red Vigil",
   "faction": "Undead",
   "player": "Pawel",
   "color": "#c0392b",
   "rating": 134,
   "roster": "",
   "token_foothold": "tokens/flail-foothold.jpg",
   "token_explored": "tokens/flail-explored.jpg",
   "token_image": ""
  },
  {
   "id": "spectaculum",
   "name": "Spectaculum Incendium",
   "faction": "Witch Hunters",
   "player": "Joey",
   "color": "#e08a2e",
   "rating": 160,
   "roster": "",
   "token_foothold": "tokens/pistol-foothold.jpg",
   "token_explored": "tokens/pistol-explored.jpg",
   "token_image": ""
  },
  {
   "id": "tante-karla",
   "name": "Tante Karla and the Rejects",
   "faction": "Undead",
   "player": "Otto",
   "color": "#6fbf8a",
   "rating": 114,
   "roster": "",
   "token_foothold": "tokens/skull-foothold.jpg",
   "token_explored": "tokens/skull-explored.jpg",
   "token_image": ""
  },
  {
   "id": "stormravens",
   "name": "Stormravens",
   "faction": "Mercenaries (Middenheim)",
   "player": "Marek",
   "color": "#4f7fd6",
   "rating": "",
   "roster": "",
   "token_foothold": "tokens/compass-foothold.jpg",
   "token_explored": "tokens/compass-explored.jpg",
   "token_image": ""
  },
  {
   "id": "shadow-claws",
   "name": "Shadow Claws",
   "faction": "Cult of the Possessed",
   "player": "Leon",
   "color": "#9b6bd6",
   "rating": "",
   "roster": "",
   "token_foothold": "",
   "token_explored": "",
   "token_image": "tokens/possessed.jpg"
  },
  {
   "id": "ashen-oath",
   "name": "The Ashen Oath",
   "faction": "Dwarf Treasure Hunters",
   "player": "Sven",
   "color": "#b9a27a",
   "rating": 111,
   "roster": "",
   "token_foothold": "tokens/bell-foothold.jpg",
   "token_explored": "tokens/bell-explored.jpg",
   "token_image": ""
  },
  {
   "id": "beastie-boys",
   "name": "Beastie Boys",
   "faction": "Beastmen Raiders",
   "player": "Richard",
   "color": "#8c6b3f",
   "rating": "",
   "roster": "",
   "token_foothold": "tokens/apple-foothold.jpg",
   "token_explored": "tokens/apple-explored.jpg",
   "token_image": ""
  }
 ],
 "games": [
  {
   "id": "g001",
   "date": "2026-11-05",
   "warbands": [
    "red-vigil",
    "ashen-oath"
   ],
   "winner": "red-vigil",
   "scenario": "Skirmish",
   "district": "middle-bridge",
   "result": "The Ashen Oath routed voluntarily",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g002",
   "date": "2026-11-08",
   "warbands": [
    "red-vigil",
    "beastie-boys"
   ],
   "winner": "red-vigil",
   "scenario": "Occupy",
   "district": "middle-bridge",
   "result": "Beastie Boys routed voluntarily",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g003",
   "date": "2026-11-10",
   "warbands": [
    "beastie-boys",
    "tante-karla",
    "shadow-claws"
   ],
   "winner": "shadow-claws",
   "scenario": "Spawn Hunting",
   "district": "merchants-quarter",
   "result": "Shadow Claws last standing",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g004",
   "date": "2026-11-11",
   "warbands": [
    "ashen-oath",
    "spectaculum"
   ],
   "winner": "spectaculum",
   "scenario": "Traces to Empire",
   "district": "middle-bridge",
   "result": "The Ashen Oath routed by dice",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g005",
   "date": "2026-11-18",
   "warbands": [
    "spectaculum",
    "shadow-claws"
   ],
   "winner": "spectaculum",
   "scenario": "Skirmish",
   "district": "amphitheatre",
   "result": "Shadow Claws routed",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g006",
   "date": "2026-11-25",
   "warbands": [
    "spectaculum",
    "stormravens"
   ],
   "winner": "stormravens",
   "scenario": "Skirmish",
   "district": "merchants-quarter",
   "result": "Spectaculum Incendium failed the rout",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g007",
   "date": "2026-11-30",
   "warbands": [
    "ashen-oath",
    "tante-karla"
   ],
   "winner": "tante-karla",
   "scenario": "Wyrdstone Hunt",
   "district": "count-steinhardts-palace",
   "result": "The Ashen Oath routed voluntarily",
   "story": "",
   "photos": [],
   "discord": ""
  },
  {
   "id": "g008",
   "date": "2026-12-01",
   "warbands": [
    "stormravens",
    "red-vigil"
   ],
   "winner": "red-vigil",
   "scenario": "Occupy",
   "district": "executioners-square",
   "result": "Stormravens routed voluntarily",
   "story": "",
   "photos": [],
   "discord": ""
  }
 ]
};
