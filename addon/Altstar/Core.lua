-- altstar: shared helpers, the saved data, events and slash commands.
-- Lua 5.1 syntax, retail 12.x API. No combat log, no protected API, no automation: the addon only reads what the
-- game tells it and writes it into SavedVariables, where the altstar app picks it up.
local addonName, ns = ...

ns.VERSION = "0.3.0"
ns.SCHEMA = 1
ns.SITE = "altstar app"
ns.failedEvents = {}

-- Values -------------------------------------------------------------------------------------------------------

function ns.IsSecret(v)
  if issecretvalue then
    local ok, secret = pcall(issecretvalue, v)
    return ok and secret
  end
  return false
end

-- Only strings, numbers and booleans are ever stored; secret values never.
function ns.Clean(v)
  local t = type(v)
  if t ~= "string" and t ~= "number" and t ~= "boolean" then return nil end
  if ns.IsSecret(v) then return nil end
  if t == "number" and v ~= v then return nil end -- NaN
  return v
end

-- One argument only: WoW APIs often return several values and a second parameter would silently take one.
function ns.CleanString(v)
  v = ns.Clean(v)
  if type(v) == "number" then v = tostring(v) end
  if type(v) ~= "string" or v == "" then return nil end
  -- colour codes, textures and hyperlinks are the client's markup, not text
  v = v:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("|T.-|t", ""):gsub("|H.-|h(.-)|h", "%1"):gsub("|n", "\n")
  return v
end

function ns.CleanText(v, max)
  v = ns.CleanString(v)
  if v and #v > max then v = v:sub(1, max) end
  return v
end

function ns.Round(v, places)
  v = ns.Clean(v)
  if type(v) ~= "number" then return nil end
  local m = 10 ^ (places or 0)
  return math.floor(v * m + 0.5) / m
end

-- pcall that returns the function's results, or nothing when it is missing or throws. The count is kept, so a nil
-- in the middle (GetAchievementInfo's month) does not cut off what follows.
local function pack(...) return { n = select("#", ...), ... } end
function ns.SafeCall(fn, ...)
  if type(fn) ~= "function" then return nil end
  local res = pack(pcall(fn, ...))
  if not res[1] then return nil end
  return unpack(res, 2, res.n)
end

function ns.SafeRegister(frame, event)
  local ok = pcall(frame.RegisterEvent, frame, event)
  if not ok then table.insert(ns.failedEvents, event) end
  return ok
end

function ns.Print(msg)
  if DEFAULT_CHAT_FRAME then DEFAULT_CHAT_FRAME:AddMessage("|cffff7c0aaltstar|r " .. msg) end
end

-- The saved data -----------------------------------------------------------------------------------------------
-- AltstarDB is account-wide, so one file holds every character:
-- WTF/Account/<ACCOUNT>/SavedVariables/Altstar.lua
--   AltstarDB = { schema, settings = {...}, characters = { ["Name-Realm"] = { snapshot, journal, mog } } }

local DEFAULTS = { shots = true, cleanShots = true, journal = true, rp = true, rpParty = false, rpEveryone = false }

function ns.Key()
  local name = ns.CleanString(ns.SafeCall(UnitName, "player"))
  local realm = ns.CleanString(ns.SafeCall(GetRealmName))
  if not name then return nil end
  return name .. "-" .. (realm or "")
end

local function copy(v)
  if type(v) ~= "table" then return v end
  local out = {}
  for k, x in pairs(v) do out[k] = copy(x) end
  return out
end

function ns.InitDB()
  if type(AltstarDB) ~= "table" then
    -- The add-on was called Companion until 0.3. The game names the save after the folder, so addon/Companion stays
    -- as a stub that only loads the old save. It is copied once and never changed.
    AltstarDB = type(CompanionDB) == "table" and copy(CompanionDB) or {}
  end
  AltstarDB.schema = ns.SCHEMA
  AltstarDB.version = ns.VERSION
  if type(AltstarDB.settings) ~= "table" then AltstarDB.settings = {} end
  for k, v in pairs(DEFAULTS) do
    if AltstarDB.settings[k] == nil then AltstarDB.settings[k] = v end
  end
  if type(AltstarDB.characters) ~= "table" then AltstarDB.characters = {} end
end

function ns.Setting(name)
  return AltstarDB and AltstarDB.settings and AltstarDB.settings[name]
end

-- This character's record, created on first use.
function ns.Me()
  if not AltstarDB then ns.InitDB() end
  local key = ns.Key()
  if not key then return nil end
  local me = AltstarDB.characters[key]
  if type(me) ~= "table" then
    me = { journal = {} }
    AltstarDB.characters[key] = me
  end
  if type(me.journal) ~= "table" then me.journal = {} end
  return me
end

-- Events -------------------------------------------------------------------------------------------------------
-- Modules call ns.On(event, fn); one frame dispatches. A handler that throws is reported once, never twice.

local handlers, broken = {}, {}
local frame = CreateFrame("Frame")
ns.frame = frame

function ns.On(event, fn)
  if not handlers[event] then
    handlers[event] = {}
    ns.SafeRegister(frame, event)
  end
  table.insert(handlers[event], fn)
end

frame:SetScript("OnEvent", function(_, event, ...)
  for _, fn in ipairs(handlers[event] or {}) do
    local ok, err = pcall(fn, ...)
    if not ok and not broken[fn] then
      broken[fn] = true
      ns.Print("|cffff5555" .. event .. " failed:|r " .. tostring(err))
    end
  end
end)

-- Run `fn` once the player is out of combat; snapshots never read anything mid-fight.
local waiting = {}
function ns.WhenSafe(fn)
  if InCombatLockdown and InCombatLockdown() then
    table.insert(waiting, fn)
  else
    fn()
  end
end
ns.On("PLAYER_REGEN_ENABLED", function()
  local queue = waiting
  waiting = {}
  for _, fn in ipairs(queue) do pcall(fn) end
end)

-- Collapse a burst of events (a whole gear set, a talent loadout) into one call a moment later.
local pendingDelay = {}
function ns.Debounce(name, seconds, fn)
  if pendingDelay[name] then return end
  pendingDelay[name] = true
  local run = function()
    pendingDelay[name] = nil
    ns.WhenSafe(fn)
  end
  if C_Timer and C_Timer.After then C_Timer.After(seconds, run) else run() end
end

ns.On("ADDON_LOADED", function(name)
  if name ~= addonName then return end
  ns.InitDB()
end)

ns.On("PLAYER_LOGIN", function()
  ns.InitDB()
  ns.Me()
  if ns.OnLogin then ns.OnLogin() end
  ns.Print(("v%s. /altstar help lists the commands."):format(ns.VERSION))
end)

-- Slash commands -----------------------------------------------------------------------------------------------

ns.COMMANDS = {}

function ns.Command(name, help, fn)
  ns.COMMANDS[name] = { help = help, fn = fn }
end

ns.Command("help", "this list", function()
  local names = {}
  for name in pairs(ns.COMMANDS) do table.insert(names, name) end
  table.sort(names)
  ns.Print("commands:")
  for _, name in ipairs(names) do
    ns.Print(("  /altstar %s: %s"):format(name, ns.COMMANDS[name].help))
  end
end)

ns.Command("shots", "on|off: automatic pictures; clean on|off: the ones that hide the UI for a moment", function(arg)
  local clean = (arg or ""):match("^clean%s*(%S*)$")
  if clean == "on" or clean == "off" then AltstarDB.settings.cleanShots = (clean == "on") end
  if arg == "on" or arg == "off" then AltstarDB.settings.shots = (arg == "on") end
  ns.Print("pictures are " .. (ns.Setting("shots") and "on" or "off") .. ". New zones, mounts, epic loot and deaths, without the UI: "
    .. (ns.Setting("shots") and ns.Setting("cleanShots") and "on" or "off") .. ".")
end)

ns.Command("save", "write everything to disk now (reloads the UI)", function()
  ns.WhenSafe(function()
    if ns.TakeSnapshot then ns.TakeSnapshot("save") end
    if ReloadUI then ReloadUI() end
  end)
end)

-- There is no window: a bare /altstar says who you are in one line.
function ns.Summary()
  local me = ns.Me()
  local snap = me and me.snapshot
  if not (snap and snap.character) then return "no snapshot yet. /altstar snap takes one." end
  local c = snap.character
  local parts = { c.name or "?", "level " .. tostring(c.level or "?") }
  local who = {}
  if c.race then who[#who + 1] = c.race end
  if c.spec and c.spec.name then who[#who + 1] = c.spec.name end
  if c.class then who[#who + 1] = c.class end
  if #who > 0 then parts[#parts + 1] = table.concat(who, " ") end
  if c.ilvlEquipped then parts[#parts + 1] = "ilvl " .. tostring(c.ilvlEquipped) end
  local n = 0
  for _, l in ipairs(snap.talents and snap.talents.loadouts or {}) do n = n + 1 end
  if n > 0 then parts[#parts + 1] = n .. (n == 1 and " loadout" or " loadouts") end
  if me.journal then parts[#parts + 1] = #me.journal .. " journal entries" end
  return table.concat(parts, ", ") .. "."
end

SLASH_ALTSTAR1 = "/altstar"
SLASH_ALTSTAR2 = "/companion" -- its old name
SLASH_ALTSTAR3 = "/comp"
SlashCmdList["ALTSTAR"] = function(msg)
  msg = msg or ""
  local name, rest = msg:match("^%s*(%S*)%s*(.-)%s*$")
  name = (name or ""):lower()
  if name == "" then
    ns.Print(ns.Summary())
    ns.Print("/altstar help lists the commands.")
    return
  end
  local cmd = ns.COMMANDS[name]
  if not cmd then
    ns.Print(("no command \"%s\". /altstar help lists them."):format(name))
    return
  end
  local ok, err = pcall(cmd.fn, rest)
  if not ok then ns.Print("|cffff5555" .. name .. " failed:|r " .. tostring(err)) end
end
