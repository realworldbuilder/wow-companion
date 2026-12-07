-- Roleplay: what was said in character around the player (Rambleon's idea). /say, /emote, /yell always when rp is
-- on, and the group's chat only when asked for. Whispers, guild, trade and the numbered channels are never read.
-- Every line is a journal entry of kind "chat", so the app can quote the night instead of only counting it. Chat
-- is not protected, so it is recorded in combat too; everything is still pcall'd by the event frame.
local _, ns = ...

local LINE_MAX = 255   -- the client's own limit on a chat line
local DEDUPE = 2       -- seconds: the client can hand the same line to two events
-- A scene: in a capital everyone in earshot is noise, so by default another player's line is kept only while a
-- scene is open. Your own line opens one (OWN_SCENE seconds), a kept reply keeps it open a little longer
-- (REPLY_SCENE), and a line that says your name is always kept and opens one. /companion rp everyone on records all.
local OWN_SCENE = 120
local REPLY_SCENE = 60

-- Game event -> the channel the line is remembered as, and whether it is group chat.
local EVENTS = {
  CHAT_MSG_SAY = { "say" },
  CHAT_MSG_YELL = { "yell" },
  CHAT_MSG_EMOTE = { "emote" },        -- /e bows low: the text is the deed, the sender comes separately
  CHAT_MSG_TEXT_EMOTE = { "emote" },   -- /bow: the text is the whole sentence, name included
  CHAT_MSG_PARTY = { "party", true },
  CHAT_MSG_PARTY_LEADER = { "party", true },
  CHAT_MSG_RAID = { "raid", true },
}

local function now()
  if GetTime then
    local t = ns.Clean(ns.SafeCall(GetTime))
    if type(t) == "number" then return t end
  end
  return time()
end

-- "Cassidy-Moonwhisper" -> "Cassidy"
local function speakerName(sender)
  sender = ns.CleanString(sender)
  if not sender then return nil end
  return sender:match("^([^%-]+)%-") or sender
end

local recent = {}
local function duplicate(speaker, text)
  local at = now()
  local key = speaker .. "\n" .. text
  for k, t in pairs(recent) do
    if at - t > 10 then recent[k] = nil end
  end
  if recent[key] and at - recent[key] < DEDUPE then return true end
  recent[key] = at
  return false
end

local sceneUntil = 0

local function mentionsMe(text, me)
  if not me or me == "" then return false end
  return text:lower():find(me:lower(), 1, true) ~= nil
end

-- Is this line part of a scene the player is in? Own lines and asked-for group chat always are.
function ns.InScene(own, group, text, me)
  local at = now()
  if own then sceneUntil = math.max(sceneUntil, at + OWN_SCENE); return true end
  if group or ns.Setting("rpEveryone") then return true end
  if mentionsMe(text, me) then sceneUntil = math.max(sceneUntil, at + OWN_SCENE); return true end
  if at <= sceneUntil then sceneUntil = math.max(sceneUntil, at + REPLY_SCENE); return true end
  return false
end

function ns.RecordChat(channel, group, text, sender)
  if not ns.Setting("rp") then return nil end
  if group and not ns.Setting("rpParty") then return nil end
  text = ns.CleanText(text, LINE_MAX)
  local speaker = speakerName(sender)
  if not (text and speaker) then return nil end
  text = text:match("^%s*(.-)%s*$")
  if text == "" then return nil end
  if channel == "emote" then
    -- a built-in emote arrives as the whole sentence ("Cassidy waves at you."); keep the deed, as /e does
    local stripped = text:match("^" .. speaker:gsub("%p", "%%%0") .. "%s+(.+)$")
    if stripped then text = stripped end
  end
  if duplicate(speaker, text) then return nil end
  local me = ns.CleanString(ns.SafeCall(UnitName, "player"))
  local own = speaker == me
  if not ns.InScene(own, group, text, me) then return nil end
  return ns.Remember("chat", { channel = channel, speaker = speaker, text = text, self = own or nil }, false)
end

for event, def in pairs(EVENTS) do
  ns.On(event, function(text, sender)
    ns.RecordChat(def[1], def[2], text, sender)
  end)
end

local SCOPES = { party = "rpParty", everyone = "rpEveryone" }
ns.Command("rp", "on|off, party on|off, everyone on|off: remember what is said in your scenes", function(arg)
  arg = (arg or ""):lower()
  local scope, state = arg:match("^(%a+)%s*(%S*)$")
  if not (scope and SCOPES[scope]) then scope, state = nil, arg end
  if state == "on" or state == "off" then
    CompanionDB.settings[scope and SCOPES[scope] or "rp"] = (state == "on")
  end
  ns.Print(("roleplay chat is %s; party and raid chat %s; %s."):format(
    ns.Setting("rp") and "on" or "off", ns.Setting("rpParty") and "on" or "off",
    ns.Setting("rpEveryone") and "everyone in earshot" or "your own lines, replies within a scene, and lines that name you"))
end)
