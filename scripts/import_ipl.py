"""Build the curated player-season cards from Cricsheet's IPL JSON archive."""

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

    with zipfile.ZipFile(archive) as matches:
        license_path = Path(__file__).resolve().parents[1] / "data" / "CRICSHEET-LICENSE.txt"
        license_path.write_bytes(matches.read("LICENSE.txt"))
        for filename in matches.namelist():
            if not filename.endswith(".json"):
                continue
            match = json.loads(matches.read(filename))
            info = match["info"]
            year = int(str(info["season"]).split("/")[0])
            if year not in {2018, 2019, 2020}:
                continue

            player_ids = info["registry"]["people"]
            for team, players in info["players"].items():
                for player in players:
                    key = year, team, player_ids[player]
                    profiles[key].matches += 1
                    names[year, team, player] = key

            for innings in match["innings"]:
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
    return profiles, baselines, names, batting_positions


def build_cards(archive):
    profiles, baselines, names, positions = import_archive(archive)
    squads = []
    for (year, team), specification in SQUADS.items():
        short, players = specification.split("|")
        squad_id = f"{short.lower()}-{year}"
        cards = []
        for name in players.split(","):
            key = names[year, team, name]
            profile = profiles[key]
            position = positions[key]
            average_order = sum(p * count for p, count in position.items()) / (sum(position.values()) or 1)
            cards.append({
                "id": f"{squad_id}-{key[2]}", "person": key[2], "name": NAMES.get(name, name),
                "role": ROLES.get(name, "BOWL"), "overseas": name in OVERSEAS,
                "matches": profile.matches, "runs": profile.runs, "balls": profile.balls,
                "wickets": profile.wickets, "conceded": profile.conceded, "delivered": profile.delivered,
                "wides": profile.wides, "batting": profile.batting, "bowling": profile.bowling,
                "catches": profile.catches, "stumpings": profile.stumpings,
                "order": round(average_order or 11, 1),
            })
        squads.append({"id": squad_id, "club": team, "short": short, "year": year, "players": cards})
    return {
        "squads": squads,
        "baselines": {year: profile.batting for year, profile in baselines.items()},
    }


if __name__ == "__main__":
    output = Path(__file__).resolve().parents[1] / "data" / "ipl.json"
    output.write_text(json.dumps(build_cards(sys.argv[1]), separators=(",", ":")) + "\n")
