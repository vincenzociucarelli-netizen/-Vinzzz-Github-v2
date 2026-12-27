# Tests for GET /api/admin/matches/coach-conflicts (coach same-day + venue/gym conflicts)
import os
import sys
import pytest
import requests
from dotenv import load_dotenv

sys.path.insert(0, os.path.dirname(__file__))
from conflicts_seed import seed, cleanup  # noqa: E402

load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
EP = f"{BASE_URL}/api/admin/matches/coach-conflicts"


def _login(email, pwd):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pwd})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}: {r.status_code}")
    d = r.json()
    return d.get("access_token") or d.get("token")


@pytest.fixture(scope="module")
def seeded():
    data = seed(write_file=False)
    yield data
    cleanup(data)


@pytest.fixture(scope="module")
def resp(seeded):
    tok = _login("vincenzo.ciucarelli@gmail.com", "Test1234")
    r = requests.get(EP, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200, r.text
    return r.json()


class TestConflictsAuth:
    def test_unauthenticated(self):
        r = requests.get(EP)
        assert r.status_code in (401, 403)

    def test_coach_forbidden(self):
        tok = _login("alice@test.com", "Test1234")
        r = requests.get(EP, headers={"Authorization": f"Bearer {tok}"})
        assert r.status_code == 403


class TestConflictsLogic:
    def test_shape(self, resp):
        for k in ("conflicts", "count", "venue_conflicts", "venue_count"):
            assert k in resp
        assert resp["count"] == len(resp["conflicts"])
        assert resp["venue_count"] == len(resp["venue_conflicts"])

    def _mine_coach(self, resp, seeded):
        return [c for c in resp["conflicts"] if c["coach_id"] == seeded["coach_id"]]

    def test_coach_conflict_same_day(self, resp, seeded):
        mine = self._mine_coach(resp, seeded)
        assert len(mine) == 1, mine
        c = mine[0]
        assert c["date"] == seeded["D1"]
        assert c["coach_name"].startswith("TEST_COACH")
        assert [m["time"] for m in c["matches"]] == ["10:00", "18:30"]
        assert [m["fascia"] for m in c["matches"]] == ["Mattina", "Sera"]
        assert {m["id"] for m in c["matches"]} == {seeded["matches"]["d1_a"], seeded["matches"]["d1_b"]}
        assert all(m["team_name"] for m in c["matches"])

    def test_coach_conflict_has_opponent(self, resp, seeded):
        c = self._mine_coach(resp, seeded)[0]
        assert all("opponent" in m for m in c["matches"]), "opponent missing in coach conflict matches"

    def test_past_excluded(self, resp, seeded):
        assert all(c["date"] != seeded["past"] for c in self._mine_coach(resp, seeded))

    def _mine_venue(self, resp, seeded):
        ids = set(seeded["matches"].values())
        return [v for v in resp["venue_conflicts"] if any(m["id"] in ids for m in v["matches"])]

    def test_venue_conflict_normalized(self, resp, seeded):
        mine = self._mine_venue(resp, seeded)
        assert len(mine) == 1, mine
        v = mine[0]
        assert v["date"] == seeded["D2"]
        assert {m["id"] for m in v["matches"]} == {seeded["matches"]["d2_a"], seeded["matches"]["d2_c"]}
        assert [m["time"] for m in v["matches"]] == ["15:00", "16:30"]
        assert all(m["opponent"].startswith("TEST_OPP") for m in v["matches"])
        assert all(m["home_away"] == "home" for m in v["matches"])

    def test_two_hours_apart_not_conflict(self, resp, seeded):
        assert all(v["date"] != seeded["D3"] for v in self._mine_venue(resp, seeded))

    def test_away_ignored(self, resp, seeded):
        assert all(v["date"] != seeded["D4"] for v in self._mine_venue(resp, seeded))
