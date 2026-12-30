-- Plays a short evening as Scarletfire under the stub client and checks what altstar saved.
-- Writes addon/tests/fixtures/Altstar.lua (the SavedVariables file, as the game would) for the server's tests.
-- Run from the repo root: lua addon/tests/run.lua
package.path = "addon/tests/?.lua;" .. package.path
local stub = require("stub")

local failures, checks = 0, 0
local function check(ok, what)
  checks = checks + 1
  if not ok then failures = failures + 1; print("FAIL " .. what) end
end

-- the save from when the add-on was called Companion, as its stub hands it over
CompanionDB = { settings = { shots = false }, characters = { ["Oldfriend-Moon Guard"] = { journal = { { kind = "note" } } } } }
local ns = stub.load("addon/Altstar", "Altstar")
stub.fire("ADDON_LOADED", "Altstar")
local old = AltstarDB.characters["Oldfriend-Moon Guard"]
check(old and old.journal[1].kind == "note" and AltstarDB.settings.shots == false, "the Companion save comes along")
old.journal[2] = { kind = "new" }
check(#CompanionDB.characters["Oldfriend-Moon Guard"].journal == 1 and CompanionDB.schema == nil, "and is not changed")
ns.InitDB()
check(#AltstarDB.characters["Oldfriend-Moon Guard"].journal == 2, "copied only once")
AltstarDB, CompanionDB = nil, nil -- the evening below starts fresh
ns.InitDB()
stub.specReady = false -- the spec is not known yet right after login
stub.fire("PLAYER_LOGIN")
stub.fire("ZONE_CHANGED_NEW_AREA") -- first sight of Elwynn primes the list
local pending = stub.timers
stub.timers = {}
for _, fn in ipairs(pending) do fn() end -- the login snapshot finds no spec and asks again later
check(AltstarDB.characters["Scarletfire-Moon Guard"].snapshot == nil, "no snapshot without a spec")
stub.specReady = true
stub.flush()

local me = AltstarDB.characters["Scarletfire-Moon Guard"]
check(me and me.snapshot, "login takes a snapshot")
local snap = me.snapshot
check(snap.character.spec.id == 103 and snap.character.spec.name == "Feral", "spec")
check(snap.character.level == 22 and snap.character.classFile == "DRUID", "character")
check(#snap.gear == 10, "ten items worn, got " .. #snap.gear)
check(snap.gear[1].slot == "head" and snap.gear[1].ilvl == 19 and snap.gear[1].bonus[1] == 6654, "item link parsed")
check(snap.talents and #snap.talents.nodes == 7, "seven talents")
local kinds = {}
for _, n in ipairs(snap.talents.nodes) do kinds[n.kind] = (kinds[n.kind] or 0) + 1 end
check(kinds.class == 3 and kinds.spec == 4, "talents sorted into class and spec")
check(snap.talents.loadout == "Default Loadout", "loadout name")
local lo = snap.talents.loadouts
check(type(lo) == "table" and #lo == 3, "three loadouts across the specs, got " .. tostring(lo and #lo))
check(lo[1].active == true and lo[1].name == "Default Loadout" and lo[1].configID == 8 and lo[1].specID == 103, "the selected Feral loadout is first and active")
check(lo[2].active == nil and lo[2].name == "Dungeon Bleed" and lo[2].importString and lo[2].importString:sub(-1) == "9", "the other Feral loadout has its own string")
check(lo[3].spec == "Guardian" and lo[3].importString == nil, "the Guardian loadout has no string until that spec is played")
check(snap.guide and snap.guide.title == "Feral Druid", "Feral guide travels with the snapshot")
check(ns.GUIDES[254] and ns.GUIDES[254].title == "Marksmanship Hunter", "Marksmanship guide registered")
local stepsOk = true
for _, g in pairs(ns.GUIDES) do
  for _, l in ipairs(g.priorities) do for _, s in ipairs(l.steps) do if not (s.spell and s.name and s.when) then stepsOk = false end end end
  for _, s in ipairs(g.opener.steps) do if not (s.spell and s.name) then stepsOk = false end end
end
check(stepsOk, "every guide step has a spell id, a name and a when")

local barIds = {}
for _, b in ipairs(snap.bars) do barIds[b.id] = b end
check(barIds.main and barIds.form1 and barIds.form3 and barIds.bar2 and barIds.bar3, "main, cat, bear, shift and ctrl bars")
check(barIds.form1.form == "Cat Form" and barIds.form3.form == "Bear Form", "druid forms named")
check(barIds.form1.buttons[9].name == "Prowl" and barIds.form1.buttons[9].key == "F", "Prowl on F in Cat Form")
check(barIds.bar2.buttons[1].key == "SHIFT-1", "shift bar binding")
check(barIds.bar3.buttons[3].kind == "macro" and barIds.bar3.buttons[3].name == "Recuperate", "macro read")
check(barIds.bar3.buttons[5].name == "Golden Gryphon", "mount read")
check(barIds.main.buttons[6].kind == "summonmount" and barIds.main.buttons[6].name == "Renewed Proto-Drake"
  and barIds.main.buttons[6].spellID == 368896, "a companion-style mount button reads as the mount")
check(ns.KeyFor(snap, { spell = 1079, name = "Rip" }, snap.guide) == "3", "guide finds Rip on 3 in Cat Form")
check(ns.KeyFor(snap, { spell = 106785, name = "Swipe" }, snap.guide) == "5", "Cat Form wins over Bear for Swipe")
check(ns.KeyFor(snap, { spell = 5487, name = "Bear Form" }, snap.guide) == "SHIFT-2", "Bear Form on Shift-2")

-- the season and the week
stub.fire("PLAYER_ENTERING_WORLD")
stub.flush()
local p = me.snapshot.progress
check(stub.askedMaps, "asks the server for the season's maps")
check(p and p.xp == 4200 and p.xpMax == 16800 and p.rested == 900 and p.maxLevel == 90, "xp, rested and the level cap")
check(#p.vault == 3 and p.vault[1].kind == "dungeon" and p.vault[1].ilvl == 19 and p.vault[2].ilvl == nil and p.vault[3].kind == "raid", "vault rows, no PvP, an item level only where earned")
check(p.resetAt and p.resetAt > p.at, "the weekly reset")
check(p.mplus.score == 812 and p.mplus.key.level == 8 and p.mplus.key.name == "Skyreach", "rating and keystone")
check(p.mplus.maps[1].level == 9 and p.mplus.maps[1].timed == false and p.mplus.maps[1].score == 210 and p.mplus.maps[2].level == nil, "season best: the higher key, marked over time")
check(#p.lockouts == 1 and p.lockouts[1].killed == 1 and p.lockouts[1].total == 2 and p.lockouts[1].bosses[1].dead and not p.lockouts[1].bosses[2].dead, "one live lockout with its bosses")
check(#p.renown == 2 and p.renown[1].level == 6 and not p.renown[1].locked and p.renown[2].locked and p.renown[2].how, "renown, and how to unlock the rest")
check(#p.currencies == 1 and p.currencies[1].week == 45 and p.currencies[1].weekMax == 90 and p.currencies[1].group == "Midnight" and p.currencies[1].max == nil, "currencies with their weekly cap")
check(p.currenciesHidden == 1, "a collapsed currency group is counted, not opened")
check(#p.professions == 2 and p.professions[1].tier == "Midnight Skinning" and p.professions[1].primary and not p.professions[2].primary, "professions")
check(#p.quests == 1 and p.quests[1].zone == "Eversong Woods" and p.quests[1].campaign and p.quests[1].done and p.quests[1].goals[1].done, "quest log without hidden trackers")
check(p.collections.pets == 12 and p.collections.toys == 4, "collections")

-- the evening
stub.map = { 52, "Westfall" }
stub.fire("ZONE_CHANGED_NEW_AREA")
stub.level = 23
stub.fire("PLAYER_LEVEL_UP", 23)
stub.fire("ACHIEVEMENT_EARNED", 6)
stub.fire("QUEST_TURNED_IN", 26209, 1200, 0)
stub.fire("ENCOUNTER_END", 1083, "Edwin VanCleef", 1, 5, 1)
stub.fire("ENCOUNTER_END", 1083, "Edwin VanCleef", 1, 5, 0) -- a wipe is not a memory
stub.fire("PLAYER_DEAD")
stub.fire("NEW_MOUNT_ADDED", 129)
stub.fire("CHAT_MSG_SAY", "The moon is bright tonight.", "Scarletfire-Azgalor", "Common", "", "", "", 0, 0, "", 0, 501, "Player-1-000001")
stub.fire("CHAT_MSG_SAY", "The moon is bright tonight.", "Scarletfire-Azgalor", "Common", "", "", "", 0, 0, "", 0, 501, "Player-1-000001") -- the client's echo
stub.fire("CHAT_MSG_EMOTE", "bows low before the moonwell.", "Cassidy-Moon Guard", "", "", "", "", 0, 0, "", 0, 502, "Player-1-000002")
stub.fire("CHAT_MSG_WHISPER", "psst, got any mageweave?", "Trader-Moon Guard") -- never read
stub.fire("CHAT_MSG_PARTY", "pull in 3", "Cassidy-Moon Guard") -- party is off by default
stub.slash("/altstar note Pouncing Strikes makes the opener feel amazing.")
stub.slash("/altstar mark The Deadmines entrance")
stub.slash("/altstar photo")
stub.flush()

local kindsSeen = {}
for _, e in ipairs(me.journal) do kindsSeen[e.kind] = (kindsSeen[e.kind] or 0) + 1 end
check(kindsSeen.zone == 1, "one new zone (Elwynn was already known)")
check(kindsSeen.level == 1 and kindsSeen.achievement == 1 and kindsSeen.quest == 1, "level, achievement, quest")
check(kindsSeen.boss == 1, "the kill, not the wipe")
check(kindsSeen.death == 1 and kindsSeen.mount == 1 and kindsSeen.note == 1 and kindsSeen.mark == 1, "death, mount, note, mark")
check(kindsSeen.photo == 1, "photo")
check(kindsSeen.chat == 2, "two chat lines (the echo, the whisper and party chat dropped), got " .. tostring(kindsSeen.chat))
local own, other = 0, 0
for _, e in ipairs(me.journal) do
  if e.kind == "chat" then
    if e.self == true then own = own + 1 else other = other + 1 end
    check(e.speaker and not e.speaker:find("-", 1, true), "speaker without realm: " .. tostring(e.speaker))
    if e.channel == "say" then check(e.text == "The moon is bright tonight." and e.speaker == "Scarletfire", "say line kept") end
    if e.channel == "emote" then check(e.speaker == "Cassidy" and e.self == nil, "emote from another player") end
  end
end
check(own == 1 and other == 1, "one own line, one from another player")
stub.gameTime = stub.gameTime + 5
stub.fire("CHAT_MSG_SAY", "The moon is bright tonight.", "Scarletfire-Azgalor")
stub.slash("/altstar rp party on")
stub.fire("CHAT_MSG_PARTY", "pull in 3", "Cassidy-Moon Guard")
stub.slash("/altstar rp off")
stub.fire("CHAT_MSG_SAY", "nobody hears this", "Scarletfire-Azgalor")
stub.slash("/altstar rp on")
local chats = 0
for _, e in ipairs(me.journal) do if e.kind == "chat" then chats = chats + 1 end end
check(chats == 4, "the same line 5 s later counts, party counts once on, nothing while off; got " .. chats)
check(AltstarDB.settings.rp == true and AltstarDB.settings.rpParty == true, "rp settings")
-- scenes: strangers are noise unless you spoke lately or they name you
stub.gameTime = stub.gameTime + 600
stub.fire("CHAT_MSG_SAY", "WTS Mageweave 10g", "Trader-Moon Guard")              -- nobody's scene: dropped
stub.fire("CHAT_MSG_SAY", "Scarletfire, over here!", "Cassidy-Moon Guard")        -- names me: kept, opens a scene
stub.gameTime = stub.gameTime + 30
stub.fire("CHAT_MSG_EMOTE", "waves at you.", "Cassidy-Moon Guard")               -- inside it: kept
stub.gameTime = stub.gameTime + 600
stub.fire("CHAT_MSG_SAY", "anyone need a port", "Mage-Moon Guard")               -- scene over: dropped
stub.slash("/altstar rp everyone on")
stub.gameTime = stub.gameTime + 5
stub.fire("CHAT_MSG_SAY", "anyone need a port", "Mage-Moon Guard")               -- everyone on: kept
stub.slash("/altstar rp everyone off")
local after = 0
for _, e in ipairs(me.journal) do if e.kind == "chat" then after = after + 1 end end
check(after == chats + 3, "scenes keep the line that names me, her reply, and everyone-on; got " .. (after - chats))
check(AltstarDB.settings.rpEveryone == false, "rpEveryone back off")
for _, e in ipairs(me.journal) do
  if e.kind == "achievement" then check(e.desc == "Reach level 20.", "achievement description survives the nil before it") end
end
check(stub.screenshots == 5, "pictures at the new zone, the level, the boss, the mark and the photo; got " .. stub.screenshots)
check(UIParent.shown, "the UI comes back after the photo")
local last
for _, e in ipairs(me.journal) do if e.kind == "photo" then last = e end end
check(last and last.shot and last.shot:match("^%d%d%d%d%d%d_%d%d%d%d%d%d$"), "photo stamp matches the screenshot name")

-- clean pictures: the UI fades for them and always comes back
local function newest(kind) for i = #me.journal, 1, -1 do if me.journal[i].kind == kind then return me.journal[i] end end end
local function moment(...) stub.gameTime = stub.gameTime + 60; local n = stub.screenshots; stub.fire(...); stub.flush(); return stub.screenshots - n end
local EPIC = "|cffa335ee|Hitem:18803::::::::23:103::::::|h[Finkle's Lava Dredger]|h|r"
check(moment("PLAYER_DEAD") == 1 and newest("death").shot and stub.shotAlpha == 0 and UIParent:GetAlpha() == 1, "a death is pictured without the UI, which comes back")
check(moment("NEW_MOUNT_ADDED", 129) == 1 and newest("mount").shot, "a mount is pictured")
stub.map = { 47, "Duskwood" }
check(moment("ZONE_CHANGED_NEW_AREA") == 1 and newest("zone").shot, "a new zone is pictured")
check(moment("ZONE_CHANGED_NEW_AREA") == 0, "a known one is not")
stub.map = { 52, "Westfall" }
check(moment("CHAT_MSG_LOOT", "You receive loot: " .. EPIC .. ".") == 1 and newest("loot").name == "Finkle's Lava Dredger" and newest("loot").quality == 4, "epic loot is written down and pictured")
local loots = #me.journal
moment("CHAT_MSG_LOOT", "Cassidy receives loot: " .. EPIC .. ".")
moment("CHAT_MSG_LOOT", "You receive loot: |cffffffff|Hitem:2589::::::::23:103::::::|h[Linen Cloth]|h|rx2.")
check(#me.journal == loots, "not someone else's, not cloth")
stub.gameTime = stub.gameTime + 60
stub.fire("PLAYER_DEAD"); stub.flush()
local n = stub.screenshots
stub.fire("PLAYER_DEAD"); stub.flush()
check(stub.screenshots == n and newest("death").shot == nil, "not twice in ten seconds")
stub.combat = true
check(moment("NEW_MOUNT_ADDED", 129) == 0 and UIParent:GetAlpha() == 1, "never in a fight")
check(moment("PLAYER_DEAD") == 1, "except a death")
stub.combat = false
-- a fight that starts while the UI is faded brings it straight back
stub.gameTime = stub.gameTime + 60
n = stub.screenshots
stub.fire("NEW_MOUNT_ADDED", 129)
local soon = stub.timers; stub.timers = {}
for _, fn in ipairs(soon) do fn() end
check(UIParent:GetAlpha() == 0, "faded")
stub.fire("PLAYER_REGEN_DISABLED")
check(UIParent:GetAlpha() == 1, "and back at once")
stub.flush()
check(stub.screenshots == n, "with no picture taken")
stub.slash("/altstar shots clean off")
check(moment("PLAYER_DEAD") == 0 and AltstarDB.settings.shots == true, "clean pictures can be turned off alone")
stub.slash("/altstar shots clean on")

-- combat: the snapshot waits
stub.combat = true
stub.slash("/altstar snap")
local before = me.snapshot.takenAt
stub.combat = false
stub.fire("PLAYER_REGEN_ENABLED")
check(me.snapshot.reason == "command", "snapshot taken after combat")

stub.slash("/altstar mog")
check(me.mog and me.mog.code and me.mog.code:match("^MOG2;Scarletfire%-Moon Guard;4;1;11;H"), "Mogshot code")
check(DEFAULT_CHAT_FRAME.lines[#DEFAULT_CHAT_FRAME.lines - 1]:find(me.mog.code, 1, true), "the code is printed to chat")

stub.slash("/altstar") -- the one-line summary
local summary = DEFAULT_CHAT_FRAME.lines[#DEFAULT_CHAT_FRAME.lines - 1]
check(summary:find("Scarletfire", 1, true) and summary:find("Feral", 1, true) and summary:find("level 23", 1, true), "summary: " .. summary)
check(DEFAULT_CHAT_FRAME.lines[#DEFAULT_CHAT_FRAME.lines]:find("/altstar help", 1, true), "summary hints at help")
stub.slash("/comp help")
check(DEFAULT_CHAT_FRAME.lines[#DEFAULT_CHAT_FRAME.lines]:find("/altstar snap", 1, true) ~= nil
  or DEFAULT_CHAT_FRAME.lines[#DEFAULT_CHAT_FRAME.lines]:find("/altstar ", 1, true) ~= nil, "help lists /altstar commands")
check(SLASH_ALTSTAR1 == "/altstar" and SLASH_ALTSTAR2 == "/companion" and ns.VERSION == "0.3.0" and ns.SITE == "altstar app", "names")
check(RPSpecDB == nil, "no RPSpecDB global")
-- logging out: the client says spec 0 again; the good snapshot must survive
stub.specReady, stub.leaving = false, true
stub.fire("PLAYER_LOGOUT")
stub.specReady = true
stub.fire("PLAYER_LOGOUT") -- and with the spec still known but everything else empty
local kept = me.snapshot.progress
check(kept.xpMax == 16800 and kept.xp == 4200 and kept.money == 1234567 and kept.zone == "Westfall", "logging out keeps the last xp, gold and zone")
check(#kept.vault == 3 and #kept.renown == 2 and #kept.currencies == 1 and #kept.professions == 2 and #kept.quests == 1 and kept.mplus.key and #kept.lockouts == 1, "and every list")
check(me.snapshot.character.spec and me.snapshot.character.spec.id == 103, "the logout keeps the last good snapshot")

for _, line in ipairs(DEFAULT_CHAT_FRAME.lines) do
  if line:find("failed") then check(false, "chat reported a failure: " .. line) end
end

-- SavedVariables, written the way the game writes them ----------------------------------------------------------
local function serialize(v, indent, out)
  local t = type(v)
  if t == "string" then out[#out + 1] = string.format("%q", v):gsub("\\\n", "\\n")
  elseif t == "number" or t == "boolean" then out[#out + 1] = tostring(v)
  elseif t == "table" then
    out[#out + 1] = "{\n"
    local keys = {}
    for k in pairs(v) do keys[#keys + 1] = k end
    table.sort(keys, function(a, b)
      if type(a) == type(b) then return a < b end
      return type(a) == "number"
    end)
    for _, k in ipairs(keys) do
      out[#out + 1] = indent .. "\t"
      if type(k) == "number" then out[#out + 1] = "[" .. k .. "] = "
      else out[#out + 1] = string.format("[%q] = ", k) end
      serialize(v[k], indent .. "\t", out)
      out[#out + 1] = ",\n"
    end
    out[#out + 1] = indent .. "}"
  end
end
local out = { "\nAltstarDB = " }
serialize(AltstarDB, "", out)
out[#out + 1] = "\n"
os.execute("mkdir -p addon/tests/fixtures")
local f = assert(io.open("addon/tests/fixtures/Altstar.lua", "w"))
f:write(table.concat(out))
f:close()

print(("%d checks, %d failed"):format(checks, failures))
os.exit(failures == 0 and 0 or 1)
