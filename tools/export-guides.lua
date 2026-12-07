-- Dumps every addon guide (addon/Companion/Guides/*.lua) to lib/guides.json, keyed by spec id, so the server can
-- show a guide for a spec whose snapshot was taken before that guide file existed in the game.
-- Run from the repo root: lua tools/export-guides.lua
local guides = {}
local ns = { RegisterGuide = function(specID, guide) guide.spec = specID; guides[specID] = guide end }

local p = io.popen('ls addon/Companion/Guides/*.lua')
for file in p:lines() do
  local chunk = assert(loadfile(file))
  chunk("Companion", ns)
end
p:close()

local function isArray(t)
  local n = 0
  for _ in pairs(t) do n = n + 1 end
  return n == #t
end

local function json(v, indent)
  indent = indent or ""
  local t = type(v)
  if t == "string" then
    return '"' .. v:gsub('[%c"\\]', function(c)
      if c == '"' then return '\\"' elseif c == "\\" then return "\\\\" elseif c == "\n" then return "\\n" elseif c == "\r" then return "\\r" end
      return string.format("\\u%04x", c:byte())
    end) .. '"'
  elseif t == "number" or t == "boolean" then
    return tostring(v)
  elseif t == "table" then
    local inner = indent .. "  "
    local parts = {}
    if isArray(v) then
      if #v == 0 then return "[]" end
      for _, item in ipairs(v) do parts[#parts + 1] = inner .. json(item, inner) end
      return "[\n" .. table.concat(parts, ",\n") .. "\n" .. indent .. "]"
    end
    local keys = {}
    for k in pairs(v) do keys[#keys + 1] = tostring(k) end
    table.sort(keys)
    for _, k in ipairs(keys) do
      local val = v[k]
      if val == nil then val = v[tonumber(k)] end
      parts[#parts + 1] = inner .. json(k) .. ": " .. json(val, inner)
    end
    return "{\n" .. table.concat(parts, ",\n") .. "\n" .. indent .. "}"
  end
  return "null"
end

local out = assert(io.open("lib/guides.json", "w"))
out:write(json(guides), "\n")
out:close()
local n = 0
for _ in pairs(guides) do n = n + 1 end
print(n .. " guide(s) written to lib/guides.json")
