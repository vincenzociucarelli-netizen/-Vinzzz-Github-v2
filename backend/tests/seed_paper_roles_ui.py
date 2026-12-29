# Seed/cleanup synthetic zzui- people (coach/dirigente/collaboratore/athlete) + UNSIGNED standard receipts for paper UI test (usage: seed | clean)
import os, sys, glob, json, uuid
from datetime import datetime
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = '/tmp/paper_ui_seed.json'
ANA = {'fiscal_code': 'RSSMRA80A01G478X', 'birth_date': '1980-01-01', 'birth_place': 'Perugia', 'birth_province': 'PG',
       'birth_country': 'Italia', 'nationality': 'Italiana', 'address': 'Via Roma 1', 'city': 'Perugia', 'cap': '06100',
       'province': 'PG', 'residence_address': 'Via Roma 1', 'residence_city': 'Perugia', 'iban': 'IT60X0542811101000000123456',
       'phone': '3331234567', 'contract_start_date': '2026-10-01', 'monthly_compensation': 300, 'email': ''}
ROLES = [('coach', 'users', 'coach_compensations', 'coach_id'),
         ('dirigente', 'users', 'dirigente_compensations', 'dirigente_id'),
         ('collaboratore', 'users', 'collaboratore_compensations', 'collaboratore_id'),
         ('athlete', 'athletes', 'athlete_compensation_receipts', 'athlete_id')]


def seed():
    sid = db.users.find_one({'email': 'vincenzo.ciucarelli@gmail.com'}).get('society_id')
    made = []
    for role, coll, ccoll, key in ROLES:
        pid = 'zzui-' + role + '-' + uuid.uuid4().hex[:4]
        d = {'id': pid, 'society_id': sid, 'first_name': 'MARIO', 'last_name': 'ZZUI ' + role.upper(),
             'full_name': 'ZZUI ' + role.upper() + ' MARIO', **ANA}
        if coll == 'users':
            d['role'] = role
        else:
            d.update({'athlete_type': 'compensated', 'is_compensated': True})
        db[coll].insert_one(d)
        cids = []
        for m in (11, 10):  # inserted out of order to verify year/month sort
            cid = 'zzui-c-' + uuid.uuid4().hex[:8]
            db[ccoll].insert_one({'id': cid, key: pid, 'society_id': sid, 'month': m, 'year': 2026, 'amount_gross': 300.0,
                                  'amount_net': 300.0, 'deductions': 0.0, 'received': False, 'receipt_signed': False,
                                  'created_at': datetime.utcnow()})
            cids.append(cid)
        made.append({'role': role, 'coll': coll, 'ccoll': ccoll, 'key': key, 'id': pid, 'cids': cids})
    json.dump(made, open(STATE, 'w'))
    print(json.dumps(made))


def cleanup():
    made = json.load(open(STATE))
    for m in made:
        pid = m['id']
        q = {'$or': [{'coach_id': pid}, {'dirigente_id': pid}, {'athlete_id': pid}, {'signer_id': pid},
                     {'collaboratore_id': pid}, {'user_id': pid}]}
        for d in db.signed_documents.find(q, {'pdf_path': 1, 'file_path': 1}):
            for k in ('pdf_path', 'file_path'):
                if d.get(k) and os.path.exists(d[k]):
                    os.remove(d[k])
        print('signed_docs', db.signed_documents.delete_many(q).deleted_count)
        for c in ('coach_compensations', 'dirigente_compensations', 'collaboratore_compensations',
                  'athlete_compensation_receipts', 'external_compensations'):
            n = db[c].delete_many(q).deleted_count
            if n:
                print(c, n)
        print(m['coll'], db[m['coll']].delete_one({'id': pid}).deleted_count)
    for f in glob.glob('/app/backend/signed_documents/*zzui-*'):
        os.remove(f)
    print('cleaned')


if __name__ == '__main__':
    seed() if sys.argv[1] == 'seed' else cleanup()
