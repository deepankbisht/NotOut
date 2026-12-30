"""Derive simulation-only matchup, venue and form samples from the same Cricsheet IPL ZIP."""
from collections import defaultdict
import json
from pathlib import Path
from statistics import pstdev
import sys
from zipfile import ZipFile

from import_ipl import BOWLER_DISMISSALS

DATA = Path(__file__).resolve().parents[1] / "data"
ALIASES = {
    "M Chinnaswamy Stadium, Bangalore": "M Chinnaswamy Stadium, Bengaluru",
    "Feroz Shah Kotla, Delhi": "Arun Jaitley Stadium",
    "Punjab Cricket Association Stadium, Mohali, Chandigarh":
        "Punjab Cricket Association IS Bindra Stadium, Mohali, Chandigarh",
    "Subrata Roy Sahara Stadium, Pune": "Maharashtra Cricket Association Stadium, Pune",
}


def volatility(samples):
    # Per-innings scoring or conceding rate, net of dismissals. Shrink tiny
    # innings and seasons so one cameo cannot determine the form range.
    if len(samples) < 2:
        return 0.5
    rates = [(runs - 6 * wickets + 10) / (balls + 10) for balls, runs, wickets in samples]
    return round((min(1, pstdev(rates) * 2) * len(rates) + 2) / (len(rates) + 4), 3)


def main(path):
    archive = json.loads((DATA / "ipl-history.json").read_text())
    matches = {m["id"]: season["year"] for season in archive for m in season["matches"]}
    venues = defaultdict(lambda: [0, 0, 0, 0.0])
    pairs = defaultdict(lambda: [0, 0, 0])
    samples = defaultdict(lambda: [[], []])
    phases = json.loads((DATA / "ipl.json").read_text())["baselines"]
    with ZipFile(path) as source:
        for match_id, year in sorted(matches.items()):
            match = json.loads(source.read(match_id + ".json"))
            info = match["info"]
            people = info["registry"]["people"]
            ground = venues[ALIASES.get(info["venue"], info["venue"])]
            ground[0] += 1
            ground[1] += info["toss"]["decision"] == "field"
            for innings in match["innings"]:
                if innings.get("super_over"):
                    continue
                figures = defaultdict(lambda: [0, 0, 0])
                for over in innings["overs"]:
                    phase = 0 if over["over"] < 6 else 1 if over["over"] < 16 else 2
                    counts = phases[str(year)][phase]
                    par = sum(i * n for i, n in enumerate(counts[:7])) / sum(counts)
                    for ball in over["deliveries"]:
                        extras = ball.get("extras", {})
                        if extras.get("wides") or extras.get("noballs"):
                            continue
                        batter, bowler = (people[ball[k]] for k in ("batter", "bowler"))
                        runs = ball["runs"]["batter"]
                        out = any(w["kind"] in BOWLER_DISMISSALS for w in ball.get("wickets", []))
                        for row in (pairs[year, batter, bowler], figures[batter, 0], figures[bowler, 1]):
                            row[0] += 1
                            row[1] += runs
                            row[2] += out
                        ground[2] += 1
                        ground[3] += runs - par
                for (person, discipline), row in figures.items():
                    samples[year, person][discipline].append(row)

    people = sorted({person for year, person in samples})
    keys = {person: i for i, person in enumerate(people)}
    result = {
        "matches": len(matches), "people": people,
        "venues": [{"name": name, "games": games, "field": field,
                    "pace": round(excess / (balls + 2400), 5)}
                   for name, (games, field, balls, excess) in sorted(venues.items())],
        "form": [[year, keys[person], volatility(bat), volatility(bowl)]
                 for (year, person), (bat, bowl) in sorted(samples.items())],
        # Store player indices to keep the server data compact. One or two
        # deliveries alone are too little evidence for a head-to-head effect.
        "pairs": [[year, keys[bat], keys[bowl], *row]
                  for (year, bat, bowl), row in sorted(pairs.items()) if row[0] >= 3],
    }
    (DATA / "ipl-match-context.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")
    print(len(matches), "matches,", len(venues), "grounds,", len(result["pairs"]), "season matchups")


if __name__ == "__main__":
    main(sys.argv[1])
