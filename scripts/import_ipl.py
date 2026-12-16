"""Build historical draft cards and opponent XIs."""

from collections import Counter, defaultdict
from dataclasses import dataclass, field
import json
from pathlib import Path
import sys
import zipfile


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


# Keep the original historical opponent selection stable for stored tournaments.
OPPONENT_KEEPERS = set("MS Dhoni,SW Billings,KD Karthik,SV Samson,JC Buttler,WP Saha,KL Rahul,N Pooran,Q de Kock,Ishan Kishan,JM Bairstow,RR Pant,AT Carey,AB de Villiers,JR Philippe".split(","))
NAMES = {
    "AT Rayudu": "Ambati Rayudu", "RA Jadeja": "Ravindra Jadeja", "DJ Bravo": "Dwayne Bravo",
    "SR Watson": "Shane Watson", "SK Raina": "Suresh Raina", "SN Thakur": "Shardul Thakur",
    "DL Chahar": "Deepak Chahar", "L Ngidi": "Lungi Ngidi", "F du Plessis": "Faf du Plessis",
    "SW Billings": "Sam Billings", "KD Karthik": "Dinesh Karthik", "SP Narine": "Sunil Narine",
    "CA Lynn": "Chris Lynn", "RV Uthappa": "Robin Uthappa", "AD Russell": "Andre Russell",
    "N Rana": "Nitish Rana", "PP Chawla": "Piyush Chawla", "M Prasidh Krishna": "Prasidh Krishna",
    "TK Curran": "Tom Curran", "SV Samson": "Sanju Samson", "AM Rahane": "Ajinkya Rahane",
    "K Gowtham": "Krishnappa Gowtham", "JD Unadkat": "Jaydev Unadkat", "BA Stokes": "Ben Stokes",
    "JC Buttler": "Jos Buttler", "RA Tripathi": "Rahul Tripathi", "S Gopal": "Shreyas Gopal",
    "JC Archer": "Jofra Archer", "DS Kulkarni": "Dhawal Kulkarni", "DJM Short": "D'Arcy Short",
    "IS Sodhi": "Ish Sodhi", "WP Saha": "Wriddhiman Saha", "KS Williamson": "Kane Williamson",
    "S Kaul": "Siddarth Kaul", "S Dhawan": "Shikhar Dhawan", "MK Pandey": "Manish Pandey",
    "YK Pathan": "Yusuf Pathan", "B Kumar": "Bhuvneshwar Kumar", "DJ Hooda": "Deepak Hooda",
    "AD Hales": "Alex Hales", "KM Jadhav": "Kedar Jadhav", "MJ Santner": "Mitchell Santner",
    "R Ashwin": "Ravichandran Ashwin", "CH Gayle": "Chris Gayle", "MA Agarwal": "Mayank Agarwal",
    "DA Miller": "David Miller", "M Ashwin": "Murugan Ashwin", "SM Curran": "Sam Curran",
    "SN Khan": "Sarfaraz Khan", "N Pooran": "Nicholas Pooran", "Q de Kock": "Quinton de Kock",
    "SA Yadav": "Suryakumar Yadav", "KA Pollard": "Kieron Pollard", "HH Pandya": "Hardik Pandya",
    "KH Pandya": "Krunal Pandya", "JJ Bumrah": "Jasprit Bumrah", "RG Sharma": "Rohit Sharma",
    "RD Chahar": "Rahul Chahar", "SL Malinga": "Lasith Malinga", "MJ McClenaghan": "Mitchell McClenaghan",
    "JP Behrendorff": "Jason Behrendorff", "M Markande": "Mayank Markande", "JM Bairstow": "Jonny Bairstow",
    "V Shankar": "Vijay Shankar", "DA Warner": "David Warner", "KK Ahmed": "Khaleel Ahmed",
    "TA Boult": "Trent Boult", "JL Pattinson": "James Pattinson", "SS Tiwary": "Saurabh Tiwary",
    "NM Coulter-Nile": "Nathan Coulter-Nile", "RR Pant": "Rishabh Pant", "SS Iyer": "Shreyas Iyer",
    "MP Stoinis": "Marcus Stoinis", "K Rabada": "Kagiso Rabada", "A Nortje": "Anrich Nortje",
    "AR Patel": "Axar Patel", "PP Shaw": "Prithvi Shaw", "SO Hetmyer": "Shimron Hetmyer",
    "HV Patel": "Harshal Patel", "AT Carey": "Alex Carey", "EJG Morgan": "Eoin Morgan",
    "PJ Cummins": "Pat Cummins", "CV Varun": "Varun Chakravarthy", "LH Ferguson": "Lockie Ferguson",
    "AB de Villiers": "AB de Villiers", "D Padikkal": "Devdutt Padikkal", "V Kohli": "Virat Kohli",
    "YS Chahal": "Yuzvendra Chahal", "AJ Finch": "Aaron Finch", "S Dube": "Shivam Dube",
    "I Udana": "Isuru Udana", "CH Morris": "Chris Morris", "JR Philippe": "Josh Philippe",
    "A Zampa": "Adam Zampa", "MM Ali": "Moeen Ali",
}

BOWLER_DISMISSALS = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}


def phase_counts():
    return [[0] * 8 for _ in range(3)]


@dataclass
class Profile:
    batting: list = field(default_factory=phase_counts)
    bowling: list = field(default_factory=phase_counts)
    matches: int = 0
    runs: int = 0
    balls: int = 0
    wickets: int = 0
    conceded: int = 0
    delivered: int = 0
    wides: int = 0
    catches: int = 0
    stumpings: int = 0


@dataclass
class Season:
    rosters: Counter = field(default_factory=Counter)
    decisions: int = 0
    wins: int = 0
    finish: int = 0


def add_delivery(ball, phase, batting, bowling):
    extras = ball.get("extras", {})
    dismissed = any(wicket["kind"] in BOWLER_DISMISSALS for wicket in ball.get("wickets", []))
    bowling.wickets += int(dismissed)
    bowling.conceded += ball["runs"]["total"] - sum(
        extras.get(kind, 0) for kind in ("byes", "legbyes", "penalty")
    )
    if extras.get("wides"):
        bowling.wides += 1
        return
    runs = ball["runs"]["batter"]
    batting.runs += runs
    batting.balls += 1
    if extras.get("noballs"):
        bowling.wides += 1
        return
    outcome = 7 if dismissed else min(6, runs)
    batting.batting[phase][outcome] += 1
    bowling.bowling[phase][outcome] += 1
    bowling.delivered += 1


def import_archive(archive):
    profiles = defaultdict(Profile)
    baselines = defaultdict(Profile)
    names = {}
    batting_positions = defaultdict(Counter)
    seasons = defaultdict(Season)

    with zipfile.ZipFile(archive) as matches:
        license_path = Path(__file__).resolve().parents[1] / "data" / "CRICSHEET-LICENSE.txt"
        license_path.write_bytes(matches.read("LICENSE.txt"))
        for filename in sorted(matches.namelist()):
            if not filename.endswith(".json"):
                continue
            match = json.loads(matches.read(filename))
            info = match["info"]
            # Early IPL editions use season strings like 2007/08 and 2009/10.
            year = int(info["dates"][0][:4])
            player_ids = info["registry"]["people"]
            winner = info["outcome"].get("winner", info["outcome"].get("eliminator"))
            stage = info.get("event", {}).get("stage")
            for team, players in info["players"].items():
                for player in players:
                    key = year, team, player_ids[player]
                    profiles[key].matches += 1
                    names[year, team, player] = key
                if match.get("innings"):
                    season = seasons[year, team]
                    season.rosters[tuple(sorted(player_ids[player] for player in players))] += 1
                    if winner and stage is None:
                        season.decisions += 1
                        season.wins += int(winner == team)
                    if stage == "Final":
                        season.finish = 3 if winner == team else 2
                    elif stage not in {None, "3rd Place Play-Off"}:
                        season.finish = max(season.finish, 1)

            for innings in match.get("innings", []):
                if innings.get("super_over"):
                    continue
                team = innings["team"]
                opposition = next(other for other in info["teams"] if other != team)
                batted = {}
                for over in innings["overs"]:
                    phase = 0 if over["over"] < 6 else 1 if over["over"] < 16 else 2
                    for ball in over["deliveries"]:
                        batter = player_ids[ball["batter"]]
                        for name in (ball["batter"], ball["non_striker"]):
                            participant = player_ids[name]
                            names.setdefault((year, team, name), (year, team, participant))
                            if participant not in batted:
                                batted[participant] = len(batted) + 1
                        batting = profiles[year, team, batter]
                        bowler_key = year, opposition, player_ids[ball["bowler"]]
                        names.setdefault((year, opposition, ball["bowler"]), bowler_key)
                        bowling = profiles[bowler_key]
                        add_delivery(ball, phase, batting, bowling)
                        add_delivery(ball, phase, baselines[year], baselines[year])
                        for wicket in ball.get("wickets", []):
                            fielders = [fielder["name"] for fielder in wicket.get("fielders", []) if "name" in fielder]
                            if wicket["kind"] == "caught and bowled" and not fielders:
                                fielders = [ball["bowler"]]
                            for name in fielders:
                                key = year, opposition, player_ids[name]
                                names.setdefault((year, opposition, name), key)
                                profile = profiles[key]
                                profile.catches += int(wicket["kind"] in {"caught", "caught and bowled"})
                                profile.stumpings += int(wicket["kind"] == "stumped")
                for participant, position in batted.items():
                    batting_positions[year, team, participant][position] += 1
    return profiles, baselines, names, batting_positions, seasons


def batting_order(counts):
    return round(sum(position * count for position, count in counts.items()) / (sum(counts.values()) or 1) or 11, 1)


def season_role(profile, registered_role):
    if profile.stumpings:
        return "WK"
    if registered_role:
        return registered_role
    if profile.delivered >= max(1, profile.matches) * 7:
        return "AR" if profile.balls >= max(1, profile.matches) * 7 else "BOWL"
    return "BAT"


def build_cards(profiles, baselines, names, positions, metadata, additions):
    display = {key: NAMES.get(name, name) for (_, _, name), key in names.items()}
    cards_by_squad = defaultdict(list)
    for key, profile in profiles.items():
        year, team, person = key
        squad_id = f"{CLUBS[team].lower()}-{year}"
        identity = metadata[person]
        cards_by_squad[year, team].append({
            "id": f"{squad_id}-{person}", "person": person, "name": identity.get("name", display[key]),
            "role": season_role(profile, identity.get("role")), "overseas": identity["overseas"],
            "matches": profile.matches, "runs": profile.runs, "balls": profile.balls,
            "wickets": profile.wickets, "conceded": profile.conceded, "delivered": profile.delivered,
            "wides": profile.wides, "batting": profile.batting, "bowling": profile.bowling,
            "catches": profile.catches, "stumpings": profile.stumpings,
            "battingPositions": sorted(position for position in positions[key] if position <= 11),
        })
    for (year, team), cards in cards_by_squad.items():
        squad_id = f"{CLUBS[team].lower()}-{year}"
        recorded = {card["person"] for card in cards}
        for player in additions.get(squad_id, []):
            if player["person"] in recorded:
                continue
            cards.append({
                **player, "id": f'{squad_id}-{player["person"]}',
                "matches": 0, "runs": 0, "balls": 0, "wickets": 0, "conceded": 0, "delivered": 0,
                "wides": 0, "batting": phase_counts(), "bowling": phase_counts(), "catches": 0,
                "stumpings": 0, "battingPositions": [],
            })
    return {
        "squads": [
            {"id": f"{CLUBS[team].lower()}-{year}", "club": team, "short": CLUBS[team], "year": year,
             "players": sorted(cards, key=lambda card: (-card["matches"], card["name"], card["person"]))}
            for (year, team), cards in sorted(cards_by_squad.items(), key=lambda item: (-item[0][0], item[0][1]))
        ],
        "baselines": {year: profile.batting for year, profile in sorted(baselines.items())},
    }


def build_opponents(profiles, baselines, names, positions, seasons):
    display = {key: NAMES.get(name, name) for (_, _, name), key in names.items()}
    keepers = {key[2] for (_, _, name), key in names.items() if name in OPPONENT_KEEPERS}
    keepers.update(person for (_, _, person), profile in profiles.items() if profile.stumpings)
    opponents = []

    for (year, club), season in sorted(seasons.items()):
        def profile(person):
            return profiles[year, club, person]

        # Use one actual match roster. Modern match files can also include an Impact Player.
        eligible = [
            (roster, uses) for roster, uses in season.rosters.items()
            if len(roster) >= 11 and sum(profile(person).delivered >= 12 for person in roster) >= 5
        ]
        if not eligible:
            raise ValueError(f"No playable opponent XI for {club} {year}")
        roster, _ = max(eligible, key=lambda item: (
            any(person in keepers for person in item[0]),
            item[1],
            sum(profile(person).matches for person in item[0]),
        ))
        keeper = max(roster, key=lambda person: (
            person in keepers, profile(person).stumpings, profile(person).delivered < 12,
            profile(person).catches, profile(person).matches,
        ))
        bowling = sorted(
            (person for person in roster if person != keeper and profile(person).delivered >= 12),
            key=lambda person: (profile(person).delivered, profile(person).wickets), reverse=True,
        )
        if len(bowling) < 5:
            keeper = max((person for person in roster if profile(person).delivered < 12), key=lambda person: (
                person in keepers, profile(person).stumpings, profile(person).catches, profile(person).matches,
            ))
            bowling = [person for person in roster if profile(person).delivered >= 12]
        xi = {keeper, *bowling[:5]}
        batting = sorted(
            (person for person in roster if person not in xi),
            key=lambda person: (batting_order(positions[year, club, person]), -profile(person).matches),
        )
        xi.update(batting[:11 - len(xi)])
        players = []
        for person in sorted(xi, key=lambda person: (batting_order(positions[year, club, person]), person)):
            key = year, club, person
            card = profile(person)
            players.append({
                "id": person, "name": display[key], "year": year,
                "matches": card.matches, "wickets": card.wickets, "conceded": card.conceded,
                "delivered": card.delivered, "wides": card.wides, "catches": card.catches,
                "batting": card.batting, "bowling": card.bowling,
                "bowls": person != keeper and card.delivered >= 12,
            })
        win_rate = season.wins / max(1, season.decisions)
        finish_bonus = (0, 4, 9, 14)[season.finish]
        strength = min(100, round(44 + 50 * win_rate + finish_bonus))
        opponents.append({
            "id": f"{year}-{club.lower().replace(' ', '-')}", "label": f"{club} {year}",
            "keeper": keeper, "strength": strength, "players": players,
        })
    return {
        "opponents": opponents,
        "baselines": {year: profile.batting for year, profile in sorted(baselines.items())},
    }


if __name__ == "__main__":
    data = Path(__file__).resolve().parents[1] / "data"
    metadata = json.loads((data / "ipl-player-metadata.json").read_text())
    additions = json.loads((data / "ipl-squad-additions.json").read_text())
    profiles, baselines, names, positions, seasons = import_archive(sys.argv[1])
    draft = build_cards(profiles, baselines, names, positions, metadata, additions)
    squads = ",\n".join(json.dumps(squad, separators=(",", ":")) for squad in draft["squads"])
    baselines_json = json.dumps(draft["baselines"], separators=(",", ":"))
    (data / "ipl.json").write_text(f'{{"squads":[\n{squads}\n],"baselines":{baselines_json}}}\n')
    opponents = build_opponents(profiles, baselines, names, positions, seasons)
    (data / "ipl-opponents.json").write_text(json.dumps(opponents, separators=(",", ":")) + "\n")
