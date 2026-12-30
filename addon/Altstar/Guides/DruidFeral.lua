-- Feral Druid, Midnight (12.x). Bloodtalons and Brutal Slash are gone; the rotation is bleeds, Tiger's Fury and
-- finishers at five combo points.
local _, ns = ...

ns.RegisterGuide(103, {
  title = "Feral Druid",
  class = "DRUID",
  patch = "12.1.5",
  updated = "2026-11-01",
  form = 1, -- Cat Form's page of the main bar
  summary = "A bleed spec. Keep Rake and Rip rolling, press Tiger's Fury on cooldown, and only spend combo points at five.",
  hero = { name = "Druid of the Claw", level = 71, why = "Best for leveling, raids and Mythic+." },
  opener = {
    note = "Every pull starts in stealth.",
    steps = {
      { spell = 5215, name = "Prowl" },
      { spell = 1822, name = "Rake" },
      { spell = 5217, name = "Tiger's Fury" },
      { spell = 5221, name = "Shred" },
      { spell = 1079, name = "Rip" },
    },
  },
  priorities = {
    {
      title = "Single target",
      steps = {
        { spell = 5217, name = "Tiger's Fury", when = "On cooldown. 50 energy back and +15% damage." },
        { spell = 1079, name = "Rip", when = "At 5 combo points if missing or under ~30% left. Never clip it." },
        { spell = 22568, name = "Ferocious Bite", when = "At 5 combo points with 50+ energy and Rip safe." },
        { spell = 1822, name = "Rake", when = "If missing or about to fall off." },
        { spell = 5221, name = "Shred", when = "Build combo points. Clearcasting makes it free." },
      },
    },
    {
      title = "AoE (3+ enemies)",
      steps = {
        { spell = 1822, name = "Rake", when = "Rake 2 to 3 targets first." },
        { spell = 285381, name = "Primal Wrath", when = "At 5 combo points: Rip on everything at once." },
        { spell = 106785, name = "Swipe", when = "Build combo points. Spend Clearcasting here." },
        { spell = 106830, name = "Thrash", when = "Optional filler." },
        { spell = 5217, name = "Tiger's Fury", when = "Still on cooldown, AoE or not." },
      },
    },
    {
      title = "When it goes wrong",
      kind = "defensive",
      steps = {
        { spell = 5487, name = "Bear Form", when = "Shift into Bear when a pull gets out of hand." },
        { spell = 22842, name = "Frenzied Regeneration", when = "Heal back up in Bear." },
        { spell = 22812, name = "Barkskin", when = "Before the big hit lands, not after." },
        { spell = 768, name = "Cat Form", when = "Back to Cat once you are safe." },
      },
    },
  },
  talents = {
    { name = "Primal Wrath", spell = 285381, tree = "spec", why = "AoE finisher that Rips every enemy around you. The biggest leveling upgrade." },
    { name = "Improved Barkskin", spell = 327993, tree = "class", why = "Barkskin lasts 4 seconds longer." },
    { name = "Pouncing Strikes", spell = 390772, tree = "spec", why = "Stealth Rake stuns for 4 seconds; stealth Shred hits much harder." },
    { name = "Verdant Heart", spell = 301768, tree = "class", why = "Barkskin and Frenzied Regeneration raise healing taken by 20%." },
    { name = "Skull Bash", spell = 106839, tree = "class", why = "Your interrupt." },
    { name = "Wild Charge", spell = 102401, tree = "class", why = "Leap to your target; closes gaps on runners." },
    { name = "Tireless Energy", tree = "spec", why = "More energy and faster regen. Take both ranks." },
    { name = "Double-Clawed Rake", tree = "spec", why = "Rake hits a second enemy. Great with Primal Wrath." },
    { name = "Survival Instincts", spell = 61336, tree = "spec", why = "Big defensive cooldown." },
  },
  habits = {
    { title = "Open from Prowl", text = "Stealth Rake hits harder, and with Pouncing Strikes it stuns too." },
    { title = "Tiger's Fury on cooldown", text = "Free energy and damage. Later, line up Berserk with it." },
    { title = "Finish at 5 points", text = "Spending fewer combo points is a damage loss. Watch the pips, not the energy bar." },
    { title = "Don't clip Rip", text = "Refresh it only in the last ~30% of its duration." },
    { title = "Bear is your panic button", text = "Bear Form, Frenzied Regeneration, Barkskin, then back to Cat." },
    { title = "Use the Cooldown Manager", text = "WeakAuras does not work in Midnight; Blizzard's Cooldown Manager is in Edit Mode." },
  },
})
