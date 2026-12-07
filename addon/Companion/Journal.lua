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
  ns.Remember("zone", { mapID = mapID }, ns.Setting("zoneShots"))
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
  ns.Remember("death", nil, false)
end)

ns.On("NEW_MOUNT_ADDED", function(mountID)
  local name = C_MountJournal and S((ns.SafeCall(C_MountJournal.GetMountInfoByID, mountID)))
  ns.Remember("mount", { id = C(mountID), name = name }, false)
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
  if not text then ns.Print("write something after /companion note.") return end
  ns.Remember("note", { text = text }, false)
  ns.Print("noted.")
end)

ns.Command("mark", "[text]: a note with a picture", function(text)
  ns.Remember("mark", { text = ns.CleanText(text, 500) }, true)
  ns.Print("marked.")
end)

ns.Command("journal", "on|off: remember moments", function(arg)
  if arg == "on" or arg == "off" then CompanionDB.settings.journal = (arg == "on") end
  ns.Print("the journal is " .. (ns.Setting("journal") and "on" or "off") .. ".")
end)
