#!/usr/bin/env python3
"""The Path tab's model: what the Forever character does next, as one JSON document on stdout.

    python3 tools/forever.py <dir>

<dir> holds what lib/forever.mjs copied from the MacBook: saved/<key>.lua (one ForeverGuide.lua a character) and
PlanData.lua (the plans the companion wrote into the installed AddOn). Parsing, the plan shape and the guide's
facts all come from the ForeverGuide companion's own code (FOREVERGUIDE_REPO, default ~/projects/forever-guide-addon),
so this file only arranges them for reading: which plan is next, what is already ticked, each quest's objectives
from the log, where to do it (knowledge/how.json), and the zones and dungeons coming up.

Nothing here invents a fact. A number on the page is the saved state's, the plan's or the guide's.
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

REPO = Path(os.environ.get("FOREVERGUIDE_REPO") or Path.home() / "projects" / "forever-guide-addon")
sys.path.insert(0, str(REPO / "companion" / "src"))

from foreverguide import knowledge as kn          # noqa: E402
from foreverguide import luawrite, state as state_mod  # noqa: E402
from foreverguide.when import _newer               # noqa: E402

OWN = "forever-guide"      # the AddOn's own no-AI path
FEW = 20                   # under this many kills or loots looked at, the odds are only a hint
MIN_SAMPLE = 5             # under this many, the source is not shown at all


def band_text(lv) -> str | None:
    if not isinstance(lv, (list, tuple)) or len(lv) != 2:
        return None
    lo, hi = lv
    return f"level {lo}" if lo == hi else f"level {lo} to {hi}"


class Facts:
    """Zone names by map id, and knowledge/how.json."""

    def __init__(self) -> None:
        try:
            self.k = kn.load()
        except Exception:  # noqa: BLE001
            self.k = {}
        self.zone_by_map = {z.get("map"): z.get("name") for z in self.k.get("zones", [])
                            if isinstance(z, dict) and z.get("map")}
        try:
            self.how = json.loads((REPO / "knowledge" / "how.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.how = {}

    def zone(self, map_id) -> str | None:
        return self.zone_by_map.get(map_id)

    def spot(self, spots) -> str | None:
        """The busiest pin of a list, as "58, 54 in Riverglades"."""
        spots = [s for s in spots or [] if isinstance(s, dict) and s.get("x") is not None]
        if not spots:
            return None
        s = max(spots, key=lambda s: s.get("n") or 0)
        zone = self.zone(s.get("map"))
        return f"{s['x']:.0f}, {s['y']:.0f}" + (f" in {zone}" if zone else "")

    def spots(self, spots) -> list[str]:
        out = []
        for s in sorted((s for s in spots or [] if isinstance(s, dict) and s.get("x") is not None),
                        key=lambda s: -(s.get("n") or 0))[:5]:
            zone = self.zone(s.get("map"))
            n = s.get("n") or 0
            out.append(f"{s['x']:.0f}, {s['y']:.0f}" + (f" in {zone}" if zone else "") +
                       (f" ({n} seen)" if n else ""))
        return out

    def how_lines(self, quest_id, live: list[dict], level) -> list[dict]:
        """One entry per objective the guide knows how to do: {name, text, more, warn}."""
        q = (self.how.get("quests") or {}).get(str(quest_id))
        if not isinstance(q, dict):
            return []
        npcs, objects = self.how.get("npcs") or {}, self.how.get("objects") or {}
        out = []
        for i, o in enumerate(q.get("o") or []):
            if not isinstance(o, dict):
                continue
            name = o.get("name") or "?"
            lv = live[i] if i < len(live) else {}
            if lv.get("done"):
                continue
            need = lv.get("need") or o.get("n")
            left = (need - (lv.get("have") or 0)) if isinstance(need, int) else None
            text, more, warn = None, [], False
            if o.get("k") == "kill":
                npc = npcs.get(str(o.get("npc"))) or {}
                bits = [band_text(npc.get("lv"))]
                if npc.get("elite"):
                    bits.append("elite")
                    warn = True
                hi = (npc.get("lv") or [None, None])[1]
                if isinstance(hi, int) and isinstance(level, int) and hi - level >= 3:
                    bits.append(f"{hi - level} above you")
                    warn = True
                where = self.spot(npc.get("spots"))
                if where:
                    bits.append(f"most around {where}")
                text = ", ".join(b for b in bits if b)
                more = self.spots(npc.get("spots"))
            elif o.get("k") == "item":
                sources = []
                for s in o.get("from") or []:
                    base = (npcs if s.get("kind") == "npc" else objects).get(str(s.get("id"))) or {}
                    # one or two sightings say nothing about where an item comes from (a crafting material seen
                    # once on a far-off mob is not "how to do it")
                    if base.get("name") and (s.get("sample") or 0) >= MIN_SAMPLE:
                        sources.append((s, base))
                sources.sort(key=lambda sb: -((sb[0].get("pct") or 0) / 100 * (sb[0].get("avg") or 1)))
                for n, (s, base) in enumerate(sources):
                    pct, sample = s.get("pct"), s.get("sample")
                    line = base["name"]
                    lvl = band_text(base.get("lv"))
                    if lvl:
                        line += f" ({lvl}{', elite' if base.get('elite') else ''})"
                    if pct and sample:
                        seen = round(pct / 100 * sample)
                        line += (f", in {seen} of {sample} opened" if s.get("kind") == "object"
                                 else f", dropped on {seen} of {sample} kill{'' if sample == 1 else 's'}")
                        if sample < FEW:
                            line += " (few sightings)"
                    if n == 0:
                        bits = []
                        same = s.get("kind") == "object" and base["name"].lower() == name.lower()
                        bits.append("pick it up" if same else f"from {line}")
                        if not same and pct and sample and sample >= FEW and left and left > 0:
                            each = pct / 100 * (s.get("avg") or 1)
                            if each > 0:
                                k = -(-left // each)
                                bits.append(f"about {int(k)} {'to open' if s.get('kind') == 'object' else 'kills'} "
                                            f"for the {left} you need")
                        where = self.spot(base.get("spots"))
                        if where:
                            bits.append(f"most around {where}")
                        text = ", ".join(bits)
                        if base.get("elite"):
                            warn = True
                        more += self.spots(base.get("spots"))
                    else:
                        more.append(f"Also {line}" + (f", around {self.spot(base.get('spots'))}"
                                                      if self.spot(base.get("spots")) else ""))
            elif o.get("k") == "object":
                obj = objects.get(str(o.get("object"))) or {}
                where = self.spot(obj.get("spots"))
                n = len(obj.get("spots") or [])
                if where:
                    text = f"{n} spot{'s' if n != 1 else ''}, most around {where}"
                    more = self.spots(obj.get("spots"))
            if text:
                out.append({"name": name, "text": text, "more": more[:6], "warn": warn})
        return out


def tick_state(plan: dict, st: dict) -> dict[str, bool]:
    """Every task's tick, by the AddOn's own rules (Plan.AutoDone), from the saved state."""
    log = {q.get("id"): q for q in st.get("questLog") or [] if isinstance(q, dict)}
    completed = set(st.get("completed") or [])
    level = (st.get("character") or {}).get("level") or 0
    ranks = {p.get("name"): p.get("rank") or 0 for p in st.get("professions") or []}
    ps = st.get("planState") if isinstance(st.get("planState"), dict) else {}
    same = ps.get("id") == plan.get("id")
    hand = ps.get("done") if same and isinstance(ps.get("done"), dict) else {}
    arrived = ps.get("arrived") if same and isinstance(ps.get("arrived"), dict) else {}
    out: dict[str, bool] = {}

    def auto(t: dict, key: str) -> bool | None:
        do, q = t.get("do"), t.get("quest")
        if do == "accept" and q:
            return q in log or q in completed
        if do == "complete" and q:
            return bool(q in log and log[q].get("complete")) or q in completed
        if do == "turnin" and q:
            return q in completed
        if do == "level" and t.get("level"):
            return level >= t["level"]
        if do == "skill" and t.get("skill") and t.get("rank"):
            return (ranks.get(t["skill"]) or 0) >= t["rank"]
        return None

    def run(prefix: str, tasks: list[dict]) -> None:
        for j, t in enumerate(tasks, 1):
            key = f"{prefix}.{j}"
            a = auto(t, key)
            out[key] = bool(a) or bool(hand.get(key)) or bool(arrived.get(key))
        # a trip is done once everything it was for is done (up to the next trip)
        for j, t in enumerate(tasks, 1):
            if t.get("do") != "go" or out[f"{prefix}.{j}"]:
                continue
            leg = []
            for jj in range(j + 1, len(tasks) + 1):
                if tasks[jj - 1].get("do") == "go":
                    break
                leg.append(out[f"{prefix}.{jj}"])
            if leg and all(leg):
                out[f"{prefix}.{j}"] = True

    for i, s in enumerate(plan.get("steps") or [], 1):
        run(str(i), s.get("tasks") or [])
    for i, e in enumerate(plan.get("professions") or [], 1):
        run(f"p{i}", e.get("tasks") or [])
    return out


def choose_plan(st: dict, plans: dict) -> tuple[dict | None, str | None]:
    """(plan, which). "waiting": written, loads at the next /reload or login. "inuse": the one in the game now.
    "saved": only found among the companion's saved plans."""
    plan = st.get("plan") if isinstance(st.get("plan"), dict) and st.get("plan") else None
    guid = (st.get("character") or {}).get("guid")
    waiting = plans.get(guid) if guid else None
    if isinstance(waiting, dict) and st.get("retiredPlan") and waiting.get("id") == st.get("retiredPlan"):
        waiting = None
    pending = _newer(waiting, None if (plan and plan.get("by") == OWN) else plan)
    if pending:
        return pending, "waiting"
    if plan:
        return plan, "inuse"
    first = state_mod.first_name(st).lower()
    d = REPO / "plans"
    files = sorted(d.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True) if d.is_dir() else []
    for f in files:
        if first and first in f.name:
            try:
                return json.loads(f.read_text(encoding="utf-8")), "saved"
            except (OSError, ValueError):
                continue
    return None, None


def build_tasks(prefix: str, tasks: list[dict], ticks: dict, log: dict, quests: dict, facts: Facts, level,
                used: set[int], picked: set[int] = frozenset()) -> list[dict]:
    out = []
    for j, t in enumerate(tasks, 1):
        key = f"{prefix}.{j}"
        row = {"key": key, "do": t.get("do"), "text": t.get("text"), "done": bool(ticks.get(key))}
        for k in ("at", "map", "x", "y", "level", "skill", "rank"):
            if t.get(k) is not None:
                row[k] = t[k]
        if t.get("map"):
            row["zone"] = facts.zone(t["map"])
        qid = t.get("quest")
        if qid:
            used.add(qid)
            entry = log.get(qid) or {}
            known = quests.get(qid) or quests.get(str(qid)) or {}
            q = {"id": qid, "title": entry.get("title") or known.get("title"),
                 "level": entry.get("level") or known.get("level"), "xp": entry.get("xp") or known.get("xp"),
                 "inLog": qid in log, "later": qid in picked and qid not in log, "complete": bool(entry.get("complete")),
                 "group": entry.get("group") or 0}
            row["quest"] = {k: v for k, v in q.items() if v is not None}
            if t.get("do") == "turnin" and not row["done"]:
                row["ready"] = bool(entry.get("complete"))
            if t.get("do") == "complete" and not row["done"]:
                live = entry.get("objectives") or []
                row["objectives"] = [{"text": o.get("text"), "have": o.get("have"), "need": o.get("need"),
                                      "done": bool(o.get("done"))} for o in live if isinstance(o, dict)]
                row["how"] = facts.how_lines(qid, live, level)
        out.append(row)
    return out


# --- the logoff save -------------------------------------------------------------------------------------
# While the client shuts down it answers the AddOn's last snapshot with empty values: xp 0 of 0, no money, no map
# position, sometimes last level's number. The quest log, the completed list and the day's counters are written
# from events and stay right. So a save whose xpMax is 0 gets its character block back from the last save that had
# one (kept in <dir>/good/<key>.json), moved forward by what the day's counters say happened since.

GOOD_KEYS = ("level", "xp", "xpMax", "rested", "money", "zone", "subzone", "mapID", "x", "y")


def torn(c: dict) -> bool:
    return not c.get("xpMax")


def day_xp(st: dict) -> tuple[str | None, int]:
    days = st.get("days") or {}
    if not days:
        return None, 0
    newest = max(days)
    return newest, (days[newest] or {}).get("xp") or 0


def all_levels(st: dict) -> list[int]:
    return [lv for d in (st.get("days") or {}).values() for lv in (d or {}).get("levels") or [] if isinstance(lv, int)]


def remember_good(root: Path, key: str, st: dict) -> None:
    c = st.get("character") or {}
    day, xp = day_xp(st)
    doc = {"savedAt": st.get("savedAt"), "day": day, "dayXp": xp, "character": {k: c.get(k) for k in GOOD_KEYS},
           "questLog": st.get("questLog") or [], "completed": st.get("completed") or []}
    d = root / "good"
    d.mkdir(exist_ok=True)
    (d / f"{key}.json").write_text(json.dumps(doc), encoding="utf-8")


def repair(root: Path, key: str, st: dict, zone_names: set[str]) -> dict | None:
    """Mend a logoff save's state in place from the last good save: the character block, the quest log's levels,
    xp, objectives and "complete", and the completed list. Returns {"character": what was set, "from": that save's
    time, "known": log quests mended, "new": log quests picked up since (nothing known but the title)}, or None
    when there is no good save to mend from."""
    try:
        good = json.loads((root / "good" / f"{key}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    c, g = st.get("character") or {}, good.get("character") or {}
    if not g.get("xpMax"):
        return None
    fix: dict = {}
    level = max([g.get("level") or 0] + all_levels(st))
    fix["level"] = level
    if level == g.get("level"):
        day, xp = day_xp(st)
        gained = xp - (good.get("dayXp") or 0) if day == good.get("day") else xp
        fix["xpMax"] = g["xpMax"]
        fix["xp"] = max(0, min(g["xpMax"] - 1, (g.get("xp") or 0) + max(0, gained)))
    fix["money"] = g.get("money")
    # where: the torn block still names the place in words; keep the good save's pin only if it is the same place
    words = [w for w in (c.get("zone"), c.get("subzone")) if w]
    named = next((w for w in words if w in zone_names), None)
    if named and named != g.get("zone"):
        fix["zone"], fix["subzone"] = named, next((w for w in words if w != named), None)
    else:
        fix["zone"] = g.get("zone")
        same = not words or g.get("subzone") in words or g.get("zone") in words
        fix["subzone"] = g.get("subzone") if same else next((w for w in words if w != g.get("zone")), None)
        if same:
            for k in ("mapID", "x", "y"):
                fix[k] = g.get(k)
    fix = {k: v for k, v in fix.items() if v is not None}
    c.update(fix)
    st["character"] = c

    # the quest log: the list itself is right (it follows accept and hand-in events); what each quest holds is not
    glog = {q.get("id"): q for q in good.get("questLog") or [] if isinstance(q, dict)}
    seen = st.get("quests") or {}
    known = fresh = 0
    for q in st.get("questLog") or []:
        gq = glog.get(q.get("id"))
        if gq:
            known += 1
            for k in ("level", "xp", "group", "tag", "complete", "failed", "objectives"):
                if gq.get(k) is not None:
                    q[k] = gq[k]
        else:
            fresh += 1
            lv = (seen.get(q.get("id")) or {}).get("level")
            if not q.get("level") and lv:
                q["level"] = lv
    # completed: the quitting client lists only this session's hand-ins
    done = set(good.get("completed") or []) | set(st.get("completed") or [])
    for d in (st.get("days") or {}).values():
        done |= {i for i in (d or {}).get("turnedIn") or [] if isinstance(i, int)}
    st["completed"] = sorted(done)
    return {"character": fix, "from": good.get("savedAt"), "known": known, "new": fresh}


SAME_KEYS = ("professions", "recipes", "quests", "offers", "questSpots", "givers", "flights", "days", "plan",
             "planState", "planRequested", "retiredPlan", "savedAt")


def write_mended(src: Path, out: Path, st: dict, fix: dict) -> bool:
    """The saved file with the mended parts put back, for `fg plan --saved`. Only the companion ever reads it. True
    when reading it back gives the mended state and leaves everything else as the game wrote it."""
    from foreverguide.luaparse import parse, to_python
    raw = to_python(parse(src.read_bytes())["ForeverGuideDB"])
    raw["character"] = {**(raw.get("character") or {}), **fix["character"]}
    raw["questLog"] = st["questLog"]
    raw["completed"] = st["completed"]
    raw.pop("planProgress", None)      # counted against the empty log
    out.parent.mkdir(exist_ok=True)
    out.write_text("ForeverGuideDB = " + luawrite.to_lua(raw) + "\n", encoding="utf-8")
    back, orig = state_mod.load_text(out.read_bytes()), state_mod.load_text(src.read_bytes())
    bc = back.get("character") or {}
    return (all(bc.get(k) == v for k, v in fix["character"].items())
            and back.get("questLog") == st["questLog"] and back.get("completed") == st["completed"]
            and all(back.get(k) == orig.get(k) for k in SAME_KEYS))


def load_mended(root: Path, f: Path, zone_names: set[str]) -> tuple[dict, dict | None]:
    """(state, fix): the state of one saved file, mended when it is a logoff save. Good saves are remembered."""
    st = state_mod.load_text(f.read_bytes())
    c = st.get("character") or {}
    if not c.get("name"):
        return st, None
    if not torn(c):
        remember_good(root, f.stem, st)
        return st, None
    return st, repair(root, f.stem, st, zone_names)


def character(st: dict, plans: dict, facts: Facts, key: str) -> dict:
    c = st.get("character") or {}
    level = c.get("level")
    out = {"key": key, "savedAt": st.get("savedAt")}
    for k in ("name", "displayName", "level", "class", "classFile", "race", "faction", "xp", "xpMax", "rested",
              "money", "zone", "subzone", "hearth"):
        if c.get(k) is not None:
            out[k] = c[k]
    out["professions"] = st.get("professions") or []
    log = {q.get("id"): q for q in st.get("questLog") or [] if isinstance(q, dict)}
    quests = st.get("quests") or {}

    plan, which = choose_plan(st, plans)
    used: set[int] = set()
    if plan:
        ticks = tick_state(plan, st)
        # quests this path picks up itself: not in the log yet, and that is as planned
        picked = {t.get("quest") for grp in (plan.get("steps") or []) + (plan.get("professions") or [])
                  for t in grp.get("tasks") or [] if t.get("do") == "accept" and t.get("quest")}
        steps = []
        for i, s in enumerate(plan.get("steps") or [], 1):
            tasks = build_tasks(str(i), s.get("tasks") or [], ticks, log, quests, facts, level, used, picked)
            steps.append({"title": s.get("title"), "zone": s.get("zone"), "levels": s.get("levels"),
                          "note": s.get("note"), "tasks": tasks,
                          "done": sum(1 for t in tasks if t["done"]), "total": len(tasks)})
        profs = []
        for i, e in enumerate(plan.get("professions") or [], 1):
            tasks = build_tasks(f"p{i}", e.get("tasks") or [], ticks, log, quests, facts, level, used, picked)
            profs.append({"name": e.get("name"), "from": e.get("from"), "to": e.get("to"), "note": e.get("note"),
                          "tasks": tasks})
        total = sum(s["total"] for s in steps)
        done = sum(s["done"] for s in steps)
        pays, unknown, seen = 0, 0, set()
        for s in steps:
            for t in s["tasks"]:
                q = t.get("quest")
                if t["do"] == "turnin" and not t["done"] and q and q["id"] not in seen:
                    seen.add(q["id"])
                    if q.get("xp"):
                        pays += q["xp"]
                    else:
                        unknown += 1
        out["plan"] = {"id": plan.get("id"), "title": plan.get("title"), "summary": plan.get("summary"),
                       "made": plan.get("made"), "by": plan.get("by"), "which": which,
                       "target": (plan.get("target") or {}).get("level"), "steps": steps, "professions": profs,
                       "tips": plan.get("tips") or [], "done": done, "total": total,
                       "pays": pays, "paysUnknown": unknown}
    else:
        out["plan"] = None

    # what else sits in the log
    extra = []
    for q in st.get("questLog") or []:
        if isinstance(q, dict) and q.get("id") not in used:
            extra.append({"id": q.get("id"), "title": q.get("title"), "level": q.get("level"), "xp": q.get("xp"),
                          "header": q.get("header"), "complete": bool(q.get("complete")), "group": q.get("group") or 0})
    out["otherQuests"] = extra
    out["logCount"] = len(st.get("questLog") or [])
    out["completedCount"] = len(st.get("completed") or [])

    # further ahead: the guide's zone chain and the dungeons in reach
    try:
        _, rows = kn.path_rows(facts.k, c.get("faction"), level, c.get("zone"))
        out["zones"] = [{"name": r["z"]["name"], "lo": r["lo"], "hi": r["hi"], "mark": r["mark"],
                         "here": bool(r["here"]), "continent": r["z"].get("continent")}
                        for r in rows if r["mark"] != "done"]
        out["dungeons"] = [{"name": d.get("name"), "lo": d["lv"][0], "hi": d["lv"][1], "zone": d.get("zone"),
                            "minutes": d.get("minutes"), "new": bool(d.get("new"))}
                           for d in kn.dungeons_for(facts.k, c.get("faction"), level) if kn.band(d.get("lv"))]
    except Exception as e:  # noqa: BLE001: the guide's facts are a bonus, never the reason the page is blank
        out["zones"], out["dungeons"], out["aheadError"] = [], [], f"{type(e).__name__}: {e}"

    days = st.get("days") or {}
    if days:
        newest = max(days)
        d = days[newest] or {}
        out["day"] = {"day": newest, "seconds": d.get("seconds") or 0, "xp": d.get("xp") or 0,
                      "kills": d.get("kills") or 0, "deaths": d.get("deaths") or 0,
                      "turnedIn": len(d.get("turnedIn") or []), "levels": d.get("levels") or []}
    return out


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "data/forever")
    facts = Facts()
    zone_names = set(facts.zone_by_map.values())
    if len(sys.argv) > 3 and sys.argv[2] == "--mend":
        # tools/forever.py <dir> --mend <key>: write <dir>/mended/<key>.lua for `fg plan --saved` and print its path;
        # prints nothing when the save needs no mending (or cannot be mended).
        f = root / "saved" / f"{sys.argv[3]}.lua"
        st, fix = load_mended(root, f, zone_names)
        if fix:
            out = root / "mended" / f.name
            if write_mended(f, out, st, fix):
                print(out)
            else:
                print(f"the mended copy of {f.name} does not read back as written", file=sys.stderr)
                return 1
        return 0
    plans = {}
    try:
        plans = luawrite.read_plans((root / "PlanData.lua").read_bytes())
    except OSError:
        pass
    chars, problems = [], []
    for f in sorted((root / "saved").glob("*.lua")):
        try:
            st, fix = load_mended(root, f, zone_names)
            if not (st.get("character") or {}).get("name"):
                continue
            row = character(st, plans, facts, f.stem)
            if fix:
                row["mended"] = {"from": fix["from"], "known": fix["known"], "new": fix["new"]}
            elif torn(st.get("character") or {}):
                row["torn"] = True
            chars.append(row)
        except Exception as e:  # noqa: BLE001: a half-written file is retried at the next change
            problems.append(f"{f.name}: {type(e).__name__}: {e}")
    chars.sort(key=lambda c: -(c.get("savedAt") or 0))
    json.dump({"builtAt": int(time.time()), "characters": chars, "problems": problems}, sys.stdout, ensure_ascii=False)
    return 0 if chars or not problems else 1


if __name__ == "__main__":
    sys.exit(main())
