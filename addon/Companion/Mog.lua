-- Mog: what the character looks like, so the page can picture them. The capture is Mogshot's
-- (github.com/realworldbuilder/mogshot): the look shown in every slot (transmog included) and the barber's
-- appearance choices, plus Mogshot's MOG2 code so the app can hand the character straight to Mogshot for a
-- transparent cutout. /companion photo takes a clean screenshot without the UI for the app's hero picture.
local _, ns = ...

local C, S = ns.Clean, ns.CleanString

local SLOTS = {
  { "head", 1 }, { "shoulder", 3 }, { "shirt", 4 }, { "chest", 5 }, { "waist", 6 }, { "legs", 7 },
  { "feet", 8 }, { "wrist", 9 }, { "hands", 10 }, { "back", 15 }, { "mainHand", 16 }, { "offHand", 17 },
  { "ranged", 18 }, { "tabard", 19 },
}

-- The look the slot shows as an appearance source (ItemModifiedAppearance id), transmog first.
local function shownSource(slot)
  if C_Item and C_Item.GetCurrentItemTransmogInfo and ItemLocation and ItemLocation.CreateFromEquipmentSlot then
    local location = ItemLocation:CreateFromEquipmentSlot(slot)
    if location and location:IsValid() then
      for _, get in ipairs({ C_Item.GetCurrentItemTransmogInfo, C_Item.GetAppliedItemTransmogInfo, C_Item.GetBaseItemTransmogInfo }) do
        local ok, info = pcall(get, location)
        if ok and info and info.appearanceID and info.appearanceID > 0 then return info.appearanceID end
      end
    end
  end
  if C_TransmogCollection and C_TransmogCollection.GetItemInfo then
    local link = GetInventoryItemLink("player", slot)
    if link then
      local ok, _, source = pcall(C_TransmogCollection.GetItemInfo, link)
      if ok and source and source > 0 then return source end
    end
  end
  return nil
end

-- The barber's choices; only readable while its window is open, kept from the last visit otherwise.
local function captureLook(mog)
  if not (C_BarberShop and C_BarberShop.GetAvailableCustomizations) then return 0 end
  local ok, categories = pcall(C_BarberShop.GetAvailableCustomizations)
  if not ok or type(categories) ~= "table" then return 0 end
  local choices, count = {}, 0
  local function walk(category)
    for _, option in ipairs(category.options or {}) do
      local current = option.choices and option.currentChoiceIndex and option.choices[option.currentChoiceIndex]
      if option.id and current and current.id then
        choices[option.id] = current.id
        count = count + 1
      end
    end
    for _, sub in ipairs(category.subcategories or {}) do walk(sub) end
  end
  for _, category in ipairs(categories) do walk(category) end
  if count > 0 then mog.choices = choices end
  return count
end

local LETTERS = {
  head = "H", shoulder = "S", back = "B", chest = "C", shirt = "T", tabard = "A", wrist = "W", hands = "G",
  waist = "N", legs = "P", feet = "F", mainHand = "M", offHand = "O", ranged = "R",
}

local DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"
local function base36(n)
  n = math.floor(n)
  if n <= 0 then return "0" end
  local out = ""
  while n > 0 do
    local d = n % 36
    out = DIGITS:sub(d + 1, d + 1) .. out
    n = (n - d) / 36
  end
  return out
end

-- Mogshot's paste code: MOG2;Name-Realm;race;sex;class;gear;choices;sources
local function code(mog)
  local gear, sources, choices = {}, {}, {}
  for _, slot in ipairs(SLOTS) do
    local id = mog.gear and mog.gear[slot[1]]
    if id then gear[#gear + 1] = LETTERS[slot[1]] .. base36(id) end
    local source = mog.sources and mog.sources[slot[1]]
    if source then sources[#sources + 1] = LETTERS[slot[1]] .. base36(source) end
  end
  local options = {}
  for option in pairs(mog.choices or {}) do options[#options + 1] = option end
  table.sort(options)
  for _, option in ipairs(options) do choices[#choices + 1] = base36(mog.choices[option]) end
  local fields = {
    "MOG2", ns.Key() or "", mog.raceId or mog.race or "", (mog.sex or 2) - 2, mog.classId or "",
    table.concat(gear), table.concat(choices, "."),
  }
  if #sources > 0 then fields[#fields + 1] = table.concat(sources) end
  return (table.concat(fields, ";"):gsub("|", ""))
end

function ns.CaptureMog(me)
  me = me or ns.Me()
  if not me then return end
  local mog = type(me.mog) == "table" and me.mog or {}
  local _, raceFile, raceId = ns.SafeCall(UnitRace, "player")
  local _, classFile, classId = ns.SafeCall(UnitClass, "player")
  mog.race, mog.raceId = S(raceFile), C(raceId)
  mog.class, mog.classId = S(classFile), C(classId)
  mog.sex = C(ns.SafeCall(UnitSex, "player"))
  local gear, sources, items = {}, {}, 0
  for _, slot in ipairs(SLOTS) do
    local id = C(ns.SafeCall(GetInventoryItemID, "player", slot[2]))
    if id and id > 0 then
      gear[slot[1]] = id
      items = items + 1
      local ok, source = pcall(shownSource, slot[2])
      if ok and C(source) then sources[slot[1]] = source end
    end
  end
  -- a loading screen can report nothing worn; keep what was there
  if items > 0 or not mog.gear then
    mog.gear = gear
    mog.sources = next(sources) and sources or nil
  end
  pcall(captureLook, mog)
  mog.t = time()
  mog.code = code(mog)
  me.mog = mog
end

ns.On("BARBER_SHOP_OPEN", function()
  if C_Timer then C_Timer.After(0.5, function() pcall(ns.CaptureMog) end) end
end)
ns.On("BARBER_SHOP_APPEARANCE_APPLIED", function()
  if C_Timer then C_Timer.After(0.5, function() pcall(ns.CaptureMog) end) end
end)

-- A clean picture: UI hidden for one frame of screenshot, then back. Out of combat only, so nothing is blocked.
ns.Command("photo", "a screenshot without the UI, for your app's hero picture", function()
  if InCombatLockdown and InCombatLockdown() then ns.Print("not in combat.") return end
  ns.CaptureMog()
  local stamp = date("%m%d%y_%H%M%S")
  local hadUI = UIParent and UIParent:IsShown()
  if hadUI then UIParent:Hide() end
  local restore = function() if hadUI and UIParent then UIParent:Show() end end
  local function shoot()
    pcall(Screenshot)
    local e = ns.Remember("photo", nil, false)
    if e then e.shot = stamp end
    if C_Timer then C_Timer.After(0.6, restore) else restore() end
  end
  if C_Timer then C_Timer.After(0.15, shoot) else shoot() end
end)

ns.Command("mog", "the Mogshot code for a transparent cutout of your character", function()
  ns.CaptureMog()
  local me = ns.Me()
  if me and me.mog and me.mog.code then
    ns.Print("Mogshot code (paste it into Mogshot for a cutout):")
    ns.Print(me.mog.code)
  else
    ns.Print("no Mogshot code yet; try again in a moment.")
  end
  local looks = 0
  for _ in pairs(me and me.mog and me.mog.choices or {}) do looks = looks + 1 end
  if looks == 0 then ns.Print("sit in a barber chair once (no change needed) so skin, hair and face are captured too.") end
end)
