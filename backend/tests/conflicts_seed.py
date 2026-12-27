# Synthetic data helper for coach/venue match conflicts tests (TEST_ prefixed, cleanup by ids)
import os
import sys
import json
import uuid
from datetime import datetime, timedelta
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
IDS_FILE = '/tmp/conflicts_seed_ids.json'
ADMIN_EMAIL = 'vincenzo.ciucarelli@gmail.com'


def _db():
    return MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]


def seed(write_file=True):
    db = _db()
    sid = db.users.find_one({"email": ADMIN_EMAIL})["society_id"]
    tag = uuid.uuid4().hex[:6]
    teams = {k: f"TEST_team_{k}_{tag}" for k in ("A", "B", "C")}
    for k, tid in teams.items():
        db.teams.insert_one({"id": tid, "society_id": sid, "name": f"TEST_Squadra {k} {tag}"})
    coach_id = f"TEST_coach_{tag}"
    db.users.insert_one({"id": coach_id, "society_id": sid, "role": "coach",
                         "email": f"test_coach_{tag}@example.com",
                         "full_name": f"TEST_COACH {tag}", "assigned_teams": [teams["A"], teams["B"]]})
    base = (datetime.utcnow() + timedelta(days=200)).replace(hour=0, minute=0, second=0, microsecond=0)
    D1, D2, D3, D4 = base, base + timedelta(days=1), base + timedelta(days=2), base + timedelta(days=3)
    past = (datetime.utcnow() - timedelta(days=3)).replace(hour=0, minute=0, second=0, microsecond=0)
    venue = f"PalaTest{tag} X."

    def mk(team_key, day, h, mi, home_away, ven, opp):
        mid = f"TEST_match_{uuid.uuid4().hex[:10]}"
        db.matches.insert_one({"id": mid, "society_id": sid, "team_id": teams[team_key],
                               "team_name": f"TEST_Squadra {team_key} {tag}",
                               "date": day.replace(hour=h, minute=mi), "opponent": opp,
                               "venue": ven, "home_away": home_away, "match_number": f"T{tag}"})
        return mid
    ids = {
        # D1: coach conflict A (home 10:00) + B (away 18:00)
        "d1_a": mk("A", D1, 10, 0, "home", f"Altra{tag}", "TEST_OPP1"),
        "d1_b": mk("B", D1, 18, 30, "away", f"Fuori{tag}", "TEST_OPP2"),
        # D2: venue conflict A home 15:00 + C home 16:30, normalized venue
        "d2_a": mk("A", D2, 15, 0, "home", f"  palatest{tag}   x ", "TEST_OPP3"),
        "d2_c": mk("C", D2, 16, 30, "home", venue.upper(), "TEST_OPP4"),
        # D3: exactly 2h apart -> no venue conflict
        "d3_a": mk("A", D3, 10, 0, "home", venue, "TEST_OPP5"),
        "d3_c": mk("C", D3, 12, 0, "home", venue, "TEST_OPP6"),
        # D4: away + home same venue -> ignored
        "d4_a": mk("A", D4, 15, 0, "away", venue, "TEST_OPP7"),
        "d4_c": mk("C", D4, 15, 30, "home", venue, "TEST_OPP8"),
        # past: A + B same day -> excluded
        "p_a": mk("A", past, 10, 0, "home", f"Past{tag}", "TEST_OPP9"),
        "p_b": mk("B", past, 11, 0, "home", f"Past{tag}", "TEST_OPP10"),
    }
    data = {"tag": tag, "sid": sid, "teams": teams, "coach_id": coach_id, "matches": ids,
            "D1": D1.date().isoformat(), "D2": D2.date().isoformat(), "D3": D3.date().isoformat(),
            "D4": D4.date().isoformat(), "past": past.date().isoformat(), "venue": venue}
    if write_file:
      with open(IDS_FILE, "w") as f:
        json.dump(data, f)
    return data


def cleanup(data=None):
    if data is None:
        with open(IDS_FILE) as f:
            data = json.load(f)
    db = _db()
    r1 = db.matches.delete_many({"id": {"$in": list(data["matches"].values())}})
    r2 = db.teams.delete_many({"id": {"$in": list(data["teams"].values())}})
    r3 = db.users.delete_one({"id": data["coach_id"]})
    return r1.deleted_count, r2.deleted_count, r3.deleted_count


if __name__ == '__main__':
    if sys.argv[1] == 'seed':
        print(json.dumps(seed()))
    else:
        print(cleanup())
