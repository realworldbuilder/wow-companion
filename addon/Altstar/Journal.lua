-- The journal: Rambleon's idea, small. It remembers the moments worth reading back (a level, a new zone, a boss,
-- an achievement, a death, a new mount, your own notes) with the time, zone and level, and takes a picture at the
-- big ones. The app turns it into the character's story. Memories, not telemetry: no combat log, no counters.
local _, ns = ...

local C, S = ns.Clean, ns.CleanString
local MAX_ENTRIES = 2000

local function zone()
  local mapID = C_Map and C_Map.GetBestMapForUnit and ns.SafeCall(C_Map.GetBestMapForUnit, "player")
  local info = mapID and ns.SafeCall(C_Map.GetMapInfo, mapID)
  local name = info and S(info.name) or S(ns.SafeCall(GetZoneText))
  return name, C(mapID)
end

-- The file name the game will give a picture taken now: WoWScrnShot_MMDDYY_HHMMSS.jpg (local time).
local function shotStamp()
  return date("%m%d%y_%H%M%S")
end

function ns.Remember(kind, fields, picture)
  if not ns.Setting("journal") then return nil end
  local me = ns.Me()
  if not me then return nil end
  local e = { t = time(), kind = kind }
  e.zone, e.mapID = zone()
  e.level = C(ns.SafeCall(UnitLevel, "player"))
  for k, v in pairs(fields or {}) do e[k] = v end
  if picture and ns.Setting("shots") and Screenshot then
    e.shot = shotStamp()
    pcall(Screenshot)
  end
  table.insert(me.journal, e)
  while #me.journal > MAX_ENTRIES do table.remove(me.journal, 1) end
  return e
end

-- A clean picture for a moment that has just been written down: the UI fades out for a blink and comes back. It fades
-- and is never hidden, because an addon may not show UIParent again in a fight. Only a death may be pictured in one.
local GAP = 10          -- seconds between these, so a lucky pull does not blink the screen over and over
local lastClean, faded
local function unfade()
  if faded then pcall(UIParent.SetAlpha, UIParent, faded) faded = nil end
end
ns.On("SCREENSHOT_SUCCEEDED", unfade)
ns.On("SCREENSHOT_FAILED", unfade)
ns.On("PLAYER_REGEN_DISABLED", unfade)

function ns.CleanPicture(entry, delay, inFight)
  if not (entry and Screenshot and C_Timer and UIParent and ns.Setting("shots") and ns.Setting("cleanShots")) then return end
  local now = GetTime()
  if lastClean and now - lastClean < GAP then return end
  lastClean = now
  local function busy() return not inFight and InCombatLockdown and InCombatLockdown() end
  C_Timer.After(delay, function()
    if busy() or faded then return end
    faded = C(UIParent:GetAlpha()) or 1
    UIParent:SetAlpha(0)
    C_Timer.After(0.1, function()
      if not faded then return end                 -- a fight began: the UI is already back
      entry.shot = shotStamp()
      if not pcall(Screenshot) then entry.shot = nil unfade() end
    end)
    C_Timer.After(1, unfade)                       -- whatever the client answers, or if it never does
  end)
end

ns.On("PLAYER_LEVEL_UP", function(level)
  ns.Remember("level", { level = C(level) }, true)
end)

-- First visit to a zone, per character.
ns.On("ZONE_CHANGED_NEW_AREA", function()
  local me = ns.Me()
  local name, mapID = zone()
  if not (me and name) then return end
  me.zonesSeen = me.zonesSeen or {}
  if me.zonesSeen[name] then return end
  me.zonesSeen[name] = time()
  -- the first login fills this list without telling the story of zones already known
  if not me.zonesPrimed then me.zonesPrimed = true return end
  ns.CleanPicture(ns.Remember("zone", { mapID = mapID }, false), 3)      -- once the loading screen is gone
end)

ns.On("ACHIEVEMENT_EARNED", function(id)
  id = C(id)
  if not id then return end
  local _, name, points, _, _, _, _, description = ns.SafeCall(GetAchievementInfo, id)
  ns.Remember("achievement", { id = id, name = S(name), points = C(points), desc = ns.CleanText(description, 200) }, false)
end)

ns.On("ENCOUNTER_END", function(encounterID, name, difficultyID, groupSize, success)
  if success ~= 1 and success ~= true then return end
  local difficulty = difficultyID and S((ns.SafeCall(GetDifficultyInfo, difficultyID)))
  ns.Remember("boss", { id = C(encounterID), name = S(name), difficulty = difficulty, size = C(groupSize) }, true)
end)

ns.On("PLAYER_DEAD", function()
  ns.CleanPicture(ns.Remember("death", nil, false), 1.2, true)
end)

ns.On("NEW_MOUNT_ADDED", function(mountID)
  local name = C_MountJournal and S((ns.SafeCall(C_MountJournal.GetMountInfoByID, mountID)))
  ns.CleanPicture(ns.Remember("mount", { id = C(mountID), name = name }, false), 0.5)
end)

-- Epic or better, and only your own: the client's "You receive loot: %s." in its own language, up to the item.
local MINE = {}
for _, line in ipairs({ LOOT_ITEM_SELF or "", LOOT_ITEM_PUSHED_SELF or "", LOOT_ITEM_BONUS_ROLL_SELF or "" }) do
  local before = line:match("^(.-)%%s")
  if before and before ~= "" then MINE[#MINE + 1] = before end
end
ns.On("CHAT_MSG_LOOT", function(text)
  text = C(text)
  if type(text) ~= "string" then return end
  local mine = false
  for _, before in ipairs(MINE) do if text:sub(1, #before) == before then mine = true end end
  local id = mine and tonumber(text:match("|Hitem:(%d+)"))
  if not id then return end
  local quality = C_Item and C(ns.SafeCall(C_Item.GetItemQualityByID, id))
  if type(quality) ~= "number" or quality < 4 or quality > 5 then return end   -- not heirlooms and tokens
  ns.CleanPicture(ns.Remember("loot", { id = id, name = S(text:match("|h%[(.-)%]|h")), quality = quality }, false), 0.8)
end)

ns.On("QUEST_TURNED_IN", function(questID)
  local title = C_QuestLog and C_QuestLog.GetTitleForQuestID and S(ns.SafeCall(C_QuestLog.GetTitleForQuestID, questID))
  ns.Remember("quest", { id = C(questID), name = title }, false)
end)

ns.On("PLAYER_SPECIALIZATION_CHANGED", function(unit)
  if unit and unit ~= "player" then return end
  ns.Debounce("specnote", 1, function()
    local snap = ns.TakeSnapshot and ns.TakeSnapshot("spec")
    local spec = snap and snap.character.spec
    if spec then ns.Remember("spec", { name = spec.name }, false) end
  end)
end)

-- Your words outrank anything the API says.
ns.Command("note", "<text>: a line in your journal", function(text)
  text = ns.CleanText(text, 500)
  if not text then ns.Print("write something after /altstar note.") return end
  ns.Remember("note", { text = text }, false)
  ns.Print("noted.")
end)

ns.Command("mark", "[text]: a note with a picture", function(text)
  ns.Remember("mark", { text = ns.CleanText(text, 500) }, true)
  ns.Print("marked.")
end)

ns.Command("journal", "on|off: remember moments", function(arg)
  if arg == "on" or arg == "off" then AltstarDB.settings.journal = (arg == "on") end
  ns.Print("the journal is " .. (ns.Setting("journal") and "on" or "off") .. ".")
end)
