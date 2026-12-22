# Tests: Quota spettante 50% (tax_share_50), clearable contact/address fields, fiscal-receipt no parent fallback
import os
import pytest
import requests
from dotenv import load_dotenv

load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
ATHLETE_ID = "c0555a97927f4054ae84b1c9"
FIELDS = ["phone_athlete", "phone_mother", "phone_father", "email", "address", "city",
          "postal_code", "province", "tax_payer_first_name", "tax_payer_last_name",
          "tax_payer_fiscal_code", "tax_share_50"]


def _login(email, pw):
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed {email}: {r.status_code}")
    d = r.json()
    return d.get("access_token") or d.get("token")


@pytest.fixture(scope="module")
def admin():
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {_login('vincenzo.ciucarelli@gmail.com', 'Test1234')}"})
    return s


@pytest.fixture(scope="module", autouse=True)
def snapshot(admin):
    r = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}")
    assert r.status_code == 200, r.text
    orig = r.json()
    yield orig
    restore = {k: (orig.get(k) if orig.get(k) is not None else ("" if k != "tax_share_50" else False)) for k in FIELDS}
    rr = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json=restore)
    print("RESTORE", rr.status_code, restore)


# tax_share_50 persistence
class TestTaxShare50:
    def test_set_true_persists(self, admin):
        r = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"tax_share_50": True})
        assert r.status_code == 200, r.text
        assert r.json().get("tax_share_50") is True
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}").json()
        assert g.get("tax_share_50") is True

    def test_receipt_share_50_true(self, admin):
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"tax_share_50": True})
        r = admin.get(f"{BASE_URL}/api/payments/{ATHLETE_ID}/fiscal-receipt")
        assert r.status_code == 200, r.text
        assert r.json()["parent"]["share_50"] is True

    def test_set_false_persists(self, admin):
        r = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"tax_share_50": False})
        assert r.status_code == 200
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}").json()
        assert g.get("tax_share_50") is False
        rec = admin.get(f"{BASE_URL}/api/payments/{ATHLETE_ID}/fiscal-receipt").json()
        assert rec["parent"]["share_50"] is False

    def test_null_does_not_change(self, admin):
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"tax_share_50": True})
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"tax_share_50": None, "city": "TEST_City"})
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}").json()
        assert g.get("tax_share_50") is True
        assert g.get("city") == "TEST_City"


# Fiscal receipt: tax payer data used as-is, no fallback to linked parent
class TestFiscalReceiptParent:
    def test_empty_tax_payer_returns_blank(self, admin):
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={
            "tax_payer_first_name": "", "tax_payer_last_name": "", "tax_payer_fiscal_code": ""})
        p = admin.get(f"{BASE_URL}/api/payments/{ATHLETE_ID}/fiscal-receipt").json()["parent"]
        assert p["first_name"] == "" and p["last_name"] == "" and p["fiscal_code"] == ""

    def test_filled_tax_payer_returned(self, admin):
        admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={
            "tax_payer_first_name": "TEST_Nome", "tax_payer_last_name": "TEST_Cognome",
            "tax_payer_fiscal_code": "TSTCGN80A01G478X"})
        p = admin.get(f"{BASE_URL}/api/payments/{ATHLETE_ID}/fiscal-receipt").json()["parent"]
        assert p["first_name"] == "TEST_Nome"
        assert p["last_name"] == "TEST_Cognome"
        assert p["fiscal_code"] == "TSTCGN80A01G478X"


# Clearing contact/address fields with empty strings
class TestClearFields:
    def test_set_then_clear(self, admin):
        filled = {"phone_athlete": "3330000001", "phone_mother": "3330000002", "phone_father": "3330000003",
                  "email": "test_clear@example.com", "address": "TEST_Via 1", "city": "TEST_Citta",
                  "postal_code": "06100", "province": "PG"}
        r = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json=filled)
        assert r.status_code == 200, r.text
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}").json()
        for k, v in filled.items():
            assert g.get(k) == v, k
        r = admin.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={k: "" for k in filled})
        assert r.status_code == 200, r.text
        g = admin.get(f"{BASE_URL}/api/athletes/{ATHLETE_ID}").json()
        for k in filled:
            assert (g.get(k) or "") == "", f"{k} not cleared: {g.get(k)}"
        rec = admin.get(f"{BASE_URL}/api/payments/{ATHLETE_ID}/fiscal-receipt").json()["athlete"]
        assert rec["address"] == "" and rec["city"] == ""


# Permissions: unlinked parent cannot patch
class TestParentPermission:
    def test_unlinked_parent_forbidden(self):
        t = _login("armida.raschi@gmail.com", "Test1234")
        r = requests.patch(f"{BASE_URL}/api/athletes/{ATHLETE_ID}", json={"tax_share_50": True},
                           headers={"Authorization": f"Bearer {t}"})
        assert r.status_code == 403
        r2 = requests.get(f"{BASE_URL}/api/payments/{ATHLETE_ID}/fiscal-receipt",
                          headers={"Authorization": f"Bearer {t}"})
        assert r2.status_code == 403
