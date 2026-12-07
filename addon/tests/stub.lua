-- A stub WoW client, just enough to load Companion and play a short evening as Scarletfire (level 22 Feral Druid).
-- Frames accept any method; the APIs the addon reads answer from the tables below.
unpack = unpack or table.unpack
-- a fixed evening (2026-11-01, from 21:00 local) so the fixtures are the same on every run; each read moves 7 s
local clock = os.time({ year = 2026, month = 11, day = 1, hour = 21, min = 0, sec = 0 })
function time() clock = clock + 7; return clock end
function date(fmt, t) return os.date(fmt, t or clock) end

local stub = { events = {}, frames = {}, screenshots = 0, combat = false, timers = {} }

-- Frames -------------------------------------------------------------------------------------------------------
local Widget = {}
Widget.__index = function(self, key)
  local own = rawget(Widget, key)
  if own then return own end
  return function() return nil end
end
function Widget.new(kind) return setmetatable({ kind = kind, shown = true, scripts = {} }, Widget) end
function Widget:RegisterEvent(e) stub.events[e] = stub.events[e] or {}; table.insert(stub.events[e], self) end
function Widget:SetScript(name, fn) self.scripts[name] = fn end
function Widget:GetScript(name) return self.scripts[name] end
function Widget:CreateTexture() return Widget.new("Texture") end
function Widget:CreateFontString() return Widget.new("FontString") end
function Widget:Show() self.shown = true; if self.scripts.OnShow then self.scripts.OnShow(self) end end
function Widget:Hide() self.shown = false end
function Widget:IsShown() return self.shown end
function Widget:SetShown(v) self.shown = v and true or false end
function Widget:GetStringHeight() return 14 end
function Widget:SetText(t) self.text = t end
function Widget:GetText() return self.text end

function CreateFrame(kind) local f = Widget.new(kind); table.insert(stub.frames, f); return f end
UIParent = Widget.new("Frame")
DEFAULT_CHAT_FRAME = { lines = {}, AddMessage = function(self, m) table.insert(self.lines, m) end }
UISpecialFrames = {}
tinsert = table.insert
BackdropTemplateMixin = {}
SlashCmdList = {}
C_Timer = { After = function(_, fn) table.insert(stub.timers, fn) end }
function InCombatLockdown() return stub.combat end
function IsMacClient() return true end
function ReloadUI() stub.reloaded = true end
function Screenshot() stub.screenshots = stub.screenshots + 1 end
-- the client's uptime clock does not move unless the test moves it (chat dedupe reads it)
stub.gameTime = 1000
function GetTime() return stub.gameTime end
function issecretvalue() return false end

-- The character ------------------------------------------------------------------------------------------------
function UnitName() return "Scarletfire" end
function GetRealmName() return "Moon Guard" end
stub.level = 22
function UnitLevel() return stub.level end
function UnitRace() return "Night Elf", "NightElf", 4 end
function UnitClass() return "Druid", "DRUID", 11 end
function UnitSex() return 3 end
function UnitFactionGroup() return "Alliance", "Alliance" end
function GetGuildInfo() return nil end
function GetAverageItemLevel() return 12.4, 12.1, 12.1 end
function GetAchievementPoints() return 1250 end
-- the real client answers 0 while loading in and logging out
stub.specReady = true
local SPECS = {
  { 102, "Balance", 136096, "DAMAGER" }, { 103, "Feral", 132115, "DAMAGER" },
  { 104, "Guardian", 132276, "TANK" }, { 105, "Restoration", 136041, "HEALER" },
}
C_SpecializationInfo = {
  GetSpecialization = function() return 2 end,
  GetSpecializationInfo = function(i)
    if not stub.specReady then return 0 end
    local s = SPECS[i]
    if s then return s[1], s[2], "", s[3], s[4] end
  end,
  GetNumSpecializationsForClassID = function(classID) if classID == 11 then return 4 end return 0 end,
}
local STATS = { 10, 104, 966, 18 }
function UnitStat(_, i) return STATS[i], STATS[i] end
function UnitArmor() return 52, 52 end
function UnitHealthMax() return 5790 end
function GetCritChance() return 12.04 end
function GetHaste() return 4.1 end
function GetMasteryEffect() return 23.2 end
CR_VERSATILITY_DAMAGE_DONE = 29
function GetCombatRatingBonus() return 3.0 end
function GetVersatilityBonus() return 0 end

-- Spells, with the game's own descriptions -----------------------------------------------------------------------
local SPELLS = {
  [5221] = { "Shred", 136231, "Shred the target, causing 428 Physical damage to the target. Awards 1 combo point." },
  [1822] = { "Rake", 132122, "Rake the target for 70 Bleed damage and an additional 435 Bleed damage over 15 sec. Awards 1 combo point." },
  [1079] = { "Rip", 132152, "Finishing move that causes Bleed damage over time. Lasts longer per combo point." },
  [22568] = { "Ferocious Bite", 132127, "Finishing move that causes Physical damage per combo point and consumes up to 25 additional Energy to increase damage by up to 100%." },
  [106785] = { "Swipe", 134296, "Swipe nearby enemies, inflicting Physical damage. Awards 1 combo point." },
  [285381] = { "Primal Wrath", 1392547, "Finishing move that deals instant damage and applies Rip to all enemies within 10 yards." },
  [5217] = { "Tiger's Fury", 132242, "Instantly restores 50 Energy, and increases the damage of all your attacks by 15% for their full duration." },
  [106830] = { "Thrash", 451161, "Strikes all nearby enemies, dealing damage and an additional Bleed over time." },
  [5215] = { "Prowl", 514640, "Shift into Cat Form and enter stealth." },
  [8936] = { "Regrowth", 136085, "Heals a friendly target, then heals a smaller amount over 6 sec." },
  [1850] = { "Dash", 132120, "Shift into Cat Form and increase your movement speed by 60% for 10 sec." },
  [22812] = { "Barkskin", 136097, "Your skin becomes as tough as bark, reducing all damage you take by 20% for 12 sec." },
  [33917] = { "Mangle", 132135, "Mangle the target for Physical damage. Generates 8 Rage." },
  [77758] = { "Thrash", 451161, "Strikes all nearby enemies, dealing damage and an additional Bleed over time. Generates 5 Rage." },
  [8921] = { "Moonfire", 136096, "A quick beam of lunar light burns the enemy for Arcane damage and then additional damage over time." },
  [6795] = { "Growl", 132270, "Taunts the target to attack you." },
  [22842] = { "Frenzied Regeneration", 132091, "Heals you for 32% health over 3 sec." },
  [768] = { "Cat Form", 132115, "Shapeshift into Cat Form." },
  [5487] = { "Bear Form", 132276, "Shapeshift into Bear Form." },
  [783] = { "Travel Form", 132144, "Shapeshift into a travel form appropriate to your current location." },
  [1126] = { "Mark of the Wild", 136078, "Infuses your party with the power of the wild, increasing Versatility by 3% for 1 hour." },
  [339] = { "Entangling Roots", 136100, "Roots the target in place for 30 sec." },
  [20484] = { "Rebirth", 136080, "Returns the spirit to the body, restoring a dead target to life." },
  [50769] = { "Revive", 132132, "Returns the spirit to the body, restoring a dead target to life. Cannot be cast in combat." },
  [58984] = { "Shadowmeld", 132089, "Activate to slip into the shadows, reducing the chance for enemies to detect your presence." },
  [5176] = { "Wrath", 535045, "Hurl a ball of energy at the target, dealing Nature damage." },
  -- talents
  [16864] = { "Omen of Clarity", 136017, "Your auto attacks have a chance to cause a Clearcasting state." },
  [202021] = { "Predator", 1408833, "Tiger's Fury lasts 5 sec longer." },
  [131768] = { "Feline Swiftness", 236156, "Increases your movement speed by 15%." },
  [327993] = { "Improved Barkskin", 136097, "Barkskin's duration is increased by 4 sec." },
  [301768] = { "Verdant Heart", 1033490, "Frenzied Regeneration and Barkskin increase all healing received by 20%." },
  [390772] = { "Pouncing Strikes", 132122, "While stealthed, Rake will also stun the target for 4 sec, and deal 60% increased damage for its full duration." },
}
local function spell(id) return SPELLS[id] end
C_Spell = {
  GetSpellName = function(id) return spell(id) and spell(id)[1] end,
  GetSpellTexture = function(id) return spell(id) and spell(id)[2] end,
  GetSpellDescription = function(id) return spell(id) and spell(id)[3] end,
}

-- Action bars: Scarletfire's real layout (caster page, Cat Form, Bear Form, Shift and Ctrl bars) -------------------
local ACTIONS = {}
local function page(first, list) for i, a in pairs(list) do ACTIONS[first + i - 1] = a end end
local S = function(id) return { "spell", id } end
page(1, { S(5176), S(8921), S(8936), S(339), S(1850), [6] = { "companion", 368896, "MOUNT" }, [10] = S(58984), [11] = { "macro", 1 } })
page(73, { S(5221), S(1822), S(1079), S(22568), S(106785), [6] = S(285381), [7] = S(5217), [8] = S(106830),
  [9] = S(5215), [10] = S(8936), [11] = S(1850), [12] = S(22812) })
page(97, { S(33917), S(77758), S(106785), S(8921), S(6795), [6] = S(22842), [7] = S(8936), [8] = S(22812) })
page(61, { S(768), S(5487), S(783), S(22812), S(1126), S(339), S(8921), S(20484), [11] = S(22842), [12] = S(50769) })
page(49, { { "item", 6948 }, { "summonmount", 1795 }, { "macro", 1 }, S(58984), { "summonmount", 129 } })
function HasAction(slot) return ACTIONS[slot] ~= nil end
function GetActionInfo(slot) local a = ACTIONS[slot]; if a then return a[1], a[2], a[3] end end
function GetActionTexture() return 134400 end
function GetActionText() return nil end
function GetBonusBarOffset() return 1 end
local MAIN = { "1", "2", "3", "4", "5", "Q", "E", "R", "F", "G", "T", "Z" }
local BINDS = {}
for i, k in ipairs(MAIN) do
  BINDS["ACTIONBUTTON" .. i] = k
  BINDS["MULTIACTIONBAR1BUTTON" .. i] = "SHIFT-" .. k
  BINDS["MULTIACTIONBAR2BUTTON" .. i] = "CTRL-" .. k
end
function GetBindingKey(command) return BINDS[command] end
function GetMacroInfo(id) if id == 1 then return "Recuperate", 136081, "#showtooltip\n/cast Recuperate" end end
function GetMacroSpell() return nil end
local MOUNTS = { [1590] = { "Renewed Proto-Drake", 368896, 4622495 }, [1795] = { "Cerulean Prideclaw", 0, 132185 }, [129] = { "Golden Gryphon", 32235, 132239 } }
C_MountJournal = {
  GetMountInfoByID = function(id)
    local m = MOUNTS[id]
    if m then return m[1], m[2], m[3], false, true, 0, false, false, 1, false, true end
  end,
  GetMountIDs = function() return { 1590, 1795, 129 } end,
  GetMountFromSpell = function(spellID) if spellID == 368896 then return 1590 end end,
  GetNumDisplayedMounts = function() return 3 end,
}

-- Gear: the pieces equipped tonight. Item ids here are made up (the stub has no item database).
local GEAR = {
  [1] = { 990001, "Crown of Roaring Storms", 3, 19 }, [3] = { 990002, "Field Scout's Shoulders", 2, 13 },
  [5] = { 990003, "Rugged Leather Harness", 2, 12 }, [7] = { 990004, "Patched Pants", 3, 21 },
  [8] = { 990005, "Gnollbreaker's Boots", 2, 20 }, [9] = { 990006, "Frontier Bracer", 2, 19 },
  [10] = { 990007, "Field Scout's Gloves", 2, 13 }, [11] = { 990008, "Carved Bone Band", 2, 15 },
  [15] = { 990009, "Fireproof Drape", 3, 19 }, [16] = { 990010, "Field Tested Spear", 2, 19 },
}
local function link(slot)
  local g = GEAR[slot]
  if not g then return nil end
  return ("|cff1eff00|Hitem:%d::::::::22:103:::1:6654:::::|h[%s]|h|r"):format(g[1], g[2])
end
function GetInventoryItemLink(_, slot) return link(slot) end
function GetInventoryItemID(_, slot) return GEAR[slot] and GEAR[slot][1] end
function GetInventoryItemTexture() return 134400 end
C_Item = {
  GetItemInfo = function(x)
    if x == 6948 then return "Hearthstone", nil, 1 end
    for _, g in pairs(GEAR) do if type(x) == "string" and x:find(tostring(g[1]), 1, true) then return g[2], x, g[3] end end
  end,
  GetDetailedItemLevelInfo = function(x)
    for _, g in pairs(GEAR) do if type(x) == "string" and x:find(tostring(g[1]), 1, true) then return g[4] end end
  end,
  GetItemIconByID = function() return 134414 end,
}

-- Talents: Scarletfire's tree after tonight (class currency 1, spec currency 2) ---------------------------------
local NODES = {
  { 16864, "spec" }, { 202021, "spec" }, { 285381, "spec" }, { 390772, "spec" },
  { 131768, "class" }, { 327993, "class" }, { 301768, "class" },
}
-- saved loadouts: Feral has two (8 is the one selected), Guardian one whose tree is not loaded
local LOADOUTS = { [8] = "Default Loadout", [9] = "Dungeon Bleed", [12] = "Tank Night" }
C_ClassTalents = {
  GetActiveConfigID = function() return 7 end,
  GetLastSelectedSavedConfigID = function(specID) if specID == 103 then return 8 end return nil end,
  GetActiveHeroTalentSpec = function() return nil end,
  GetConfigIDsBySpecID = function(specID) return ({ [103] = { 8, 9 }, [104] = { 12 } })[specID] or {} end,
}
local IMPORT = "CcGAAAAAAAAAAAAAAAAAAAAAAAzMzMzMmZmZmZmlZmBAAAAAgZGzMbzMzYGAAAAAAMzMjhZGAA"
C_Traits = {
  GenerateImportString = function(id) if id == 12 then return nil end return IMPORT .. tostring(id) end,
  GetConfigInfo = function(id) return { name = LOADOUTS[id], treeIDs = { 793 } } end,
  GetTreeCurrencyInfo = function() return { { traitCurrencyID = 1 }, { traitCurrencyID = 2 } } end,
  GetTreeNodes = function() local ids = {}; for i in ipairs(NODES) do ids[i] = i end; return ids end,
  GetNodeInfo = function(_, nodeID)
    return { activeRank = 1, maxRanks = 1, ranksPurchased = 1, activeEntry = { entryID = nodeID } }
  end,
  GetEntryInfo = function(_, entryID) return { definitionID = entryID } end,
  GetDefinitionInfo = function(defID) return { spellID = NODES[defID][1] } end,
  GetNodeCost = function(_, nodeID) return { { ID = NODES[nodeID][2] == "class" and 1 or 2, amount = 1 } } end,
  GetSubTreeInfo = function() return nil end,
}

-- The world ----------------------------------------------------------------------------------------------------
stub.map = { 37, "Elwynn Forest" }
C_Map = {
  GetBestMapForUnit = function() return stub.map[1] end,
  GetMapInfo = function(id) return { name = stub.map[2] } end,
}
function GetZoneText() return stub.map[2] end
function GetAchievementInfo(id) return id, "Level 20", 10, true, nil, nil, nil, "Reach level 20." end
function GetDifficultyInfo() return "Normal" end
C_QuestLog = { GetTitleForQuestID = function(id) return "Quest " .. id end }

-- Driving the client -------------------------------------------------------------------------------------------
function stub.fire(event, ...)
  for _, f in ipairs(stub.events[event] or {}) do
    if f.scripts.OnEvent then f.scripts.OnEvent(f, event, ...) end
  end
end
function stub.flush()
  while #stub.timers > 0 do
    local t = stub.timers
    stub.timers = {}
    for _, fn in ipairs(t) do fn() end
  end
end
function stub.load(dir, addonName)
  local ns = {}
  local toc = io.open(dir .. "/" .. addonName .. ".toc"):read("a")
  for line in toc:gmatch("[^\r\n]+") do
    if not line:match("^##") and line:match("%.lua$") then
      local path = dir .. "/" .. line:gsub("\\", "/")
      local chunk = assert(loadfile(path))
      chunk(addonName, ns)
    end
  end
  return ns
end
function stub.slash(text)
  local cmd, rest = text:match("^(/%S+)%s*(.*)$")
  for name, fn in pairs(SlashCmdList) do
    for i = 1, 3 do
      if _G["SLASH_" .. name .. i] == cmd then return fn(rest) end
    end
  end
  error("no slash command " .. cmd)
end

return stub
