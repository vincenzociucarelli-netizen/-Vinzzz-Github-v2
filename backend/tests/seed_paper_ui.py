# Seed/cleanup synthetic collaboratore for UI test of paper quietanza (usage: seed | clean)
import os, sys, json
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
CID = 'zzcol-uitest'
if sys.argv[1] == 'seed':
    sid = db.users.find_one({'email': 'vincenzo.ciucarelli@gmail.com'}).get('society_id')
    db.users.insert_one({'id': CID, 'role': 'collaboratore', 'society_id': sid, 'full_name': 'ZZ TEST_UI COLLAB',
        'first_name': 'COLLAB', 'last_name': 'ZZ TEST_UI', 'fiscal_code': 'RSSMRA80A01G478X', 'email': '',
        'monthly_compensation': 300, 'other_annual_compensation': 1200, 'birth_date': '1980-01-01',
        'birth_place': 'Perugia', 'birth_country': 'Italia', 'birth_province': 'PG', 'address': 'Via Roma 1',
        'city': 'Perugia', 'cap': '06100', 'province': 'PG', 'residence_address': 'Via Roma 1',
        'residence_city': 'Perugia', 'contract_start_date': '2026-10-01'})
    db.collaboratore_compensations.insert_many([
        {'id': 'zzcomp-ui-oct', 'collaboratore_id': CID, 'month': 10, 'year': 2026, 'amount_gross': 300, 'receipt_signed': True,
         'receipt_signed_date': '2026-11-02T10:00:00'},
        {'id': 'zzcomp-ui-nov', 'collaboratore_id': CID, 'month': 11, 'year': 2026, 'amount_gross': 300, 'receipt_signed': False}])
    print('seeded')
else:
    print(db.signed_documents.delete_many({'collaboratore_id': CID}).deleted_count,
          db.collaboratore_compensations.delete_many({'collaboratore_id': CID}).deleted_count,
          db.external_compensations.delete_many({'user_id': CID}).deleted_count,
          db.users.delete_one({'id': CID}).deleted_count)
