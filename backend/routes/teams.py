"""
Teams routes:
- POST   /teams                              create team
- GET    /teams                              list teams (society scope)
- GET    /teams/{team_id}                    team detail (with coaches/dirigenti info)
- PATCH  /teams/{team_id}                    update team
- POST   /teams/{team_id}/assign-coaches     assign coaches
- POST   /teams/{team_id}/assign-dirigenti   assign dirigenti
- GET    /teams/{team_id}/payment-info       payment info
- GET    /teams/{team_id}/coach              first coach (legacy + all_coaches)
- GET    /teams/{team_id}/athletes-count     count athletes
- GET    /teams/{team_id}/athletes           list athletes
- GET    /teams/athletes-count/all           map team_id -> count
- DELETE /teams/{team_id}                    delete (only if empty)
"""
from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException

from database import db
from auth_utils import get_current_user
from models.enums import UserRole
from models.team_models import Team, TeamCreate, TeamUpdate, AssignmentRequest
from utils import clean_mongo_doc, clean_mongo_docs, compress_base64_image

router = APIRouter()


def _parse_date(date_str):
    """Parse date string in DD/MM/YYYY, YYYY-MM-DD, or ISO format."""
    if not date_str:
        return None
    date_str = date_str.strip()
    if '/' in date_str:
        parts = date_str.split('/')
        if len(parts) == 3:
            d, m, y = parts
            if len(y) == 2:
                y = '20' + y
            return datetime(int(y), int(m), int(d))
    if '-' in date_str:
        parts = date_str.split('-')
        if len(parts) == 3:
            a, b, c = parts
            if len(a) == 4:
                return datetime(int(a), int(b), int(c))
            elif len(a) == 2:
                return datetime(2000 + int(a), int(b), int(c))
    try:
        return datetime.fromisoformat(date_str)
    except ValueError:
        return None


@router.post("/teams", response_model=Team)
async def create_team(team_data: TeamCreate, current_user = Depends(get_current_user)):
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può creare squadre")
    
    training_sessions = team_data.training_sessions or []
    if not training_sessions and team_data.trainings:
        training_sessions = team_data.trainings
    
    team = Team(
        name=team_data.name,
        description=team_data.description,
        society_id=current_user.get("society_id"),
        created_by_admin_id=current_user["id"],
        is_prima_squadra=team_data.is_prima_squadra,
        total_amount=team_data.total_amount,
        installments=team_data.installments or [],
        installment_1_amount=team_data.installment_1_amount,
        installment_2_amount=team_data.installment_2_amount,
        installment_2_due_date=_parse_date(team_data.installment_2_due_date),
        installment_3_amount=team_data.installment_3_amount,
        installment_3_due_date=_parse_date(team_data.installment_3_due_date),
        bank_info=team_data.bank_info,
        paypal_email=team_data.paypal_email,
        venue=team_data.venue if team_data.venue else None,
        training_schedule=team_data.training_schedule if team_data.training_schedule else None,
        training_sessions=training_sessions,
        match_day=team_data.match_day if team_data.match_day else None,
        rifinitura=team_data.rifinitura if team_data.rifinitura else None,
        championships=team_data.championships if team_data.championships else None,
        calendar_link=team_data.calendar_link if team_data.calendar_link else None,
        certificate_type_required=team_data.certificate_type_required or "agonistico",
        activity_start_date=team_data.activity_start_date if team_data.activity_start_date else None,
        trainings_provisional=bool(team_data.trainings_provisional),
        kit_type=team_data.kit_type if team_data.kit_type else None,
    )
    await db.teams.insert_one(team.dict())
    return team


@router.get("/teams", response_model=None)
async def get_teams(current_user = Depends(get_current_user)):
    import os as _os
    society_id = current_user.get("society_id")
    # Exclude heavy base64 image fields from the list response to keep it small.
    # Dedicated endpoint /teams/{team_id}/photo.jpg serves the image when needed.
    teams = await db.teams.find(
        {"society_id": society_id},
        {"team_photo": 0, "team_logo": 0},
    ).to_list(1000)
    clean_mongo_docs(teams)
    # 🆕 Foto squadra servita via URL (object storage o fallback base64 legacy).
    # Query leggera: id delle squadre con base64 legacy (il campo è escluso sopra).
    legacy_photo_ids = set()
    async for t in db.teams.find(
        {"society_id": society_id, "team_photo": {"$exists": True, "$nin": [None, ""]}},
        {"_id": 0, "id": 1},
    ):
        legacy_photo_ids.add(t["id"])
    base_url = _os.environ.get("EXPO_PUBLIC_BACKEND_URL") or _os.environ.get("FRONTEND_URL") or ""
    result = []
    for team in teams:
        t = Team(**team).dict()
        _has = bool(team.get("team_photo_storage_path") or (team["id"] in legacy_photo_ids))
        t["has_team_photo"] = _has
        t["team_photo_url"] = (f"{base_url}/api/teams/{team['id']}/photo.jpg" if (_has and base_url) else None)
        result.append(t)
    return result


@router.get("/teams/athletes-count/all")
async def get_all_teams_athletes_count(current_user = Depends(get_current_user)):
    """Get the count of athletes for all teams - OPTIMIZED with aggregation."""
    if current_user["role"] not in (UserRole.ADMIN, "coordinatore"):
        raise HTTPException(status_code=403, detail="Solo admin può vedere queste statistiche")
    society_id = current_user.get("society_id")
    # 🆕 16/08/2026 — Conta gli atleti presenti nella squadra in QUALSIASI slot
    # (squadra principale + aggiuntive), unificando array canonico team_ids e i
    # campi legacy team_id/team_id_2. Ogni atleta conta una volta per ciascuna
    # squadra in cui gioca (numero reale dei componenti, es. seconde/terze squadre).
    pipeline = [
        {"$match": {"society_id": society_id}},
        {"$project": {"all_teams": {"$setUnion": [
            {"$ifNull": ["$team_ids", []]},
            {"$cond": [{"$ifNull": ["$team_id", False]}, ["$team_id"], []]},
            {"$cond": [{"$ifNull": ["$team_id_2", False]}, ["$team_id_2"], []]},
        ]}}},
        {"$unwind": "$all_teams"},
        {"$group": {"_id": "$all_teams", "count": {"$sum": 1}}},
    ]
    counts = await db.athletes.aggregate(pipeline).to_list(1000)
    result = {item["_id"]: item["count"] for item in counts if item["_id"]}
    teams = await db.teams.find({"society_id": society_id}, {"_id": 0, "id": 1}).to_list(1000)
    for team in teams:
        if team["id"] not in result:
            result[team["id"]] = 0
    return result


@router.get("/teams/{team_id}", response_model=None)
async def get_team(team_id: str, current_user = Depends(get_current_user)):
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    # 🚀 12/08/2026 — Backfill automatico: se la foto squadra è pesante (vecchie
    # foto caricate senza compressione), la comprimo e la salvo alla prima
    # apertura, così il DB e la pagina si alleggeriscono nel tempo.
    for _imgk in ('team_photo', 'team_logo'):
        _val = team.get(_imgk)
        if isinstance(_val, str) and len(_val) > 500_000:
            # 🚀 18/08/2026 — Compressione OFF dall'event loop (thread separato):
            # su Render (1 worker) la compressione sincrona bloccava tutte le altre
            # richieste finché non finiva.
            import asyncio as _asyncio_team
            _compressed = await _asyncio_team.to_thread(compress_base64_image, _val)
            if _compressed and _compressed != _val and len(_compressed) < len(_val):
                team[_imgk] = _compressed
                try:
                    await db.teams.update_one({"id": team_id}, {"$set": {_imgk: _compressed}})
                except Exception:
                    pass
    clean_mongo_doc(team)
    
    coaches = await db.users.find({"role": "coach", "assigned_teams": team_id}).to_list(10)
    coach_info = []
    for coach in coaches:
        coach_info.append({
            "id": coach.get("id"),
            "full_name": coach.get("full_name", ""),
            "email": coach.get("email", ""),
            "phone": coach.get("phone", ""),
            "profile_photo": coach.get("profile_photo", ""),
            "profile_photo_artistic": coach.get("profile_photo_artistic", ""),
        })
    
    dirigenti = await db.users.find({
        "role": {"$in": ["admin", "viewer", "dirigente", "coordinatore"]},
        "assigned_teams": team_id
    }).to_list(20)
    dirigenti_info = []
    for dirigente in dirigenti:
        dirigenti_info.append({
            "id": dirigente.get("id"),
            "full_name": dirigente.get("full_name", ""),
            "email": dirigente.get("email", ""),
            "phone": dirigente.get("phone", ""),
            "profile_photo": dirigente.get("profile_photo", ""),
            "profile_photo_artistic": dirigente.get("profile_photo_artistic", ""),
            "qualification": dirigente.get("qualification", ""),
            "qualifications": dirigente.get("qualifications", []),
        })

    # 🆕 03/08/2026 — Collaboratori assegnati alla squadra
    collaboratori = await db.users.find({
        "role": "collaboratore",
        "assigned_teams": team_id
    }).to_list(10)
    collaboratori_info = []
    for collab in collaboratori:
        collaboratori_info.append({
            "id": collab.get("id"),
            "full_name": collab.get("full_name", ""),
            "email": collab.get("email", ""),
            "phone": collab.get("phone", ""),
            "profile_photo": collab.get("profile_photo", ""),
            "profile_photo_artistic": collab.get("profile_photo_artistic", ""),
        })

    # 🆕 12/08/2026 — Staff FIPAV assegnato: segnapunti, dirigenti accompagnatori, arbitri
    async def _staff_info(ids):
        out = []
        if ids:
            async for u in db.users.find({"id": {"$in": ids}}):
                out.append({
                    "id": u.get("id"), "full_name": u.get("full_name", ""),
                    "email": u.get("email", ""), "phone": u.get("phone", ""),
                    "profile_photo": u.get("profile_photo", ""),
                    "is_scorekeeper": bool(u.get("is_scorekeeper")),
                    "is_referee": bool(u.get("is_referee")),
                    "is_accompanying_manager": bool(u.get("is_accompanying_manager")),
                })
        return out
    scorekeepers_info = await _staff_info(team.get("scorekeeper_ids") or [])
    accompanying_info = await _staff_info(team.get("accompanying_ids") or [])
    referees_info = await _staff_info(team.get("referee_ids") or [])

    team_obj = Team(**team)
    team_dict = team_obj.dict()
    # 🆕 Foto squadra servita via URL (object storage o fallback base64 legacy).
    import os as _os
    _has_photo = bool(team.get("team_photo_storage_path")) or bool(team.get("team_photo"))
    _base_url = _os.environ.get("EXPO_PUBLIC_BACKEND_URL") or _os.environ.get("FRONTEND_URL") or ""
    team_dict["team_photo_url"] = (f"{_base_url}/api/teams/{team_id}/photo.jpg" if (_has_photo and _base_url) else None)
    team_dict["has_team_photo"] = _has_photo
    # Non inviare il base64 pesante: il client usa team_photo_url
    team_dict["team_photo"] = None
    team_dict["coach_info"] = coach_info
    team_dict["dirigenti_info"] = dirigenti_info
    team_dict["collaboratori_info"] = collaboratori_info
    team_dict["scorekeepers_info"] = scorekeepers_info
    team_dict["accompanying_info"] = accompanying_info
    team_dict["referees_info"] = referees_info
    return team_dict


async def _sync_unpaid_installments(team_id: str, new_insts: list, old_insts: list, force: bool = False) -> int:
    """🐛 25/12/2026 — Allinea le rate NON pagate già create per gli atleti della squadra
    agli importi/scadenze attuali della squadra (prima restavano col vecchio importo).
    force=False: aggiorna solo i record che avevano ancora il VECCHIO valore della squadra
    (non tocca importi personalizzati). force=True: allinea tutte le rate non pagate."""
    athlete_ids = [a["id"] async for a in db.athletes.find(
        {"team_id": team_id, "athlete_type": {"$ne": "compensated"}}, {"_id": 0, "id": 1})]
    if not athlete_ids:
        return 0
    updated = 0
    for idx, inst in enumerate(new_insts or []):
        try:
            new_amt = float(inst.get("amount") or 0)
        except (TypeError, ValueError):
            continue
        if new_amt <= 0:
            continue
        old = (old_insts or [])[idx] if idx < len(old_insts or []) else {}
        base_q = {"athlete_id": {"$in": athlete_ids}, "paid": {"$ne": True}, "installment_number": idx + 1}
        if force:
            res = await db.payments.update_many(
                base_q, {"$set": {"amount": new_amt, "due_date": inst.get("due_date")}})
            updated += res.modified_count
            continue
        try:
            old_amt = float(old.get("amount") or 0)
        except (TypeError, ValueError):
            old_amt = 0
        if old_amt and abs(old_amt - new_amt) > 0.001:
            res = await db.payments.update_many({**base_q, "amount": old_amt}, {"$set": {"amount": new_amt}})
            updated += res.modified_count
        if old.get("due_date") and old.get("due_date") != inst.get("due_date"):
            res = await db.payments.update_many({**base_q, "due_date": old.get("due_date")},
                                                {"$set": {"due_date": inst.get("due_date")}})
            updated += res.modified_count
    return updated


@router.post("/teams/{team_id}/sync-installments")
async def sync_team_installments(team_id: str, current_user = Depends(get_current_user)):
    """Riallinea TUTTE le rate non pagate degli atleti della squadra alle rate attuali."""
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin")
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    updated = await _sync_unpaid_installments(team_id, team.get("installments") or [], [], force=True)
    return {"success": True, "updated": updated}


@router.patch("/teams/{team_id}", response_model=Team)
async def update_team(team_id: str, team_data: TeamUpdate, current_user = Depends(get_current_user)):
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può modificare squadre")
    
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    
    update_dict = {}
    nullable_fields = {'rifinitura', 'description', 'championships', 'calendar_link', 'bank_info', 'paypal_email',
                       'installment_2_due_date', 'installment_3_due_date', 'activity_start_date'}
    
    for key, value in team_data.dict(exclude_unset=True).items():
        if value is None and key in nullable_fields:
            update_dict[key] = None
        elif value is not None:
            if "due_date" in key and isinstance(value, str):
                try:
                    update_dict[key] = datetime.fromisoformat(value)
                except ValueError:
                    try:
                        parts = value.split('/')
                        if len(parts) == 3:
                            update_dict[key] = datetime(int(parts[2]), int(parts[1]), int(parts[0]))
                    except Exception:
                        pass
            else:
                update_dict[key] = value
    
    if update_dict:
        # 🚀 12/08/2026 — Comprimi automaticamente le immagini caricate (stile
        # WhatsApp) per non appesantire il DB: le foto squadra passano da ~MB a ~KB.
        for _imgk in ('team_photo', 'team_logo'):
            if _imgk in update_dict and isinstance(update_dict[_imgk], str) and update_dict[_imgk]:
                update_dict[_imgk] = compress_base64_image(update_dict[_imgk])
        await db.teams.update_one({"id": team_id}, {"$set": update_dict})
        old_insts = team.get("installments") or []
        team.update(update_dict)
        if "installments" in update_dict:
            await _sync_unpaid_installments(team_id, update_dict["installments"] or [], old_insts)
    
    clean_mongo_doc(team)
    return Team(**team)


@router.post("/teams/{team_id}/assign-coaches")
async def assign_coaches_to_team(team_id: str, request: AssignmentRequest, current_user = Depends(get_current_user)):
    """Assign coaches to a team."""
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può assegnare coach")
    
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    
    coach_ids = request.ids
    await db.users.update_many(
        {"role": "coach", "assigned_teams": team_id},
        {"$pull": {"assigned_teams": team_id}}
    )
    if coach_ids:
        await db.users.update_many(
            {"id": {"$in": coach_ids}, "role": "coach"},
            {"$addToSet": {"assigned_teams": team_id}}
        )
    return {"success": True, "message": f"Coach assegnati alla squadra {team.get('name')}"}


@router.post("/teams/{team_id}/assign-dirigenti")
async def assign_dirigenti_to_team(team_id: str, request: AssignmentRequest, current_user = Depends(get_current_user)):
    """Assign dirigenti to a team."""
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può assegnare dirigenti")
    
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    
    dirigente_ids = request.ids
    _dir_roles = [UserRole.ADMIN, UserRole.VIEWER, UserRole.DIRIGENTE, UserRole.COORDINATORE]
    await db.users.update_many(
        {"role": {"$in": _dir_roles}, "assigned_teams": team_id},
        {"$pull": {"assigned_teams": team_id}}
    )
    if dirigente_ids:
        await db.users.update_many(
            {"id": {"$in": dirigente_ids}, "role": {"$in": _dir_roles}},
            {"$addToSet": {"assigned_teams": team_id}}
        )
    return {"success": True, "message": f"Dirigenti assegnati alla squadra {team.get('name')}"}


@router.post("/teams/{team_id}/assign-collaboratori")
async def assign_collaboratori_to_team(team_id: str, request: AssignmentRequest, current_user = Depends(get_current_user)):
    """🆕 03/08/2026 — Assign collaboratori to a team."""
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può assegnare collaboratori")

    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")

    collaboratore_ids = request.ids
    await db.users.update_many(
        {"role": UserRole.COLLABORATORE, "assigned_teams": team_id},
        {"$pull": {"assigned_teams": team_id}}
    )
    if collaboratore_ids:
        await db.users.update_many(
            {"id": {"$in": collaboratore_ids}, "role": UserRole.COLLABORATORE},
            {"$addToSet": {"assigned_teams": team_id}}
        )
    return {"success": True, "message": f"Collaboratori assegnati alla squadra {team.get('name')}"}


# 🆕 12/08/2026 — Assegnazione staff FIPAV (segnapunti, accompagnatori, arbitri).
# Gli ID vengono salvati direttamente sul documento squadra (non su assigned_teams,
# perché la stessa persona può ricoprire ruoli diversi in squadre diverse).
_FIPAV_FIELDS = {
    "scorekeepers": "scorekeeper_ids",
    "accompanying": "accompanying_ids",
    "referees": "referee_ids",
}


async def _assign_fipav_staff(team_id: str, kind: str, ids, current_user):
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può assegnare lo staff")
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    field = _FIPAV_FIELDS[kind]
    await db.teams.update_one({"id": team_id}, {"$set": {field: list(ids or [])}})
    return {"success": True, "message": f"Staff aggiornato per {team.get('name')}"}


@router.post("/teams/{team_id}/assign-scorekeepers")
async def assign_scorekeepers(team_id: str, request: AssignmentRequest, current_user = Depends(get_current_user)):
    return await _assign_fipav_staff(team_id, "scorekeepers", request.ids, current_user)


@router.post("/teams/{team_id}/assign-accompanying")
async def assign_accompanying(team_id: str, request: AssignmentRequest, current_user = Depends(get_current_user)):
    return await _assign_fipav_staff(team_id, "accompanying", request.ids, current_user)


@router.post("/teams/{team_id}/assign-referees")
async def assign_referees(team_id: str, request: AssignmentRequest, current_user = Depends(get_current_user)):
    return await _assign_fipav_staff(team_id, "referees", request.ids, current_user)


@router.get("/staff/qualified")
async def get_qualified_staff(qualification: str, current_user = Depends(get_current_user)):
    """Elenco staff (dirigenti + collaboratori) con una specifica qualifica FIPAV.
    qualification: scorekeeper | referee | accompanying"""
    if current_user["role"] not in (UserRole.ADMIN, UserRole.VIEWER, UserRole.DIRIGENTE, UserRole.COORDINATORE):
        raise HTTPException(status_code=403, detail="Non autorizzato")
    flag = {"scorekeeper": "is_scorekeeper", "referee": "is_referee", "accompanying": "is_accompanying_manager"}.get(qualification)
    if not flag:
        raise HTTPException(status_code=400, detail="Qualifica non valida")
    society_id = current_user.get("society_id")
    q = {
        "role": {"$in": ["admin", "viewer", "dirigente", "coordinatore", "collaboratore"]},
        flag: True,
    }
    if society_id:
        q["society_id"] = society_id
    out = []
    async for u in db.users.find(q):
        out.append({
            "id": u.get("id"), "full_name": u.get("full_name", ""),
            "profile_photo": u.get("profile_photo", ""),
            "role": u.get("role", ""),
        })
    return out



@router.get("/teams/{team_id}/payment-info")
async def get_team_payment_info(team_id: str, current_user = Depends(get_current_user)):
    """Get payment information for a specific team."""
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    clean_mongo_doc(team)
    return {
        "total_amount": team.get("total_amount", 0),
        "installments": team.get("installments", []),
        "installment_1_amount": team.get("installment_1_amount", 0),
        "installment_2_amount": team.get("installment_2_amount", 0),
        "installment_2_due_date": team.get("installment_2_due_date"),
        "installment_3_amount": team.get("installment_3_amount", 0),
        "installment_3_due_date": team.get("installment_3_due_date"),
        "bank_info": team.get("bank_info", ""),
        "paypal_email": team.get("paypal_email", ""),
        "kit_type": team.get("kit_type"),
    }


@router.get("/teams/{team_id}/coach")
async def get_team_coach(team_id: str, current_user = Depends(get_current_user)):
    """Get the coaches of a team."""
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    
    coaches = await db.users.find({"role": "coach", "assigned_teams": team_id}).to_list(10)
    if not coaches:
        raise HTTPException(status_code=404, detail="Nessun coach assegnato a questa squadra")
    
    result = []
    for coach in coaches:
        result.append({
            "id": coach.get("id"),
            "full_name": coach.get("full_name"),
            "profile_photo": coach.get("profile_photo"),
            "profile_photo_artistic": coach.get("profile_photo_artistic"),
            "phone": coach.get("phone")
        })
    return {**result[0], "all_coaches": result}


@router.get("/teams/{team_id}/athletes-count")
async def get_team_athletes_count(team_id: str, current_user = Depends(get_current_user)):
    """Get the count of athletes in a team."""
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    count = await db.athletes.count_documents({
        "$or": [{"team_id": team_id}, {"team_id_2": team_id}, {"team_ids": team_id}]
    })
    return {"count": count}


@router.get("/teams/{team_id}/athletes")
async def get_team_athletes(team_id: str, current_user = Depends(get_current_user)):
    """Get all athletes in a team - admin/coach/viewer only."""
    if current_user["role"] not in [UserRole.ADMIN, UserRole.COACH, UserRole.VIEWER]:
        raise HTTPException(status_code=403, detail="Non autorizzato")
    
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    
    athletes = await db.athletes.find({
        "$or": [{"team_id": team_id}, {"team_id_2": team_id}, {"team_ids": team_id}]
    }).to_list(1000)
    # Mappa id→nome squadre della società (per etichetta "Aggregata — paga in [X]")
    team_name_map = {}
    async for t in db.teams.find(
        ({"society_id": team.get("society_id")} if team.get("society_id") else {}),
        {"_id": 0, "id": 1, "name": 1}
    ):
        team_name_map[t.get("id")] = t.get("name") or ""
    result = []
    for athlete in athletes:
        tids = athlete.get("team_ids") or []
        primary_tid = tids[0] if tids else athlete.get("team_id")
        is_primary = (primary_tid == team_id)
        result.append({
            "id": athlete["id"],
            "full_name": athlete["full_name"],
            "first_name": athlete.get("first_name"),
            "last_name": athlete.get("last_name"),
            "team_id": athlete.get("team_id"),
            "is_primary_team": is_primary,
            "primary_team_id": primary_tid,
            "primary_team_name": (team["name"] if is_primary else team_name_map.get(primary_tid, "")),
            "status": athlete.get("status", "active"),
            "medical_certificate_expiry": athlete.get("medical_certificate_expiry"),
            "is_withdrawn": athlete.get("is_withdrawn", False),
            "withdrawal_reason": athlete.get("withdrawal_reason"),
        })
    return result


@router.delete("/teams/{team_id}")
async def delete_team(team_id: str, current_user = Depends(get_current_user)):
    """Delete a team (only if empty)."""
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin può eliminare squadre")
    
    team = await db.teams.find_one({"id": team_id})
    if not team:
        raise HTTPException(status_code=404, detail="Squadra non trovata")
    
    athletes_count = await db.athletes.count_documents({
        "$or": [{"team_id": team_id}, {"team_id_2": team_id}, {"team_ids": team_id}]
    })
    if athletes_count > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Impossibile eliminare la squadra: ci sono {athletes_count} atleti iscritti. Trasferire o eliminare gli atleti prima."
        )
    
    await db.teams.delete_one({"id": team_id})
    return {"message": "Squadra eliminata con successo"}
