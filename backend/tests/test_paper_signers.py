# Paper signers (quietanza su carta) — list/toggle regression + role preview endpoints
import os, json, pytest, requests
from dotenv import load_dotenv
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = BASE_URL + '/api'
STATE = '/tmp/paper_ui_seed.json'


def _login(email, pw):
    r = requests.post(API + '/auth/login', json={'email': email, 'password': pw})
    if r.status_code != 200:
        pytest.skip(f'login failed {email}')
    t = r.json()
    return {'Authorization': 'Bearer ' + (t.get('access_token') or t.get('token'))}


@pytest.fixture(scope='module')
def admin():
    return _login('vincenzo.ciucarelli@gmail.com', 'Test1234')


@pytest.fixture(scope='module')
def seeded():
    if not os.path.exists(STATE):
        pytest.skip('seed not present')
    return json.load(open(STATE))


class TestPaperSigners:
    def test_list_admin(self, admin):
        r = requests.get(API + '/admin/paper-signers', headers=admin)
        assert r.status_code == 200
        assert isinstance(r.json()['ids'], list)

    def test_list_non_admin_403(self):
        h = _login('lella@dir.com', 'Test1234')
        assert requests.get(API + '/admin/paper-signers', headers=h).status_code == 403
        assert requests.patch(API + '/admin/paper-signers/xyz', json={'on': True}, headers=h).status_code == 403

    def test_list_unauth(self):
        assert requests.get(API + '/admin/paper-signers').status_code in (401, 403)

    def test_toggle_unknown_404(self, admin):
        assert requests.patch(API + '/admin/paper-signers/zz-nope', json={'on': True}, headers=admin).status_code == 404

    def test_toggle_invalid_body_422(self, admin):
        assert requests.patch(API + '/admin/paper-signers/zz-nope', json={}, headers=admin).status_code == 422

    def test_toggle_on_off_user_and_athlete(self, admin, seeded):
        for p in seeded:
            r = requests.patch(API + f"/admin/paper-signers/{p['id']}", json={'on': True}, headers=admin)
            assert r.status_code == 200 and r.json()['paper_signer'] is True
            assert p['id'] in requests.get(API + '/admin/paper-signers', headers=admin).json()['ids']
            r = requests.patch(API + f"/admin/paper-signers/{p['id']}", json={'on': False}, headers=admin)
            assert r.status_code == 200
            assert p['id'] not in requests.get(API + '/admin/paper-signers', headers=admin).json()['ids']

    def test_preview_each_role(self, admin, seeded):
        url = {'coach': '/coach/{}/compensation/receipt', 'dirigente': '/dirigente/{}/compensation/receipt',
               'collaboratore': '/collaboratore/{}/compensation/receipt', 'athlete': '/athletes/{}/compensation/receipt-sign'}
        body = {'month': 10, 'year': 2026, 'amount_gross': 300, 'signature_base64': '', 'external_compensation_amount': 0,
                'external_compensation_none': True, 'paper_mode': 'preview'}
        for p in seeded:
            r = requests.post(API + url[p['role']].format(p['id']), json=body, headers=admin)
            assert r.status_code == 200, (p['role'], r.text[:300])
            d = r.json()
            assert d['preview'] is True and d['pdf_base64'] and d['pdf_filename'].endswith('.pdf')
