# Titolo di studio (parent/adult athlete) + admin qualified-education list + push endpoints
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
        pytest.skip(f"login failed for {email}: {r.status_code} {r.text[:200]}")
    d = r.json()
    tok = d.get("access_token") or d.get("token")
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {tok}", "Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def admin():
    return _login(*ADMIN)


@pytest.fixture(scope="module")
def parent():
    return _login(*PARENT)


@pytest.fixture(scope="module")
def athlete_original(admin):
    r = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


# --- Parent: PATCH /auth/me titolo_studio
class TestParentTitolo:
    def test_patch_and_get_me(self, parent):
        r = parent.patch(f"{BASE_URL}/api/auth/me", json={"titolo_studio": "Laurea in Scienze Motorie", "titolo_studio_dettaglio": ""}, timeout=30)
        assert r.status_code == 200, r.text
        g = parent.get(f"{BASE_URL}/api/auth/me", timeout=30)
        assert g.status_code == 200
        d = g.json()
        assert d.get("titolo_studio") == "Laurea in Scienze Motorie"
        assert "titolo_studio_dettaglio" in d
        assert d.get("titolo_studio_dettaglio") in ("", None)

    def test_patch_altro_with_detail(self, parent):
        r = parent.patch(f"{BASE_URL}/api/auth/me", json={"titolo_studio": "Altro", "titolo_studio_dettaglio": "TEST_Corso"}, timeout=30)
        assert r.status_code == 200
        d = parent.get(f"{BASE_URL}/api/auth/me", timeout=30).json()
        assert d["titolo_studio"] == "Altro" and d["titolo_studio_dettaglio"] == "TEST_Corso"
        # restore to qualified for list test
        parent.patch(f"{BASE_URL}/api/auth/me", json={"titolo_studio": "Laurea in Scienze Motorie", "titolo_studio_dettaglio": ""}, timeout=30)


# --- Adult athlete: PATCH /athletes/{id}
class TestAthleteTitolo:
    def test_athlete_is_adult(self, athlete_original):
        assert athlete_original.get("is_minor") is not True

    def test_patch_altra_laurea(self, admin):
        r = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"titolo_studio": "Altra laurea", "titolo_studio_dettaglio": "Giurisprudenza"}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json().get("titolo_studio") == "Altra laurea"
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", timeout=30).json()
        assert g.get("titolo_studio") == "Altra laurea"
        assert g.get("titolo_studio_dettaglio") == "Giurisprudenza"

    def test_patch_isef(self, admin):
        r = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"titolo_studio": "Diploma ISEF", "titolo_studio_dettaglio": ""}, timeout=30)
        assert r.status_code == 200
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", timeout=30).json()
        assert g.get("titolo_studio") == "Diploma ISEF"
        assert g.get("titolo_studio_dettaglio") in ("", None)

    def test_patch_isef_with_null_detail_like_frontend(self, admin):
        # Frontend sends `detail || null` -> null; check whether stale detail remains
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"titolo_studio": "Altra laurea", "titolo_studio_dettaglio": "Giurisprudenza"}, timeout=30)
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"titolo_studio": "Diploma ISEF", "titolo_studio_dettaglio": None}, timeout=30)
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", timeout=30).json()
        assert g.get("titolo_studio") == "Diploma ISEF"
        assert g.get("titolo_studio_dettaglio") in ("", None), f"stale detail: {g.get('titolo_studio_dettaglio')}"


# --- Admin qualified list
class TestQualifiedList:
    def test_list_contains_parent_and_athlete(self, admin, parent):
        parent.patch(f"{BASE_URL}/api/auth/me", json={"titolo_studio": "Laurea in Scienze Motorie", "titolo_studio_dettaglio": ""}, timeout=30)
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"titolo_studio": "Diploma ISEF", "titolo_studio_dettaglio": ""}, timeout=30)
        me = parent.get(f"{BASE_URL}/api/auth/me", timeout=30).json()
        r = admin.get(f"{BASE_URL}/api/admin/qualified-education", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert isinstance(d["count"], int) and isinstance(d["items"], list)
        assert d["count"] == len(d["items"])
        ids = {(i["type"], i["id"]): i for i in d["items"]}
        assert ("Genitore", me["id"]) in ids, f"parent not in list: {d}"
        assert ("Atleta", ATHLETE_ID) in ids, f"athlete not in list: {d}"
        assert ids[("Atleta", ATHLETE_ID)]["titolo_studio"] == "Diploma ISEF"
        for i in d["items"]:
            assert i["titolo_studio"] in ("Diploma ISEF", "Laurea in Scienze Motorie")

    def test_non_admin_forbidden(self, parent):
        r = parent.get(f"{BASE_URL}/api/admin/qualified-education", timeout=30)
        assert r.status_code == 403

    def test_unauth(self):
        r = requests.get(f"{BASE_URL}/api/admin/qualified-education", timeout=30)
        assert r.status_code in (401, 403)


# --- Push endpoints (light)
class TestPush:
    def test_vapid_key(self):
        r = requests.get(f"{BASE_URL}/api/push/vapid-public-key", timeout=30)
        assert r.status_code == 200
        assert isinstance(r.json().get("publicKey"), str) and len(r.json()["publicKey"]) > 20

    def test_subscribe_requires_auth(self):
        r = requests.post(f"{BASE_URL}/api/push/subscribe", json={"subscription": {"endpoint": "https://TEST_x"}}, timeout=30)
        assert r.status_code in (401, 403)

    def test_subscribe_invalid_payload(self, admin):
        r = admin.post(f"{BASE_URL}/api/push/subscribe", json={}, timeout=30)
        assert r.status_code == 400

    def test_push_test(self, admin):
        r = admin.post(f"{BASE_URL}/api/push/test", timeout=30)
        assert r.status_code == 200, r.text
        assert r.json().get("ok") is True
