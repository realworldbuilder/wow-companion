-- The snapshot: who the character is right now. Spec, talents (with the game's own descriptions), gear, stats and
-- every filled action button with its keybind. Taken out of combat, a moment after anything relevant changes.
local _, ns = ...

local C, S, R = ns.Clean, ns.CleanString, ns.Round

local function spellName(id)
  if C_Spell and C_Spell.GetSpellName then return S(ns.SafeCall(C_Spell.GetSpellName, id)) end
  return S((ns.SafeCall(GetSpellInfo, id)))
end

local function spellDesc(id)
  if C_Spell and C_Spell.GetSpellDescription then return ns.CleanText(ns.SafeCall(C_Spell.GetSpellDescription, id), 600) end
  return nil
end

local function spellIcon(id)
  if C_Spell and C_Spell.GetSpellTexture then return C(ns.SafeCall(C_Spell.GetSpellTexture, id)) end
  return nil
end

-- Character -------------------------------------------------------------------------------------------------------

local function specInfo()
  local index
  if C_SpecializationInfo and C_SpecializationInfo.GetSpecialization then
    index = ns.SafeCall(C_SpecializationInfo.GetSpecialization)
  end
  if not index and GetSpecialization then index = ns.SafeCall(GetSpecialization) end
  if not index then return nil end
  local get = (C_SpecializationInfo and C_SpecializationInfo.GetSpecializationInfo) or GetSpecializationInfo
  local id, name, _, icon, role = ns.SafeCall(get, index)
  -- 0 while the game is still loading the character or already logging out
  if not C(id) or id == 0 then return nil end
  return { id = C(id), name = S(name), icon = C(icon), role = S(role) }
end

local function character()
  local c = {}
  c.name = S(ns.SafeCall(UnitName, "player"))
  c.realm = S(ns.SafeCall(GetRealmName))
  c.level = C(ns.SafeCall(UnitLevel, "player"))
  local race, raceFile = ns.SafeCall(UnitRace, "player")
  c.race, c.raceFile = S(race), S(raceFile)
  local class, classFile, classId = ns.SafeCall(UnitClass, "player")
  c.class, c.classFile, c.classId = S(class), S(classFile), C(classId)
  c.sex = C(ns.SafeCall(UnitSex, "player"))
  c.faction = S((ns.SafeCall(UnitFactionGroup, "player")))
  c.guild = S((ns.SafeCall(GetGuildInfo, "player")))
  if GetTitleName and GetCurrentTitle then
    local title = ns.SafeCall(GetCurrentTitle)
    if title and title > 0 then c.title = S(ns.SafeCall(GetTitleName, title)) end
  end
  local overall, equipped = ns.SafeCall(GetAverageItemLevel)
  c.ilvl, c.ilvlEquipped = R(overall, 1), R(equipped, 1)
  c.spec = specInfo()
  if GetAchievementPoints then c.achievementPoints = C(ns.SafeCall(GetAchievementPoints)) end
  if C_MountJournal and C_MountJournal.GetNumDisplayedMounts then
    local ids = ns.SafeCall(C_MountJournal.GetMountIDs)
    if type(ids) == "table" then
      local owned = 0
      for _, id in ipairs(ids) do
        local _, _, _, _, _, _, _, _, _, _, collected = ns.SafeCall(C_MountJournal.GetMountInfoByID, id)
        if collected then owned = owned + 1 end
      end
      c.mounts = owned
    end
  end
  local played = CompanionDB and CompanionDB.characters[ns.Key() or ""]
  if played and played.playedTotal then c.playedTotal = played.playedTotal end
  return c
end

-- Stats --------------------------------------------------------------------------------------------------------

local STAT_NAMES = { "Strength", "Agility", "Stamina", "Intellect" }

local function stats()
  local s = {}
  for i, name in ipairs(STAT_NAMES) do
    local _, value = ns.SafeCall(UnitStat, "player", i)
    s[name:lower()] = C(value)
  end
  local _, armor = ns.SafeCall(UnitArmor, "player")
  s.armor = C(armor)
  s.health = C(ns.SafeCall(UnitHealthMax, "player"))
  s.crit = R(ns.SafeCall(GetCritChance), 2)
  s.haste = R(ns.SafeCall(GetHaste), 2)
  s.mastery = R(ns.SafeCall(GetMasteryEffect), 2)
  if GetCombatRatingBonus and GetVersatilityBonus and CR_VERSATILITY_DAMAGE_DONE then
    local a = ns.SafeCall(GetCombatRatingBonus, CR_VERSATILITY_DAMAGE_DONE) or 0
    local b = ns.SafeCall(GetVersatilityBonus, CR_VERSATILITY_DAMAGE_DONE) or 0
    s.versatility = R(a + b, 2)
  end
  return s
end

-- Gear ---------------------------------------------------------------------------------------------------------

local SLOTS = {
  { "head", 1 }, { "neck", 2 }, { "shoulder", 3 }, { "back", 15 }, { "chest", 5 }, { "shirt", 4 }, { "tabard", 19 },
  { "wrist", 9 }, { "hands", 10 }, { "waist", 6 }, { "legs", 7 }, { "feet", 8 }, { "finger1", 11 }, { "finger2", 12 },
  { "trinket1", 13 }, { "trinket2", 14 }, { "mainHand", 16 }, { "offHand", 17 },
}
ns.GEAR_SLOTS = SLOTS

-- item:id:enchant:gem1:gem2:gem3:gem4:suffix:unique:level:spec:modMask:context:numBonus:bonus...
local function parseLink(link)
  local s = type(link) == "string" and link:match("item:([%-%d:]+)")
  if not s then return nil end
  local f = {}
  for part in (s .. ":"):gmatch("([^:]*):") do table.insert(f, tonumber(part) or 0) end
  local out = { id = f[1], enchant = (f[2] or 0) > 0 and f[2] or nil }
  local gems = {}
  for i = 3, 6 do if (f[i] or 0) > 0 then table.insert(gems, f[i]) end end
  if #gems > 0 then out.gems = gems end
  local n = f[13] or 0
  if n > 0 then
    local bonus = {}
    for i = 14, 13 + n do if f[i] then table.insert(bonus, f[i]) end end
    out.bonus = bonus
  end
  return out
end

local function gear()
  local list = {}
  for _, slot in ipairs(SLOTS) do
    local link = ns.SafeCall(GetInventoryItemLink, "player", slot[2])
    local item = parseLink(C(link))
    if item and item.id and item.id > 0 then
      item.slot = slot[1]
      local name, _, quality = ns.SafeCall(C_Item and C_Item.GetItemInfo or GetItemInfo, link)
      item.name, item.quality = S(name), C(quality)
      if C_Item and C_Item.GetDetailedItemLevelInfo then
        item.ilvl = C(ns.SafeCall(C_Item.GetDetailedItemLevelInfo, link))
      end
      item.icon = C(ns.SafeCall(GetInventoryItemTexture, "player", slot[2]))
      table.insert(list, item)
    end
  end
  return list
end

-- Talents ------------------------------------------------------------------------------------------------------
-- Every node with points in it, sorted into class / spec / hero by the currency it costs, plus the loadout's
-- import string so the app can link the full tree on Wowhead.

-- Every saved loadout of every spec of the class, with its import string. The client only has the active spec's
-- node data loaded, so another spec's string often comes back nil or as a stub; then the previous snapshot's string
-- for that configID is kept (it was read when that spec was active).
local function loadouts(previous)
  if not (C_ClassTalents and C_Traits and C_ClassTalents.GetConfigIDsBySpecID and C_Traits.GetConfigInfo
    and C_Traits.GenerateImportString) then return nil end
  local _, _, classId = ns.SafeCall(UnitClass, "player")
  classId = C(classId)
  if not classId then return nil end
  local count = (C_SpecializationInfo and C_SpecializationInfo.GetNumSpecializationsForClassID)
    or GetNumSpecializationsForClassID
  local info = (C_SpecializationInfo and C_SpecializationInfo.GetSpecializationInfo) or GetSpecializationInfo
  local n = C(ns.SafeCall(count, classId))
  if type(n) ~= "number" or n < 1 then return nil end
  local kept = {}
  for _, l in ipairs(type(previous) == "table" and previous or {}) do
    if l.configID and l.importString then kept[l.configID] = l.importString end
  end
  local list = {}
  for i = 1, n do
    local specID, specName = ns.SafeCall(info, i)
    specID = C(specID)
    if specID and specID > 0 then
      local ids = ns.SafeCall(C_ClassTalents.GetConfigIDsBySpecID, specID)
      local selected = C_ClassTalents.GetLastSelectedSavedConfigID
        and C(ns.SafeCall(C_ClassTalents.GetLastSelectedSavedConfigID, specID))
      for _, configID in ipairs(type(ids) == "table" and ids or {}) do
        configID = C(configID)
        if configID then
          local config = ns.SafeCall(C_Traits.GetConfigInfo, configID)
          local str = S(ns.SafeCall(C_Traits.GenerateImportString, configID))
          if not str or #str < 20 then str = kept[configID] end
          table.insert(list, {
            configID = configID, name = config and S(config.name), spec = S(specName), specID = specID,
            importString = str, active = (selected == configID) or nil,
          })
        end
      end
    end
  end
  return list
end

local function talents(previous)
  if not (C_ClassTalents and C_Traits and C_ClassTalents.GetActiveConfigID) then return nil end
  local configID = ns.SafeCall(C_ClassTalents.GetActiveConfigID)
  if not C(configID) then return nil end
  local t = { nodes = {} }
  t.importString = S(ns.SafeCall(C_Traits.GenerateImportString, configID))
  local spec = specInfo()
  if spec and C_ClassTalents.GetLastSelectedSavedConfigID then
    local saved = ns.SafeCall(C_ClassTalents.GetLastSelectedSavedConfigID, spec.id)
    local info = saved and ns.SafeCall(C_Traits.GetConfigInfo, saved)
    if info then t.loadout = S(info.name) end
  end
  t.loadouts = loadouts(previous)
  if C_ClassTalents.GetActiveHeroTalentSpec then
    local sub = ns.SafeCall(C_ClassTalents.GetActiveHeroTalentSpec)
    local info = sub and ns.SafeCall(C_Traits.GetSubTreeInfo, configID, sub)
    if info then t.hero = S(info.name) end
  end
  local config = ns.SafeCall(C_Traits.GetConfigInfo, configID)
  local treeID = config and config.treeIDs and config.treeIDs[1]
  if not treeID then return t end
  -- the tree's currencies come back class first, then spec
  local currencyKind = {}
  local currencies = ns.SafeCall(C_Traits.GetTreeCurrencyInfo, configID, treeID, false)
  if type(currencies) == "table" then
    if currencies[1] then currencyKind[currencies[1].traitCurrencyID] = "class" end
    if currencies[2] then currencyKind[currencies[2].traitCurrencyID] = "spec" end
  end
  local nodes = ns.SafeCall(C_Traits.GetTreeNodes, treeID) or {}
  for _, nodeID in ipairs(nodes) do
    local node = ns.SafeCall(C_Traits.GetNodeInfo, configID, nodeID)
    local rank = node and C(node.activeRank) or 0
    if node and rank > 0 and node.activeEntry and node.activeEntry.entryID then
      local entry = ns.SafeCall(C_Traits.GetEntryInfo, configID, node.activeEntry.entryID)
      local def = entry and entry.definitionID and ns.SafeCall(C_Traits.GetDefinitionInfo, entry.definitionID)
      local spellID = def and C(def.spellID)
      if spellID then
        local kind = "spec"
        if node.subTreeID then
          kind = "hero"
        else
          local costs = ns.SafeCall(C_Traits.GetNodeCost, configID, nodeID)
          local cost = type(costs) == "table" and costs[1]
          if cost and currencyKind[cost.ID] then kind = currencyKind[cost.ID] end
        end
        -- the free starting nodes cost nothing; they are part of the tree anyway
        if not (node.ranksPurchased and node.ranksPurchased == 0 and kind ~= "hero") then
          table.insert(t.nodes, {
            spellID = spellID, name = spellName(spellID) or S(def.overrideName), rank = rank,
            maxRank = C(node.maxRanks), kind = kind, icon = spellIcon(spellID), desc = spellDesc(spellID),
          })
        end
      end
    end
  end
  return t
end

-- Action bars --------------------------------------------------------------------------------------------------
-- Action slots are fixed per bar; the main bar also has a page per form or stance ("bonus bar"). Each button's
-- binding comes from its binding command, so the page can show "Shift-Q" without guessing.

local BARS = {
  { id = "main", binding = "ACTIONBUTTON", first = 1 },
  { id = "bar2", binding = "MULTIACTIONBAR1BUTTON", first = 61 },
  { id = "bar3", binding = "MULTIACTIONBAR2BUTTON", first = 49 },
  { id = "bar4", binding = "MULTIACTIONBAR3BUTTON", first = 25 },
  { id = "bar5", binding = "MULTIACTIONBAR4BUTTON", first = 37 },
  { id = "bar6", binding = "MULTIACTIONBAR5BUTTON", first = 145 },
  { id = "bar7", binding = "MULTIACTIONBAR6BUTTON", first = 157 },
  { id = "bar8", binding = "MULTIACTIONBAR7BUTTON", first = 169 },
}

-- Bonus bar offset → name, per class. The main bar shows page 6 + offset while in that form.
local FORMS = {
  DRUID = { [1] = "Cat Form", [2] = "Prowl", [3] = "Bear Form", [4] = "Moonkin Form" },
  ROGUE = { [1] = "Stealth" },
  WARRIOR = { [1] = "Battle Stance", [2] = "Defensive Stance" },
  PRIEST = { [1] = "Shadowform" },
}

local function action(slot)
  if not (HasAction and ns.SafeCall(HasAction, slot)) then return nil end
  local kind, id, sub = ns.SafeCall(GetActionInfo, slot)
  kind, id = S(kind), C(id)
  if not kind then return nil end
  local a = { kind = kind, id = id }
  if kind == "spell" and id then
    a.name, a.icon, a.desc = spellName(id), spellIcon(id), spellDesc(id)
  elseif kind == "item" and id then
    local name, _, quality = ns.SafeCall(C_Item and C_Item.GetItemInfo or GetItemInfo, id)
    a.name, a.quality = S(name), C(quality)
    a.icon = C(ns.SafeCall(C_Item and C_Item.GetItemIconByID or GetItemIcon, id))
  elseif kind == "macro" and id then
    local name, icon, body = ns.SafeCall(GetMacroInfo, id)
    a.name, a.icon, a.body = S(name), C(icon), ns.CleanText(body, 255)
    local spell = ns.SafeCall(GetMacroSpell, id)
    if C(spell) then a.spellID = spell; a.desc = spellDesc(spell) end
  elseif kind == "summonmount" and id then
    local name, mountSpell, icon = ns.SafeCall(C_MountJournal.GetMountInfoByID, id)
    a.name, a.icon, a.spellID = S(name), C(icon), C(mountSpell)
  elseif kind == "companion" and id then
    -- a mount dragged from the spellbook era: the id is the mount's summon spell
    local mountID = C_MountJournal and C_MountJournal.GetMountFromSpell and C(ns.SafeCall(C_MountJournal.GetMountFromSpell, id))
    local name, _, icon = mountID and ns.SafeCall(C_MountJournal.GetMountInfoByID, mountID)
    a.kind, a.id, a.spellID = "summonmount", mountID or id, id
    a.name, a.icon = S(name) or spellName(id), C(icon) or spellIcon(id)
  else
    a.icon = C(ns.SafeCall(GetActionTexture, slot))
    a.name = S(ns.SafeCall(GetActionText, slot))
  end
  if S(sub) then a.sub = S(sub) end
  return a
end

local function bindingFor(command)
  local key = ns.SafeCall(GetBindingKey, command)
  return S(key)
end

local function readPage(firstSlot, bindingPrefix)
  local buttons = {}
  for i = 1, 12 do
    local a = action(firstSlot + i - 1)
    if a then
      a.button = i
      a.key = bindingFor(bindingPrefix .. i)
      table.insert(buttons, a)
    end
  end
  return buttons
end

local function bars(classFile)
  local out = {}
  for _, bar in ipairs(BARS) do
    local buttons = readPage(bar.first, bar.binding)
    if #buttons > 0 then table.insert(out, { id = bar.id, buttons = buttons }) end
  end
  -- form and stance pages of the main bar
  local forms = FORMS[classFile or ""] or {}
  for offset = 1, 4 do
    local buttons = readPage((6 + offset - 1) * 12 + 1, "ACTIONBUTTON")
    if #buttons > 0 then
      table.insert(out, { id = "form" .. offset, form = forms[offset] or ("Form " .. offset), buttons = buttons })
    end
  end
  local current = ns.SafeCall(GetBonusBarOffset)
  return out, C(current)
end

-- The snapshot -------------------------------------------------------------------------------------------------

local retries = 0

function ns.TakeSnapshot(reason)
  local me = ns.Me()
  if not me then return nil end
  local snap = { takenAt = time(), reason = reason, addonVersion = ns.VERSION }
  snap.character = character()
  -- Without a spec the game is not ready (loading in, or logging out): keep the last good snapshot, and while
  -- loading in, look again in a few seconds.
  if not snap.character.spec then
    if reason ~= "logout" and retries < 5 and C_Timer then
      retries = retries + 1
      C_Timer.After(3, function() ns.WhenSafe(function() ns.TakeSnapshot(reason) end) end)
    end
    return me.snapshot
  end
  retries = 0
  snap.stats = stats()
  snap.gear = gear()
  snap.talents = talents(me.snapshot and me.snapshot.talents and me.snapshot.talents.loadouts)
  snap.bars, snap.formOffset = bars(snap.character.classFile)
  if ns.ReadProgress then snap.progress = ns.ReadProgress(me.snapshot and me.snapshot.progress) end
  if ns.GuideForSnapshot then snap.guide = ns.GuideForSnapshot(snap) end
  me.snapshot = snap
  if ns.CaptureMog then pcall(ns.CaptureMog, me) end
  return snap
end

local function soon(reason)
  ns.Debounce("snapshot", 2, function() ns.TakeSnapshot(reason) end)
end

ns.OnLogin = function() soon("login") end
for _, event in ipairs({
  "PLAYER_LEVEL_UP", "PLAYER_SPECIALIZATION_CHANGED", "TRAIT_CONFIG_UPDATED", "PLAYER_EQUIPMENT_CHANGED",
  "ACTIONBAR_SLOT_CHANGED", "UPDATE_BINDINGS", "ACTIVE_COMBAT_CONFIG_CHANGED",
}) do
  ns.On(event, function() soon(event) end)
end
-- logging out writes the file; one last read so it is never stale
ns.On("PLAYER_LOGOUT", function()
  if not (InCombatLockdown and InCombatLockdown()) then pcall(ns.TakeSnapshot, "logout") end
end)
ns.On("TIME_PLAYED_MSG", function(total)
  local me = ns.Me()
  if me and C(total) then me.playedTotal = total end
end)

ns.Command("snap", "take the snapshot now", function()
  ns.WhenSafe(function()
    local snap = ns.TakeSnapshot("command")
    if not snap then return end
    local buttons = 0
    for _, bar in ipairs(snap.bars or {}) do buttons = buttons + #bar.buttons end
    ns.Print(("snapshot: %s, %d talents, %d items, %d buttons. /reload or log out to write it."):format(
      snap.character.spec and snap.character.spec.name or "no spec", snap.talents and #snap.talents.nodes or 0,
      #snap.gear, buttons))
  end)
end)
