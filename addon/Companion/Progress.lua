-- Progress: where the character stands in the current season and week. Level and rested XP, the Great Vault, Mythic+
-- rating, keystone and season bests, raid lockouts, renown, currencies, professions, the quest log and collections.
-- Saved as snapshot.progress. It has its own light reader, because these change far more often than talents or bars.
-- Nothing here opens a window, expands a header or changes a setting: collapsed groups are counted, not opened.
local _, ns = ...

local C, S, R = ns.Clean, ns.CleanString, ns.Round
local call = ns.SafeCall

local function some(list) return type(list) == "table" and #list > 0 and list or nil end
local function positive(v) v = C(v); return type(v) == "number" and v > 0 and v or nil end

local function weeklyReset()
  local left = C_DateAndTime and positive(call(C_DateAndTime.GetSecondsUntilWeeklyReset))
  return left and time() + left or nil
end

-- The Great Vault: three slots per row, each with its threshold, how far along it is and the item level it offers.
local function vault()
  if not C_WeeklyRewards then return nil end
  local kinds = Enum and Enum.WeeklyRewardChestThresholdType or {}
  local names = {}
  if kinds.Raid then names[kinds.Raid] = "raid" end
  if kinds.Activities then names[kinds.Activities] = "dungeon" end
  if kinds.World then names[kinds.World] = "world" end
  local out = {}
  local activities = call(C_WeeklyRewards.GetActivities)
  for _, a in ipairs(type(activities) == "table" and activities or {}) do
    local kind = names[C(a.type) or -1]
    if kind then
      local slot = { kind = kind, index = C(a.index), need = C(a.threshold), have = C(a.progress), level = C(a.level) }
      if slot.need and slot.have and slot.have >= slot.need then
        local link = C(call(C_WeeklyRewards.GetExampleRewardItemHyperlinks, a.id))
        if link and C_Item then slot.ilvl = positive(call(C_Item.GetDetailedItemLevelInfo, link)) end
      end
      out[#out + 1] = slot
    end
  end
  return some(out)
end

local function mythicPlus()
  if not (C_ChallengeMode and C_MythicPlus) then return nil end
  local out = { score = C(call(C_ChallengeMode.GetOverallDungeonScore)), season = positive(call(C_MythicPlus.GetCurrentSeason)), maps = {} }
  local level = positive(call(C_MythicPlus.GetOwnedKeystoneLevel))
  if level then
    local map = C(call(C_MythicPlus.GetOwnedKeystoneChallengeMapID))
    out.key = { level = level, map = map, name = map and S((call(C_ChallengeMode.GetMapUIInfo, map))) }
  end
  local maps = call(C_ChallengeMode.GetMapTable)
  for _, id in ipairs(type(maps) == "table" and maps or {}) do
    local name, _, limit, texture = call(C_ChallengeMode.GetMapUIInfo, id)
    if S(name) then
      local row = { id = C(id), name = S(name), limit = C(limit), icon = C(texture) }
      local timed, over = call(C_MythicPlus.GetSeasonBestForMap, id)
      timed, over = type(timed) == "table" and timed or nil, type(over) == "table" and over or nil
      -- the higher key counts, timed or not
      local best = timed
      if over and (not timed or (C(over.level) or 0) > (C(timed.level) or 0)) then best = over end
      if best then row.level, row.seconds, row.timed = C(best.level), C(best.durationSec), best == timed end
      local _, score = call(C_MythicPlus.GetSeasonBestAffixScoreInfoForMap, id)
      row.score = positive(score)
      out.maps[#out.maps + 1] = row
    end
  end
  if #out.maps == 0 and not out.key then return nil end
  return out
end

-- Raids and mythic dungeons saved this week, with each boss. An empty answer is a real one (nothing saved).
local function lockouts()
  if not GetNumSavedInstances then return nil end
  local n = C(call(GetNumSavedInstances))
  if type(n) ~= "number" then return nil end
  local out = {}
  for i = 1, n do
    local name, _, reset, _, locked, _, _, isRaid, _, difficulty, bosses, killed = call(GetSavedInstanceInfo, i)
    if S(name) and C(locked) then
      local row = { name = S(name), difficulty = S(difficulty), raid = C(isRaid) or nil, killed = C(killed), total = C(bosses),
        resetAt = positive(reset) and time() + C(reset) or nil, bosses = {} }
      for b = 1, C(bosses) or 0 do
        local boss, _, dead = call(GetSavedInstanceEncounterInfo, i, b)
        if S(boss) then row.bosses[#row.bosses + 1] = { name = S(boss), dead = C(dead) or nil } end
      end
      out[#out + 1] = row
    end
  end
  return out
end

-- Renown with the current expansion's factions.
local function renown()
  if not (C_MajorFactions and C_MajorFactions.GetMajorFactionIDs) then return nil end
  local expansion = GetExpansionLevel and C(call(GetExpansionLevel))
  local ids = call(C_MajorFactions.GetMajorFactionIDs, expansion)
  local out = {}
  for _, id in ipairs(type(ids) == "table" and ids or {}) do
    local f = call(C_MajorFactions.GetMajorFactionData, id)
    if type(f) == "table" and S(f.name) then
      out[#out + 1] = { id = C(id), name = S(f.name), level = C(f.renownLevel), max = positive(f.maxLevel),
        have = C(f.renownReputationEarned), need = positive(f.renownLevelThreshold), locked = C(f.isUnlocked) == false or nil,
        how = C(f.isUnlocked) == false and ns.CleanText(f.unlockDescription, 200) or nil, order = C(f.uiPriority) }
    end
  end
  return some(out)
end

local function currencies()
  if not (C_CurrencyInfo and C_CurrencyInfo.GetCurrencyListSize) then return nil end
  local out, group, collapsed = {}, nil, 0
  for i = 1, C(call(C_CurrencyInfo.GetCurrencyListSize)) or 0 do
    local c = call(C_CurrencyInfo.GetCurrencyListInfo, i)
    if type(c) == "table" and S(c.name) then
      if C(c.isHeader) then
        group = S(c.name)
        if C(c.isHeaderExpanded) == false then collapsed = collapsed + 1 end
      elseif not C(c.isTypeUnused) then
        out[#out + 1] = { id = C(c.currencyID), name = S(c.name), group = group, have = C(c.quantity), icon = C(c.iconFileID),
          quality = C(c.quality), max = positive(c.maxQuantity), week = positive(c.maxWeeklyQuantity) and C(c.quantityEarnedThisWeek) or nil,
          weekMax = positive(c.maxWeeklyQuantity), earned = C(c.useTotalEarnedForMaxQty) and C(c.totalEarned) or nil,
          shared = C(c.isAccountWide) or nil }
      end
    end
  end
  return some(out), collapsed
end

local function professions()
  if not (GetProfessions and GetProfessionInfo) then return nil end
  local out = {}
  local a, b, arch, fish, cook = call(GetProfessions)
  local function add(index, primary)
    if not C(index) then return end
    local name, icon, rank, max, _, _, _, bonus, _, _, tier = call(GetProfessionInfo, index)
    if S(name) then
      out[#out + 1] = { name = S(name), icon = C(icon), rank = C(rank), max = C(max), bonus = positive(bonus), tier = S(tier), primary = primary }
    end
  end
  add(a, true); add(b, true); add(cook); add(fish); add(arch)
  return some(out)
end

local MAX_QUESTS = 60
local function quests()
  if not (C_QuestLog and C_QuestLog.GetNumQuestLogEntries) then return nil end
  local shown, total = call(C_QuestLog.GetNumQuestLogEntries)
  if not positive(shown) then return nil end
  local out, zone = {}, nil
  for i = 1, C(shown) do
    local q = call(C_QuestLog.GetInfo, i)
    if type(q) == "table" and S(q.title) then
      if C(q.isHeader) then
        zone = S(q.title)
      elseif not C(q.isHidden) and #out < MAX_QUESTS then
        local id = C(q.questID)
        local row = { id = id, title = S(q.title), zone = zone, campaign = positive(q.campaignID) and true or nil,
          done = C(call(C_QuestLog.ReadyForTurnIn, id)) or nil, goals = {} }
        for _, o in ipairs(call(C_QuestLog.GetQuestObjectives, id) or {}) do
          if type(o) == "table" and S(o.text) and #row.goals < 6 then
            row.goals[#row.goals + 1] = { text = ns.CleanText(o.text, 160), done = C(o.finished) or nil }
          end
        end
        out[#out + 1] = row
      end
    end
  end
  return some(out), C(total)
end

local function collections()
  local out = {}
  if C_PetJournal and C_PetJournal.GetNumPets then
    local _, owned = call(C_PetJournal.GetNumPets)
    out.pets = C(owned)
  end
  if C_ToyBox and C_ToyBox.GetNumLearnedDisplayedToys then out.toys = C(call(C_ToyBox.GetNumLearnedDisplayedToys)) end
  return next(out) and out or nil
end

-- One section failing or coming back empty (loading in, logging out) never wipes what was read before.
function ns.ReadProgress(previous)
  local old = type(previous) == "table" and previous or {}
  local p = { at = time() }
  local max = positive(call(UnitXPMax, "player"))
  p.maxLevel = positive(call(GetMaxLevelForPlayerExpansion)) or old.maxLevel
  if max then
    p.xp, p.xpMax, p.rested = C(call(UnitXP, "player")), max, positive(call(GetXPExhaustion))
  else
    p.xp, p.xpMax, p.rested = old.xp, old.xpMax, old.rested
  end
  p.money = positive(call(GetMoney)) or old.money
  p.zone = S(call(GetRealZoneText)) or old.zone
  p.subzone = S(call(GetSubZoneText))
  p.hearth = S(call(GetBindLocation)) or old.hearth
  p.resetAt = weeklyReset() or old.resetAt
  p.vault = vault()
  -- a vault read last week says nothing about this one
  if not p.vault and old.vault and old.resetAt == p.resetAt then p.vault = old.vault end
  p.vaultReady = C_WeeklyRewards and C(call(C_WeeklyRewards.HasAvailableRewards)) or nil
  p.mplus = mythicPlus() or old.mplus
  p.lockouts = lockouts() or old.lockouts
  p.renown = renown() or old.renown
  p.currencies, p.currenciesHidden = currencies()
  if not p.currencies then p.currencies, p.currenciesHidden = old.currencies, old.currenciesHidden end
  p.professions = professions() or old.professions
  p.quests, p.questCount = quests()
  if not p.quests then p.quests, p.questCount = old.quests, old.questCount end
  p.collections = collections() or old.collections
  return p
end

function ns.UpdateProgress()
  local me = ns.Me()
  if me and me.snapshot then me.snapshot.progress = ns.ReadProgress(me.snapshot.progress) end
end

local function soon() ns.Debounce("progress", 5, ns.UpdateProgress) end
for _, event in ipairs({
  "WEEKLY_REWARDS_UPDATE", "CHALLENGE_MODE_MAPS_UPDATE", "CHALLENGE_MODE_COMPLETED", "UPDATE_INSTANCE_INFO",
  "MAJOR_FACTION_RENOWN_LEVEL_CHANGED", "MAJOR_FACTION_UNLOCKED", "CURRENCY_DISPLAY_UPDATE", "SKILL_LINES_CHANGED",
  "QUEST_TURNED_IN", "QUEST_ACCEPTED", "PLAYER_XP_UPDATE", "PLAYER_MONEY", "ZONE_CHANGED_NEW_AREA",
}) do
  ns.On(event, soon)
end

-- The server only sends season and lockout data when asked, once per login.
ns.On("PLAYER_ENTERING_WORLD", function()
  if C_MythicPlus then call(C_MythicPlus.RequestMapInfo); call(C_MythicPlus.RequestRewards) end
  call(RequestRaidInfo)
  soon()
end)
