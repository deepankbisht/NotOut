"""Build draft cards, historical opponent XIs and season rating profiles."""

from collections import Counter, defaultdict
from dataclasses import dataclass, field
import json
from pathlib import Path
import sys
import zipfile


SQUADS = {
    (2018, "Chennai Super Kings"): "CSK|MS Dhoni,AT Rayudu,RA Jadeja,DJ Bravo,SR Watson,SK Raina,Harbhajan Singh,SN Thakur,DL Chahar,L Ngidi,Imran Tahir,F du Plessis,SW Billings",
    (2018, "Kolkata Knight Riders"): "KKR|KD Karthik,SP Narine,CA Lynn,RV Uthappa,AD Russell,Kuldeep Yadav,N Rana,PP Chawla,Shubman Gill,Shivam Mavi,M Prasidh Krishna,TK Curran",
    (2018, "Rajasthan Royals"): "RR|SV Samson,AM Rahane,K Gowtham,JD Unadkat,BA Stokes,JC Buttler,RA Tripathi,S Gopal,JC Archer,DS Kulkarni,DJM Short,IS Sodhi",
    (2018, "Sunrisers Hyderabad"): "SRH|WP Saha,KS Williamson,Shakib Al Hasan,Rashid Khan,S Kaul,S Dhawan,MK Pandey,YK Pathan,B Kumar,Sandeep Sharma,DJ Hooda,AD Hales,Mohammad Nabi",
    (2019, "Chennai Super Kings"): "CSK|MS Dhoni,SR Watson,AT Rayudu,SK Raina,DL Chahar,Imran Tahir,RA Jadeja,KM Jadhav,DJ Bravo,F du Plessis,Harbhajan Singh,SN Thakur,MJ Santner",
    (2019, "Kings XI Punjab"): "KXIP|KL Rahul,R Ashwin,Mohammed Shami,CH Gayle,MA Agarwal,Mandeep Singh,DA Miller,M Ashwin,SM Curran,SN Khan,N Pooran,Arshdeep Singh,Mujeeb Ur Rahman",
    (2019, "Mumbai Indians"): "MI|Q de Kock,SA Yadav,KA Pollard,HH Pandya,KH Pandya,JJ Bumrah,RG Sharma,RD Chahar,SL Malinga,Ishan Kishan,MJ McClenaghan,JP Behrendorff,M Markande",
    (2019, "Sunrisers Hyderabad"): "SRH|JM Bairstow,V Shankar,Rashid Khan,B Kumar,DA Warner,MK Pandey,DJ Hooda,Sandeep Sharma,KS Williamson,KK Ahmed,Mohammad Nabi,S Kaul,WP Saha",
    (2020, "Mumbai Indians"): "MI|Q de Kock,SA Yadav,KA Pollard,KH Pandya,RD Chahar,TA Boult,JJ Bumrah,HH Pandya,Ishan Kishan,RG Sharma,JL Pattinson,SS Tiwary,NM Coulter-Nile",
    (2020, "Delhi Capitals"): "DC|RR Pant,S Dhawan,SS Iyer,MP Stoinis,K Rabada,A Nortje,AR Patel,R Ashwin,PP Shaw,SO Hetmyer,AM Rahane,HV Patel,AT Carey",
    (2020, "Kolkata Knight Riders"): "KKR|KD Karthik,Shubman Gill,N Rana,EJG Morgan,PJ Cummins,CV Varun,RA Tripathi,SP Narine,AD Russell,Shivam Mavi,M Prasidh Krishna,Kuldeep Yadav,LH Ferguson",
    (2020, "Royal Challengers Bangalore"): "RCB|AB de Villiers,D Padikkal,V Kohli,Washington Sundar,YS Chahal,Navdeep Saini,AJ Finch,S Dube,I Udana,CH Morris,Mohammed Siraj,JR Philippe,A Zampa,MM Ali",
}


# The curated display role and IPL registration status sit alongside the source's stable ID.
WICKETKEEPERS = "MS Dhoni,SW Billings,KD Karthik,SV Samson,JC Buttler,WP Saha,KL Rahul,N Pooran,Q de Kock,Ishan Kishan,JM Bairstow,RR Pant,AT Carey,AB de Villiers,JR Philippe"
ALL_ROUNDERS = "RA Jadeja,DJ Bravo,SR Watson,SP Narine,AD Russell,K Gowtham,BA Stokes,DJM Short,Shakib Al Hasan,YK Pathan,DJ Hooda,Mohammad Nabi,KM Jadhav,MJ Santner,SM Curran,KA Pollard,HH Pandya,KH Pandya,V Shankar,MP Stoinis,AR Patel,Washington Sundar,S Dube,CH Morris,MM Ali"
BATTERS = "AT Rayudu,SK Raina,F du Plessis,CA Lynn,RV Uthappa,N Rana,Shubman Gill,AM Rahane,RA Tripathi,KS Williamson,S Dhawan,MK Pandey,AD Hales,CH Gayle,MA Agarwal,Mandeep Singh,DA Miller,SN Khan,SA Yadav,RG Sharma,DA Warner,SS Tiwary,SS Iyer,PP Shaw,SO Hetmyer,EJG Morgan,D Padikkal,V Kohli,AJ Finch"
OVERSEAS = set("DJ Bravo,SR Watson,L Ngidi,Imran Tahir,F du Plessis,SW Billings,SP Narine,CA Lynn,AD Russell,TK Curran,BA Stokes,JC Buttler,JC Archer,DJM Short,IS Sodhi,KS Williamson,Shakib Al Hasan,Rashid Khan,AD Hales,Mohammad Nabi,MJ Santner,CH Gayle,DA Miller,SM Curran,N Pooran,Mujeeb Ur Rahman,Q de Kock,KA Pollard,SL Malinga,MJ McClenaghan,JP Behrendorff,JM Bairstow,DA Warner,TA Boult,JL Pattinson,NM Coulter-Nile,MP Stoinis,K Rabada,A Nortje,SO Hetmyer,AT Carey,EJG Morgan,PJ Cummins,LH Ferguson,AB de Villiers,AJ Finch,I Udana,CH Morris,JR Philippe,A Zampa,MM Ali".split(","))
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

ROLES = {
    **dict.fromkeys(WICKETKEEPERS.split(","), "WK"),
    **dict.fromkeys(ALL_ROUNDERS.split(","), "AR"),
    **dict.fromkeys(BATTERS.split(","), "BAT"),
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
    if extras.get("wides"):
        bowling.wides += 1
        bowling.conceded += ball["runs"]["total"]
        return
    runs = ball["runs"]["batter"]
    dismissed = any(
        wicket["kind"] in BOWLER_DISMISSALS for wicket in ball.get("wickets", [])
    )
    batting.runs += runs
    batting.balls += 1
    bowling.conceded += ball["runs"]["total"] - extras.get("byes", 0) - extras.get("legbyes", 0)
    if extras.get("noballs"):
        bowling.wides += 1
        return
    outcome = 7 if dismissed else min(6, runs)
    batting.batting[phase][outcome] += 1
    bowling.bowling[phase][outcome] += 1
    bowling.delivered += 1
    bowling.wickets += int(dismissed)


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
                        for participant in (batter, player_ids[ball["non_striker"]]):
                            if participant not in batted:
                                batted[participant] = len(batted) + 1
                        batting = profiles[year, team, batter]
                        bowling = profiles[year, opposition, player_ids[ball["bowler"]]]
                        add_delivery(ball, phase, batting, bowling)
                        add_delivery(ball, phase, baselines[year], baselines[year])
                        for wicket in ball.get("wickets", []):
                            for fielder in wicket.get("fielders", []):
                                if "name" not in fielder:
                                    continue
                                profile = profiles[year, opposition, player_ids[fielder["name"]]]
                                profile.catches += int(wicket["kind"] == "caught")
                                profile.stumpings += int(wicket["kind"] == "stumped")
                for participant, position in batted.items():
                    batting_positions[year, team, participant][position] += 1
    return profiles, baselines, names, batting_positions, seasons


def batting_order(counts):
    return round(sum(position * count for position, count in counts.items()) / (sum(counts.values()) or 1) or 11, 1)


def build_cards(profiles, baselines, names, positions):
    squads = []
    for (year, team), specification in SQUADS.items():
        short, players = specification.split("|")
        squad_id = f"{short.lower()}-{year}"
        cards = []
        for name in players.split(","):
            key = names[year, team, name]
            profile = profiles[key]
            cards.append({
                "id": f"{squad_id}-{key[2]}", "person": key[2], "name": NAMES.get(name, name),
                "role": ROLES.get(name, "BOWL"), "overseas": name in OVERSEAS,
                "matches": profile.matches, "runs": profile.runs, "balls": profile.balls,
                "wickets": profile.wickets, "conceded": profile.conceded, "delivered": profile.delivered,
                "wides": profile.wides, "batting": profile.batting, "bowling": profile.bowling,
                "catches": profile.catches, "stumpings": profile.stumpings,
                "order": batting_order(positions[key]),
                "battingPositions": sorted(position for position in positions[key] if position <= 11),
            })
        squads.append({"id": squad_id, "club": team, "short": short, "year": year, "players": cards})
    return {
        "squads": squads,
        "baselines": {year: baselines[year].batting for year in (2018, 2019, 2020)},
    }


def build_opponents(profiles, baselines, names, positions, seasons):
    display = {key: NAMES.get(name, name) for (_, _, name), key in names.items()}
    keepers = {key[2] for (_, _, name), key in names.items() if ROLES.get(name) == "WK"}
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


def build_rating_profiles(profiles):
    seasons = defaultdict(dict)
    counted = ("matches", "runs", "balls", "wickets", "delivered", "catches", "stumpings")
    for (year, _, person), profile in sorted(profiles.items()):
        season = seasons[year]
        if person not in season:
            season[person] = {
                **{key: getattr(profile, key) for key in counted},
                "batting": [phase.copy() for phase in profile.batting],
                "bowling": [phase.copy() for phase in profile.bowling],
            }
            continue
        player = season[person]
        for key in counted:
            player[key] += getattr(profile, key)
        for key in ("batting", "bowling"):
            for phase, counts in zip(player[key], getattr(profile, key)):
                for i, count in enumerate(counts):
                    phase[i] += count
    return {
        year: {person: player for person, player in season.items() if player["matches"]}
        for year, season in seasons.items()
    }


if __name__ == "__main__":
    data = Path(__file__).resolve().parents[1] / "data"
    profiles, baselines, names, positions, seasons = import_archive(sys.argv[1])
    for filename, payload in (
        ("ipl.json", build_cards(profiles, baselines, names, positions)),
        ("ipl-opponents.json", build_opponents(profiles, baselines, names, positions, seasons)),
    ):
        (data / filename).write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    profiles_by_year = build_rating_profiles(profiles)
    rows = (f'{json.dumps(str(year))}:{json.dumps(players, separators=(",", ":"))}'
            for year, players in profiles_by_year.items())
    (data / "ipl-rating-profiles.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")
