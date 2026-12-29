# Paper (pen-signed) collaboratore quietanza: admin preview/register via POST /api/collaboratore/{id}/compensation/receipt
import os
import io
import base64
import uuid
import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient
from PIL import Image
from pypdf import PdfReader, PdfWriter

load_dotenv('/app/frontend/.env')
load_dotenv('/app/backend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = BASE_URL + '/api'
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]

ADMIN = {'email': 'vincenzo.ciucarelli@gmail.com', 'password': 'Test1234'}
DIRIGENTE = {'email': 'lella@dir.com', 'password': 'Test1234'}


def _login(creds):
    r = requests.post(API + '/auth/login', json=creds, timeout=30)
    if r.status_code != 200:
        pytest.skip(f"login failed {creds['email']}: {r.status_code}")
    d = r.json()
    return {'Authorization': 'Bearer ' + (d.get('access_token') or d.get('token'))}


def _pdf_text(b):
    return '\n'.join((p.extract_text() or '') for p in PdfReader(io.BytesIO(b)).pages)


def _jpeg_b64():
    img = Image.new('RGB', (800, 1100), 'white')
    b = io.BytesIO(); img.save(b, 'JPEG')
    return base64.b64encode(b.getvalue()).decode()


def _pdf2_b64():
    w = PdfWriter(); w.add_blank_page(595, 842); w.add_blank_page(595, 842)
    b = io.BytesIO(); w.write(b)
    return base64.b64encode(b.getvalue()).decode()


def _collab_doc(cid, sid, **over):
    d = {'id': cid, 'role': 'collaboratore', 'society_id': sid, 'full_name': 'ZZ TEST_ROSSI MARIO',
         'first_name': 'MARIO', 'last_name': 'ZZ TEST_ROSSI', 'fiscal_code': 'RSSMRA80A01G478X', 'email': '',
         'monthly_compensation': 300, 'other_annual_compensation': 1200, 'birth_date': '1980-01-01',
         'birth_place': 'Perugia', 'birth_country': 'Italia', 'birth_province': 'PG', 'nationality': 'Italiana',
         'address': 'Via Roma 1', 'city': 'Perugia', 'cap': '06100', 'province': 'PG',
         'residence_address': 'Via Roma 1', 'residence_city': 'Perugia', 'iban': 'IT60X0542811101000000123456',
         'phone': '3331234567', 'contract_start_date': '2026-11-01'}
    d.update(over)
    return d


BODY = {'month': 11, 'year': 2026, 'amount_gross': 300, 'signature_base64': '',
        'external_compensation_amount': 150, 'external_compensation_none': False}


@pytest.fixture(scope='module')
def ctx():
    H = _login(ADMIN)
    sid = db.users.find_one({'email': ADMIN['email']}).get('society_id')
    ids = {'ok': 'zzcol-' + uuid.uuid4().hex[:6], 'inc': 'zzcol-' + uuid.uuid4().hex[:6],
           'chrono': 'zzcol-' + uuid.uuid4().hex[:6], 'other': 'zzcol-' + uuid.uuid4().hex[:6]}
    db.users.insert_one(_collab_doc(ids['ok'], sid))
    db.users.insert_one(_collab_doc(ids['inc'], sid, fiscal_code='', birth_date=''))
    db.users.insert_one(_collab_doc(ids['chrono'], sid, contract_start_date='2026-09-01'))
    db.users.insert_one(_collab_doc(ids['other'], 'zz-other-society'))
    # seeded UNSIGNED record for Nov (as shown in Gestione Quietanze)
    seeded_id = 'zzcomp-' + uuid.uuid4().hex[:6]
    db.collaboratore_compensations.insert_one({'id': seeded_id, 'collaboratore_id': ids['ok'], 'month': 11, 'year': 2026,
                                               'amount_gross': 300, 'receipt_signed': False})
    yield {'H': H, 'sid': sid, 'ids': ids, 'seeded_id': seeded_id}
    for cid in ids.values():
        db.signed_documents.delete_many({'collaboratore_id': cid})
        db.collaboratore_compensations.delete_many({'collaboratore_id': cid})
        db.external_compensations.delete_many({'user_id': cid})
        db.users.delete_one({'id': cid})


def _post(cid, body, H):
    return requests.post(f'{API}/collaboratore/{cid}/compensation/receipt', json=body, headers=H, timeout=60)


class TestPaperReceiptAuth:
    def test_non_admin_paper_mode_forbidden(self, ctx):
        Hd = _login(DIRIGENTE)
        r = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'preview'}, Hd)
        assert r.status_code == 403, r.text

    def test_admin_without_paper_mode_forbidden(self, ctx):
        r = _post(ctx['ids']['ok'], BODY, ctx['H'])
        assert r.status_code == 403, r.text

    def test_invalid_paper_mode_rejected(self, ctx):
        r = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'foo'}, ctx['H'])
        assert r.status_code == 403, r.text

    def test_other_society_collaboratore_404(self, ctx):
        r = _post(ctx['ids']['other'], {**BODY, 'paper_mode': 'preview'}, ctx['H'])
        assert r.status_code == 404, r.text


class TestPaperReceiptValidation:
    def test_incomplete_anagrafica_400_message(self, ctx):
        r = _post(ctx['ids']['inc'], {**BODY, 'paper_mode': 'preview'}, ctx['H'])
        assert r.status_code == 400, r.text
        d = r.json()['detail']
        assert isinstance(d, dict) and d.get('message'), d

    def test_chronology_enforced(self, ctx):
        r = _post(ctx['ids']['chrono'], {**BODY, 'paper_mode': 'preview'}, ctx['H'])
        assert r.status_code == 400, r.text
        print('chrono detail:', r.json().get('detail'))

    def test_register_requires_date_and_scan(self, ctx):
        r1 = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'register', 'paper_scan_base64': _jpeg_b64()}, ctx['H'])
        r2 = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'register', 'paper_signed_date': '2026-12-20'}, ctx['H'])
        assert r1.status_code == 400 and r2.status_code == 400, (r1.text, r2.text)

    def test_register_invalid_date(self, ctx):
        r = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'register', 'paper_signed_date': '20-12-2026',
                                     'paper_scan_base64': _jpeg_b64()}, ctx['H'])
        assert r.status_code == 400, r.text
        assert db.signed_documents.count_documents({'collaboratore_id': ctx['ids']['ok']}) == 0

    def test_register_garbage_scan_400_no_save(self, ctx):
        r = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'register', 'paper_signed_date': '2026-12-20',
                                     'paper_scan_base64': base64.b64encode(b'not an image').decode()}, ctx['H'])
        assert r.status_code == 400, r.text
        assert db.signed_documents.count_documents({'collaboratore_id': ctx['ids']['ok']}) == 0
        assert db.collaboratore_compensations.find_one({'id': ctx['seeded_id']})['receipt_signed'] is False


class TestPaperReceiptFlow:
    def test_preview_returns_pdf_and_saves_nothing(self, ctx):
        cid = ctx['ids']['ok']
        r = _post(cid, {**BODY, 'paper_mode': 'preview'}, ctx['H'])
        assert r.status_code == 200, r.text
        d = r.json()
        assert d['preview'] is True and d['document_type'] == 'collaboratore_compensation_receipt'
        pdf = base64.b64decode(d['pdf_base64'])
        assert pdf.startswith(b'%PDF')
        txt = _pdf_text(pdf)
        print(txt[:3000])
        assert 'RSSMRA80A01G478X' in txt
        assert '____ / ____' in txt  # blank date
        assert 'altre associazioni' in txt.lower()
        assert db.signed_documents.count_documents({'collaboratore_id': cid}) == 0
        assert db.external_compensations.count_documents({'user_id': cid}) == 0
        assert db.collaboratore_compensations.find_one({'id': ctx['seeded_id']})['receipt_signed'] is False

    def test_register_jpeg_marks_signed(self, ctx):
        cid = ctx['ids']['ok']
        r = _post(cid, {**BODY, 'paper_mode': 'register', 'paper_signed_date': '2026-12-20',
                        'paper_scan_base64': _jpeg_b64()}, ctx['H'])
        assert r.status_code == 200, r.text
        doc = db.signed_documents.find_one({'collaboratore_id': cid, 'month': 11})
        assert doc and doc['signed_on_paper'] is True
        assert doc['signed_at'].strftime('%Y-%m-%d') == '2026-12-20'
        assert len(PdfReader(io.BytesIO(base64.b64decode(doc['pdf_base64']))).pages) == 2
        comps = list(db.collaboratore_compensations.find({'collaboratore_id': cid, 'year': 2026, 'month': 11}))
        assert len(comps) == 1 and comps[0]['id'] == ctx['seeded_id']  # existing record updated, no duplicate
        c = comps[0]
        assert c['receipt_signed'] is True and c['signed_on_paper'] is True
        assert c['receipt_signature_base64'] == '' and c['receipt_document_id'] == doc['id']
        ext = list(db.external_compensations.find({'user_id': cid}))
        assert len(ext) == 1 and float(ext[0]['amount']) == 150.0
        # registered PDF must contain date/sign text consistent with paper
        print('REGISTERED PDF TEXT:', _pdf_text(base64.b64decode(doc['pdf_base64']))[-800:])

    def test_register_again_already_signed(self, ctx):
        r = _post(ctx['ids']['ok'], {**BODY, 'paper_mode': 'register', 'paper_signed_date': '2026-12-20',
                                     'paper_scan_base64': _jpeg_b64()}, ctx['H'])
        assert r.status_code == 400, r.text
        assert db.signed_documents.count_documents({'collaboratore_id': ctx['ids']['ok']}) == 1

    def test_register_pdf_scan_next_month(self, ctx):
        cid = ctx['ids']['ok']
        body = {**BODY, 'month': 12, 'external_compensation_amount': 0, 'external_compensation_none': True}
        p = _post(cid, {**body, 'paper_mode': 'preview'}, ctx['H'])
        assert p.status_code == 200, p.text
        print('Dec preview yearly_total', p.json()['yearly_total'])
        r = _post(cid, {**body, 'paper_mode': 'register', 'paper_signed_date': '2026-12-28',
                        'paper_scan_base64': 'data:application/pdf;base64,' + _pdf2_b64()}, ctx['H'])
        assert r.status_code == 200, r.text
        doc = db.signed_documents.find_one({'collaboratore_id': cid, 'month': 12})
        assert len(PdfReader(io.BytesIO(base64.b64decode(doc['pdf_base64']))).pages) == 3
        c = db.collaboratore_compensations.find_one({'collaboratore_id': cid, 'month': 12, 'year': 2026})
        assert c['receipt_signed'] is True and c['signed_on_paper'] is True

    def test_registered_visible_in_admin_list(self, ctx):
        r = requests.get(API + '/admin/quietanze/all', headers=ctx['H'], timeout=60)
        assert r.status_code == 200
        data = r.json()
        items = data if isinstance(data, list) else (data.get('receipts') or data.get('items') or [])
        mine = [i for i in items if i.get('user_id') == ctx['ids']['ok']]
        assert len(mine) == 2 and all(i['receipt_signed'] for i in mine), mine
