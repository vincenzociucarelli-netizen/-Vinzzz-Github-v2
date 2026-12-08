# Titolo di studio FILTERS: read-only checks for /admin/team-roster and /users/parents payloads
import os
import pytest
import requests

BASE_URL = (os.environ.get('EXPO_PUBLIC_BACKEND_URL') or os.environ.get('EXPO_BACKEND_URL')).rstrip('/')
ADMIN = ("vincenzo.ciucarelli@gmail.com", "Test1234")
PARENT = ("armida.raschi@gmail.com", "Test1234")
ATHLETE_ID = "c0555a97927f4054ae84b1c9"


def _login(email, pwd):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pwd}, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.status_code}")
    tok = r.json().get("access_token") or r.json().get("token")
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {tok}"})
    return s


@pytest.fixture(scope="module")
def admin():
    return _login(*ADMIN)


@pytest.fixture(scope="module")
def parent():
    return _login(*PARENT)


@pytest.fixture(scope="module")
def roster_all(admin):
    r = admin.get(f"{BASE_URL}/api/admin/team-roster", params={"team_id": "ALL"}, timeout=60)
    assert r.status_code == 200, r.text[:300]
    return r.json()


@pytest.fixture(scope="module")
def parents_list(admin):
    r = admin.get(f"{BASE_URL}/api/users/parents", timeout=60)
    assert r.status_code == 200, r.text[:300]
    return r.json()


# --- Team roster (athletes)
class TestRosterTitolo:
    def test_all_athletes_have_titolo_keys(self, roster_all):
        aths = roster_all.get("athletes")
        assert isinstance(aths, list) and len(aths) > 0
        missing = [a.get("id") for a in aths if "titolo_studio" not in a or "titolo_studio_dettaglio" not in a]
        assert not missing, f"athletes missing titolo keys: {missing[:5]}"

    def test_titolo_values_are_strings(self, roster_all):
        for a in roster_all["athletes"]:
            assert isinstance(a["titolo_studio"], str)
            assert isinstance(a["titolo_studio_dettaglio"], str)

    def test_target_athlete_has_titolo(self, roster_all):
        a = next((x for x in roster_all["athletes"] if x["id"] == ATHLETE_ID), None)
        assert a is not None, "target athlete not in ALL roster"
        assert a["titolo_studio"], "titolo_studio empty"
        print("target athlete:", a["titolo_studio"], "|", a["titolo_studio_dettaglio"])

    def test_single_team_roster_has_titolo_keys(self, admin):
        teams = admin.get(f"{BASE_URL}/api/teams", timeout=30).json()
        assert teams
        r = admin.get(f"{BASE_URL}/api/admin/team-roster", params={"team_id": teams[0]["id"]}, timeout=60)
        assert r.status_code == 200
        for a in r.json().get("athletes", []):
            assert "titolo_studio" in a and "titolo_studio_dettaglio" in a

    def test_roster_invalid_team_404(self, admin):
        r = admin.get(f"{BASE_URL}/api/admin/team-roster", params={"team_id": "nonexistent_xyz"}, timeout=30)
        assert r.status_code == 404

    def test_roster_forbidden_for_parent(self, parent):
        r = parent.get(f"{BASE_URL}/api/admin/team-roster", params={"team_id": "ALL"}, timeout=30)
        assert r.status_code == 403


# --- Parents list
class TestParentsTitolo:
    def test_all_parents_have_titolo_keys(self, parents_list):
        assert isinstance(parents_list, list) and parents_list
        for p in parents_list:
            assert "titolo_studio" in p and "titolo_studio_dettaglio" in p
            assert isinstance(p["titolo_studio"], str)

    def test_armida_has_isef(self, parents_list):
        p = next((x for x in parents_list if x["email"].lower() == PARENT[0]), None)
        assert p is not None, "armida not in parents list"
        assert p["titolo_studio"] == "Diploma ISEF", p["titolo_studio"]

    def test_no_mongo_id(self, parents_list):
        assert all("_id" not in p for p in parents_list)

    def test_parents_forbidden_for_parent(self, parent):
        r = parent.get(f"{BASE_URL}/api/users/parents", timeout=30)
        assert r.status_code == 403
