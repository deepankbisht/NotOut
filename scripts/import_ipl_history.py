"""Build the public IPL archive from Cricsheet's IPL JSON download."""

from collections import Counter, defaultdict
import json
from pathlib import Path
import sys
from zipfile import ZipFile

from import_ipl import BOWLER_DISMISSALS, NAMES


CLUBS = {
    "Chennai Super Kings": "CSK",
    "Deccan Chargers": "DEC",
    "Delhi Capitals": "DC",
    "Delhi Daredevils": "DD",
    "Gujarat Lions": "GL",
    "Gujarat Titans": "GT",
    "Kings XI Punjab": "KXIP",
    "Kochi Tuskers Kerala": "KTK",
    "Kolkata Knight Riders": "KKR",
    "Lucknow Super Giants": "LSG",
    "Mumbai Indians": "MI",
    "Pune Warriors": "PWI",
    "Punjab Kings": "PBKS",
    "Rajasthan Royals": "RR",
    "Rising Pune Supergiant": "RPS",
    "Rising Pune Supergiants": "RPS",
    "Royal Challengers Bangalore": "RCB",
    "Royal Challengers Bengaluru": "RCB",
    "Sunrisers Hyderabad": "SRH",
}


def player_name(name):
    return NAMES.get(name, name)


def new_batter():
    return {"runs": 0, "balls": 0, "fours": 0, "sixes": 0}


def new_bowler():
    return {"balls": 0, "maidens": 0, "runs": 0, "wickets": 0}


def innings_scorecard(innings, team, balls_per_over):
    batters = defaultdict(new_batter)
    bowlers = defaultdict(new_bowler)
    fielding = defaultdict(Counter)
    extras = Counter()
    dismissals = []
    overs = []
    runs = innings.get("penalty_runs", {}).get("pre", 0)
    extras["penalty"] = runs
    balls = 0
    for over in innings["overs"]:
        over_bowling = defaultdict(new_bowler)
        for delivery in over["deliveries"]:
            batter = batters[delivery["batter"]]
            non_striker = batters[delivery["non_striker"]]
            for participant in (batter, non_striker):
                if participant.get("dismissal", {}).get("kind") == "retired hurt":
                    del participant["dismissal"]
            bowler = over_bowling[delivery["bowler"]]
            extra = delivery.get("extras", {})
            legal = not (extra.get("noballs") or extra.get("wides"))
            delivery_runs = delivery["runs"]
            off_bat = delivery_runs["batter"]
            batter["runs"] += off_bat
            batter["balls"] += int(not extra.get("wides"))
            for boundary, size in (("fours", 4), ("sixes", 6)):
                batter[boundary] += int(off_bat == size and not delivery_runs.get("non_boundary"))
            bowler["runs"] += delivery_runs["total"] - sum(
                extra.get(kind, 0) for kind in ("byes", "legbyes", "penalty")
            )
            bowler["balls"] += int(legal)
            balls += int(legal)
            runs += delivery_runs["total"]
            extras.update(extra)
            for wicket in delivery.get("wickets", []):
                kind = wicket["kind"]
                player = wicket["player_out"]
                fielders = [fielder["name"] for fielder in wicket.get("fielders", []) if "name" in fielder]
                dismissal = {
                    "kind": kind,
                    "bowler": player_name(delivery["bowler"]) if kind in BOWLER_DISMISSALS else None,
                    "fielders": [player_name(name) for name in fielders],
                }
                batters[player]["dismissal"] = dismissal
                if kind != "retired hurt":
                    dismissals.append({"name": player_name(player), "runs": runs, "balls": balls})
                    bowler["wickets"] += int(kind in BOWLER_DISMISSALS)
                for fielder in fielders:
                    if kind in {"caught", "caught and bowled"}:
                        fielding[fielder]["catches"] += 1
                    elif kind == "stumped":
                        fielding[fielder]["stumpings"] += 1
                if kind == "caught and bowled" and not fielders:
                    fielding[delivery["bowler"]]["catches"] += 1
        over_length = innings.get("miscounted_overs", {}).get(str(over["over"]), {}).get("balls", balls_per_over)
        for player, figures in over_bowling.items():
            figures["maidens"] = int(
                len(over_bowling) == 1 and figures["balls"] == over_length and figures["runs"] == 0
            )
            for key, value in figures.items():
                bowlers[player][key] += value
        overs.append({"over": over["over"] + 1, "runs": runs, "wickets": len(dismissals)})

    post = innings.get("penalty_runs", {}).get("post", 0)
    runs += post
    extras["penalty"] += post
    for name in innings.get("absent_hurt", []):
        batters[name]["dismissal"] = {"kind": "absent hurt", "bowler": None, "fielders": []}

    return {
        "score": {
            "team": team, "runs": runs, "wickets": len(dismissals), "balls": balls,
            "superOver": innings.get("super_over", False),
        },
        "batting": [{"name": player_name(name), **figures} for name, figures in batters.items()],
        "bowling": [{"name": player_name(name), **figures} for name, figures in bowlers.items()],
        "extras": {key: value for key, value in extras.items() if value},
        "dismissals": dismissals, "overs": overs,
        "target": innings.get("target"),
    }, batters, bowlers, fielding


def player_record(squad, person, name):
    if person not in squad:
        squad[person] = {
            "name": player_name(name),
            **dict.fromkeys((
                "matches", "runs", "balls", "fours", "sixes", "highest", "wickets", "conceded",
                "delivered", "catches", "stumpings",
            ), 0),
        }
    return squad[person]


def import_history(path):
    seasons = {}
    squads = defaultdict(dict)
    scorecards = defaultdict(dict)
    with ZipFile(path) as archive:
        for file in sorted(archive.namelist()):
            if not file.endswith(".json"):
                continue
            match = json.loads(archive.read(file))
            info = match["info"]
            date = info["dates"][0]
            year = int(date[:4])
            season = seasons.setdefault(year, {"year": year, "teams": {}, "matches": []})
            match_id = Path(file).stem
            teams = [f"{CLUBS[name].lower()}-{year}" for name in info["teams"]]
            team_ids = dict(zip(info["teams"], teams))
            registry = info["registry"]["people"]
            outcome = info["outcome"]
            winner = team_ids.get(outcome.get("winner") or outcome.get("eliminator"))
            event = info.get("event", {})
            stage = event.get("stage")
            for name, team in team_ids.items():
                club = season["teams"].setdefault(team, {
                    "id": team, "name": name, "short": CLUBS[name],
                    "played": 0, "won": 0, "lost": 0, "tied": 0, "noResult": 0,
                })
                if not stage:
                    club["played"] += 1
                    if winner:
                        club["won" if winner == team else "lost"] += 1
                    else:
                        club["tied" if outcome.get("result") == "tie" else "noResult"] += 1
                for player in info["players"][name]:
                    player_record(squads[team], registry[player], player)["matches"] += 1

            if stage == "Final":
                season["final"] = match_id
                season["champion"] = winner
                season["runnerUp"] = next(team for team in teams if team != winner)

            scorecard = []
            for innings in match["innings"]:
                batting_team = team_ids[innings["team"]]
                bowling_team = next(team for team in teams if team != batting_team)
                card, batters, bowlers, fielders = innings_scorecard(
                    innings, batting_team, info["balls_per_over"],
                )
                scorecard.append(card)
                if card["score"]["superOver"]:
                    continue
                for name, figures in batters.items():
                    player = player_record(squads[batting_team], registry[name], name)
                    for key in ("runs", "balls", "fours", "sixes"):
                        player[key] += figures[key]
                    player["highest"] = max(player["highest"], figures["runs"])
                for name, figures in bowlers.items():
                    player = player_record(squads[bowling_team], registry[name], name)
                    player["wickets"] += figures["wickets"]
                    player["delivered"] += figures["balls"]
                    player["conceded"] += figures["runs"]
                for name, figures in fielders.items():
                    player = player_record(squads[bowling_team], registry[name], name)
                    for key, value in figures.items():
                        player[key] += value

            season["matches"].append({
                "id": match_id, "date": date, "teams": teams, "stage": stage,
                "number": event.get("match_number"), "winner": winner,
                "result": outcome.get("result"), "margin": outcome.get("by"),
                "method": outcome.get("method"), "venue": info.get("venue"),
                "scores": [card["score"] for card in scorecard if not card["score"]["superOver"]],
            })
            scorecards[year][match_id] = {
                "innings": scorecard, "ballsPerOver": info["balls_per_over"], "city": info.get("city"),
                "toss": {"winner": team_ids[info["toss"]["winner"]], "decision": info["toss"]["decision"]},
                "playerOfMatch": [player_name(name) for name in info.get("player_of_match", [])],
                "lineups": {team_ids[team]: [player_name(name) for name in players]
                            for team, players in info["players"].items()},
            }
    return seasons, squads, scorecards


def export_history(archive, data):
    seasons, squads, scorecards = import_history(archive)
    history = []
    for season in sorted(seasons.values(), key=lambda entry: -entry["year"]):
        teams = season["teams"]
        totals = defaultdict(lambda: {"runs": 0, "wickets": 0, "teams": []})
        for club in teams.values():
            club["players"] = len(squads[club["id"]])
            for person, figures in squads[club["id"]].items():
                row = totals[person]
                row["name"] = figures["name"]
                row["teams"].append(club["id"])
                for key in ("runs", "wickets"):
                    row[key] += figures[key]
        for key, label in (("runs", "battingLeaders"), ("wickets", "bowlingLeaders")):
            leaders = sorted(totals.values(), key=lambda row: (-row[key], row["name"]))
            season[label] = leaders[:5]
        season["teams"] = sorted(teams.values(), key=lambda club: (-club["won"], club["name"]))
        season["matches"].sort(key=lambda match: (match["date"], match["number"] or 0, int(match["id"])))
        history.append(season)
    players = {team: [{"person": person, **row} for person, row in sorted(
        members.items(), key=lambda member: (-member[1]["matches"], member[1]["name"])
    )] for team, members in sorted(squads.items())}

    def dump(row):
        return json.dumps(row, ensure_ascii=False, separators=(",", ":"))

    (data / "ipl-history.json").write_text("[\n" + ",\n".join(map(dump, history)) + "\n]\n", encoding="utf-8")
    def write_records(path, rows):
        records = ",\n".join(f"{dump(key)}:{dump(row)}" for key, row in rows.items())
        path.write_text("{\n" + records + "\n}\n", encoding="utf-8")

    write_records(data / "ipl-season-players.json", players)
    cards_dir = data / "ipl-scorecards"
    cards_dir.mkdir(exist_ok=True)
    for year, cards in scorecards.items():
        write_records(cards_dir / f"{year}.json", cards)
    print(f"Exported {len(history)} seasons, {len(players)} teams and {sum(map(len, scorecards.values()))} scorecards")


if __name__ == "__main__":
    data_dir = Path(__file__).resolve().parents[1] / "data"
    export_history(sys.argv[1], data_dir)
