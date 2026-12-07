-- Spec guides: one table per specialization, registered from Guides/*.lua. A guide names spells by id (and name,
-- for the ranks and overrides that change the id), so the window and the page can show each step with the key
-- the player actually pressed for it. Adding a spec is adding one file; see docs/GUIDES.md.
local _, ns = ...

ns.GUIDES = {}

function ns.RegisterGuide(specID, guide)
  guide.spec = specID
  ns.GUIDES[specID] = guide
end

function ns.CurrentGuide(snap)
  local spec = snap and snap.character and snap.character.spec
  return spec and ns.GUIDES[spec.id] or nil
end

-- The guide travels with the snapshot, so the page needs nothing but the file.
function ns.GuideForSnapshot(snap)
  return ns.CurrentGuide(snap)
end

local function sameSpell(a, ref)
  if not a then return false end
  if ref.spell and (a.id == ref.spell or a.spellID == ref.spell) then return true end
  return ref.name and a.name == ref.name
end

-- The key for a guide step: the guide's form page first (Cat Form for Feral), then the plain main bar, then any
-- other bar. Returns the binding text ("Q", "SHIFT-4") or nil when the spell is not on a bound button.
function ns.KeyFor(snap, ref, guide)
  if not (snap and snap.bars) then return nil end
  local order = {}
  local form = guide and guide.form
  for _, bar in ipairs(snap.bars) do
    if form and bar.id == "form" .. form then table.insert(order, 1, bar) else table.insert(order, bar) end
  end
  for _, bar in ipairs(order) do
    for _, a in ipairs(bar.buttons) do
      if a.key and sameSpell(a, ref) then return a.key end
    end
  end
  return nil
end

-- Talent names the character has, for the guide's "next" list.
function ns.HasTalent(snap, name)
  for _, node in ipairs(snap and snap.talents and snap.talents.nodes or {}) do
    if node.name == name then return true end
  end
  return false
end
