"""
🆕 01/08/2026 — Storico Pagamenti (Admin).

Endpoint di sola lettura per la contabilità di fine anno:
- GET /api/admin/payments/history
    Restituisce tutti i pagamenti della società con filtri per intervallo date,
    stato (pagato/parziale/in attesa/non pagato/rimborsato) e metodo.
    Ogni riga include atleta, squadra, importo, stato, metodo e riferimenti Stripe.
    L'export CSV viene generato lato frontend a partire da queste righe (filtrabili
    ulteriormente per atleta), coerentemente con le altre pagine di export.
"""
import re
from fastapi import APIRouter, Depends, HTTPException, Query
from typing import Optional
from datetime import datetime, timezone, date
from zoneinfo import ZoneInfo
from pydantic import BaseModel

from database import db
from auth_utils import get_current_user

async def _exclude_test_athletes(payments: list) -> list:
    """🆕 26/12/2026 — I pagamenti degli atleti segnati come "di test" non entrano in contabilità."""
    ids = {p.get("athlete_id") for p in payments if p.get("athlete_id")}
    if not ids:
        return payments
    test_ids = {a["id"] async for a in db.athletes.find(
        {"id": {"$in": list(ids)}, "is_test_user": True}, {"_id": 0, "id": 1})}
    return [p for p in payments if p.get("athlete_id") not in test_ids] if test_ids else payments


router = APIRouter()


def _rata_key_from_payment(p: dict) -> Optional[int]:
    """Numero rata (1/2/3) da installment_number oppure dedotto dalla descrizione
    ('RATA 1', 'Iscrizione - Rata 1', '1ª rata'). Coerente con /admin/payments/duplicates."""
    n = p.get("installment_number")
    if isinstance(n, int) and n > 0:
        return n
    text = f"{p.get('installment_name') or ''} {p.get('description') or ''}".lower()
    m = re.search(r'rata\s*n?[°\.\s]*([1-9])', text)
    if not m:
        m = re.search(r'([1-9])\s*[aª°]?\s*rata', text)
    return int(m.group(1)) if m else None


def _to_date(value) -> Optional[date]:
    """Normalizza datetime/str in date (per confronti di intervallo)."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00")).date()
        except Exception:
            return None
    return None


def _to_iso(value) -> str:
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).isoformat() if value.tzinfo else value.isoformat()
    if isinstance(value, str):
        return value
    return ""


def _method_group(pm: str) -> str:
    """Normalizza il metodo di pagamento in una chiave canonica per il FILTRO:
    stripe | cash | bank_transfer | other. Copre le etichette italiane salvate
    dai pagamenti manuali/import (es. 'Bonifico', 'Contanti', 'POS', 'Assegno')."""
    v = (pm or "").strip().lower()
    if not v:
        return "other"
    if v.startswith("stripe") or v in ("card", "carta", "credit_card", "carta di credito"):
        return "stripe"
    if v in ("cash", "contanti", "contante"):
        return "cash"
    if v in ("bonifico", "bonifico bancario", "bank", "bank_transfer", "wire", "transfer"):
        return "bank_transfer"
    return "other"


def _method_display(pm: str) -> str:
    """Etichetta leggibile per la visualizzazione (mantiene POS/Assegno, ecc.)."""
    v = (pm or "").strip()
    if not v:
        return "Altro"
    if v.lower().startswith("stripe"):
        return "Stripe (Carta)"
    return v


def _compute_status(p: dict) -> str:
    """Deriva lo stato del pagamento per la contabilità."""
    amount = float(p.get("amount", 0) or 0)
    paid_amount = float(p.get("paid_amount") or 0)
    if p.get("refunded") or float(p.get("refund_amount") or 0) > 0:
        return "refunded"
    if p.get("paid"):
        return "paid"
    if paid_amount > 0 and paid_amount < amount - 0.01:
        return "partial"
    if p.get("payment_method") == "stripe_pending":
        return "pending"
    return "unpaid"


@router.get("/admin/payments/history")
async def get_payments_history(
    date_from: Optional[str] = Query(None, description="YYYY-MM-DD (inclusivo)"),
    date_to: Optional[str] = Query(None, description="YYYY-MM-DD (inclusivo)"),
    status: str = Query("all", description="all|paid|partial|pending|unpaid|refunded"),
    method: str = Query("all", description="all|stripe|cash|bank_transfer|other"),
    current_user=Depends(get_current_user),
):
    """Storico pagamenti della società con filtri (sola lettura, admin/dirigente)."""
    if current_user.get("role") not in ("admin", "viewer"):
        raise HTTPException(status_code=403, detail="Solo admin")

    society_id = current_user.get("society_id")
    if not society_id:
        raise HTTPException(status_code=400, detail="Società non identificata")

    # Atleti della società (inclusi ritirati: servono per la contabilità storica)
    athletes = await db.athletes.find(
        {"society_id": society_id},
        {"id": 1, "first_name": 1, "last_name": 1, "team_id": 1},
    ).to_list(20000)
    athlete_map = {a["id"]: a for a in athletes}
    athlete_ids = list(athlete_map.keys())

    teams = await db.teams.find({"society_id": society_id}, {"id": 1, "name": 1}).to_list(500)
    team_map = {t["id"]: t.get("name", "") for t in teams}

    # Pagamenti: match per società diretta OR per atleta della società (copre record legacy)
    query = {"$or": [{"society_id": society_id}, {"athlete_id": {"$in": athlete_ids}}]}
    payments = await db.payments.find(query).to_list(100000)
    payments = await _exclude_test_athletes(payments)  # 🆕 26/12/2026 atleti di test fuori dalla contabilità

    # 🆕 Piani ricorrenti: per consolidare gli addebiti in un'unica riga nello storico
    rec_plans_list = await db.recurring_plans.find({"society_id": society_id}).to_list(100000)
    plan_map = {pl["id"]: pl for pl in rec_plans_list}
    rec_agg: dict = {}

    d_from = _to_date(date_from)
    d_to = _to_date(date_to)

    rows = []
    total_amount = 0.0
    total_paid = 0.0
    total_refunded = 0.0
    # 🆕 19/09/2026 — Saldo ancora da incassare (residuo) per flusso di cassa,
    # suddiviso per rata (1/2/3), pagamenti ricorrenti e altro.
    total_outstanding = 0.0
    out_rata1 = 0.0
    out_rata2 = 0.0
    out_rata3 = 0.0
    out_recurring = 0.0
    out_other = 0.0

    for p in payments:
        st = _compute_status(p)
        # Data "effettiva": pagamento se disponibile, altrimenti registrazione/creazione
        eff_raw = p.get("paid_date") or p.get("registration_date") or p.get("created_at")
        eff_date = _to_date(eff_raw)

        # Filtro intervallo date
        if d_from and (eff_date is None or eff_date < d_from):
            continue
        if d_to and (eff_date is None or eff_date > d_to):
            continue

        # Filtro stato
        if status != "all" and st != status:
            continue

        pm = p.get("payment_method") or ""
        pm_group = _method_group(pm)
        # Filtro metodo (per gruppo canonico)
        if method != "all" and pm_group != method:
            continue

        athlete = athlete_map.get(p.get("athlete_id"), {})
        athlete_name = f"{athlete.get('last_name','')} {athlete.get('first_name','')}".strip() or "—"

        amount = float(p.get("amount", 0) or 0)
        paid_amount = float(p.get("paid_amount") or (amount if p.get("paid") else 0) or 0)
        refund_amount = float(p.get("refund_amount") or 0)

        # 🆕 Pagamenti ricorrenti: NON creare una riga per ogni addebito. Aggrega per piano
        # (mostreremo una sola riga con il TOTALE rateizzato e il versato finora).
        if p.get("recurring_plan_id"):
            pid = p.get("recurring_plan_id")
            agg = rec_agg.setdefault(pid, {
                "paid": 0.0, "refund": 0.0, "latest": None, "latest_raw": None,
                "method": pm, "athlete_id": p.get("athlete_id"),
                "athlete_name": athlete_name, "team_name": team_map.get(athlete.get("team_id"), ""),
            })
            if st != "refunded":
                agg["paid"] += paid_amount
            agg["refund"] += refund_amount
            if eff_date and (agg["latest"] is None or eff_date > agg["latest"]):
                agg["latest"] = eff_date
                agg["latest_raw"] = eff_raw
                agg["method"] = pm
            continue

        total_amount += amount
        total_paid += paid_amount if st in ("paid", "partial") else 0.0
        total_refunded += refund_amount

        # 🆕 19/09/2026 — Residuo ancora da incassare (esclusi i rimborsati).
        if st != "refunded":
            residual = amount - paid_amount
            if residual < 0:
                residual = 0.0
            if residual > 0:
                total_outstanding += residual
                if p.get("recurring_plan_id"):
                    out_recurring += residual
                else:
                    inum = p.get("installment_number")
                    if inum == 1:
                        out_rata1 += residual
                    elif inum == 2:
                        out_rata2 += residual
                    elif inum == 3:
                        out_rata3 += residual
                    else:
                        out_other += residual

        rows.append({
            "id": p.get("id"),
            "date": _to_iso(eff_raw),
            "athlete_id": p.get("athlete_id"),
            "athlete_name": athlete_name,
            "team_name": team_map.get(athlete.get("team_id"), ""),
            "description": p.get("installment_name") or p.get("description") or "",
            "method": _method_display(pm),
            "status": st,
            "amount": round(amount, 2),
            "paid_amount": round(paid_amount, 2),
            "refund_amount": round(refund_amount, 2),
            "refund_reason": p.get("last_refund_reason") or "",
            "receipt_number": p.get("receipt_number") or "",
            "stripe_payment_intent": p.get("stripe_payment_intent") or "",
            # 🆕 19/09/2026 — Per il calcolo client del saldo da incassare per fascia
            "installment_number": p.get("installment_number"),
            "is_recurring": bool(p.get("recurring_plan_id")),
        })

    # 🆕 Righe consolidate dei piani ricorrenti: TOTALE rateizzato + versato finora
    for pid, agg in rec_agg.items():
        plan = plan_map.get(pid) or {}
        total = round(float(plan.get("total_amount") or agg["paid"] or 0), 2)
        paid = round(agg["paid"], 2)
        residual = round(max(total - paid, 0.0), 2)
        if paid <= 0.01 and total > 0:
            rstatus = "unpaid"
        elif residual <= 0.01:
            rstatus = "paid"
        else:
            rstatus = "partial"
        if status != "all" and rstatus != status:
            continue
        total_amount += total
        total_paid += paid
        total_refunded += agg["refund"]
        if residual > 0:
            total_outstanding += residual
            out_recurring += residual
        desc = (plan.get("description") or "Piano ricorrente").strip()
        inst_n = plan.get("installments_count")
        suffix = f" · {inst_n} rate" if inst_n else ""
        rows.append({
            "id": f"rec-{pid}",
            "date": _to_iso(agg["latest_raw"]),
            "athlete_id": agg["athlete_id"],
            "athlete_name": agg["athlete_name"],
            "team_name": agg["team_name"],
            "description": f"{desc} (ricorrente){suffix}",
            "method": _method_display(agg["method"]),
            "status": rstatus,
            "amount": total,
            "paid_amount": paid,
            "refund_amount": round(agg["refund"], 2),
            "refund_reason": "",
            "receipt_number": "",
            "stripe_payment_intent": "",
            "installment_number": None,
            "is_recurring": True,
        })

    # Ordina per data discendente (record senza data in fondo)
    rows.sort(key=lambda r: r.get("date") or "", reverse=True)

    return {
        "rows": rows,
        "totals": {
            "count": len(rows),
            "total_amount": round(total_amount, 2),
            "total_paid": round(total_paid, 2),
            "total_refunded": round(total_refunded, 2),
            "total_outstanding": round(total_outstanding, 2),
            "outstanding_rata1": round(out_rata1, 2),
            "outstanding_rata2": round(out_rata2, 2),
            "outstanding_rata3": round(out_rata3, 2),
            "outstanding_recurring": round(out_recurring, 2),
            "outstanding_other": round(out_other, 2),
        },
    }



@router.get("/admin/payments/income-summary")
async def get_income_summary(
    date_from: Optional[str] = Query(None, description="YYYY-MM-DD (inclusivo)"),
    date_to: Optional[str] = Query(None, description="YYYY-MM-DD (inclusivo)"),
    current_user=Depends(get_current_user),
):
    """🆕 Riepilogo Incassi: totali INCASSATI raggruppati per metodo di pagamento
    (Contanti, Bonifico, Stripe, POS, …) con dettaglio mensile. Considera solo gli
    importi effettivamente pagati (pagati/parziali), al netto dei rimborsi."""
    if current_user.get("role") not in ("admin", "viewer", "coordinatore"):
        raise HTTPException(status_code=403, detail="Solo admin")

    society_id = current_user.get("society_id")
    if not society_id:
        raise HTTPException(status_code=400, detail="Società non identificata")

    athlete_ids = [a["id"] for a in await db.athletes.find({"society_id": society_id}, {"id": 1}).to_list(20000)]
    query = {"$or": [{"society_id": society_id}, {"athlete_id": {"$in": athlete_ids}}]}
    payments = await db.payments.find(query).to_list(100000)
    payments = await _exclude_test_athletes(payments)  # 🆕 26/12/2026 atleti di test fuori dalla contabilità

    d_from = _to_date(date_from)
    d_to = _to_date(date_to)

    by_method: dict = {}
    by_month: dict = {}
    total_paid = 0.0
    total_refunded = 0.0
    count = 0

    for p in payments:
        st = _compute_status(p)
        if st not in ("paid", "partial", "refunded"):
            continue
        eff_raw = p.get("paid_date") or p.get("registration_date") or p.get("created_at")
        eff_date = _to_date(eff_raw)
        if d_from and (eff_date is None or eff_date < d_from):
            continue
        if d_to and (eff_date is None or eff_date > d_to):
            continue

        amount = float(p.get("amount", 0) or 0)
        paid_amount = float(p.get("paid_amount") or (amount if p.get("paid") else 0) or 0)
        refund_amount = float(p.get("refund_amount") or 0)
        if st == "refunded" and paid_amount <= 0:
            paid_amount = amount
        if paid_amount <= 0 and refund_amount <= 0:
            continue

        label = _method_display(p.get("payment_method") or "")
        group = _method_group(p.get("payment_method") or "")
        m = by_method.setdefault(label, {"method": label, "group": group, "count": 0, "paid": 0.0, "refunded": 0.0})
        m["count"] += 1
        m["paid"] += paid_amount
        m["refunded"] += refund_amount

        month_key = eff_date.strftime("%Y-%m") if eff_date else "—"
        mo = by_month.setdefault(month_key, {"month": month_key, "count": 0, "paid": 0.0, "refunded": 0.0, "methods": {}})
        mo["count"] += 1
        mo["paid"] += paid_amount
        mo["refunded"] += refund_amount
        mo["methods"][label] = mo["methods"].get(label, 0.0) + paid_amount - refund_amount

        total_paid += paid_amount
        total_refunded += refund_amount
        count += 1

    methods = []
    net_total = total_paid - total_refunded
    for m in by_method.values():
        net = m["paid"] - m["refunded"]
        methods.append({
            "method": m["method"],
            "group": m["group"],
            "count": m["count"],
            "paid": round(m["paid"], 2),
            "refunded": round(m["refunded"], 2),
            "net": round(net, 2),
            "share": round((net / net_total * 100) if net_total > 0 else 0, 1),
        })
    methods.sort(key=lambda x: x["net"], reverse=True)

    months = []
    for mo in sorted(by_month.values(), key=lambda x: x["month"], reverse=True):
        months.append({
            "month": mo["month"],
            "count": mo["count"],
            "paid": round(mo["paid"], 2),
            "refunded": round(mo["refunded"], 2),
            "net": round(mo["paid"] - mo["refunded"], 2),
            "methods": [{"method": k, "net": round(v, 2)} for k, v in sorted(mo["methods"].items(), key=lambda kv: kv[1], reverse=True)],
        })

    return {
        "totals": {
            "count": count,
            "total_paid": round(total_paid, 2),
            "total_refunded": round(total_refunded, 2),
            "net": round(net_total, 2),
        },
        "methods": methods,
        "months": months,
    }


@router.get("/admin/payments/refunds")
async def get_refunds_report(
    date_from: Optional[str] = Query(None, description="YYYY-MM-DD (inclusivo)"),
    date_to: Optional[str] = Query(None, description="YYYY-MM-DD (inclusivo)"),
    current_user=Depends(get_current_user),
):
    """Report Rimborsi Stripe della società: elenca ogni rimborso con atleta,
    importo, data, motivo e admin che l'ha gestito (sola lettura, admin/dirigente)."""
    if current_user.get("role") not in ("admin", "viewer"):
        raise HTTPException(status_code=403, detail="Solo admin")

    society_id = current_user.get("society_id")
    if not society_id:
        raise HTTPException(status_code=400, detail="Società non identificata")

    athletes = await db.athletes.find(
        {"society_id": society_id},
        {"id": 1, "first_name": 1, "last_name": 1, "team_id": 1},
    ).to_list(20000)
    athlete_map = {a["id"]: a for a in athletes}
    athlete_ids = list(athlete_map.keys())

    teams = await db.teams.find({"society_id": society_id}, {"id": 1, "name": 1}).to_list(500)
    team_map = {t["id"]: t.get("name", "") for t in teams}

    # Solo pagamenti con almeno un rimborso
    query = {
        "$and": [
            {"$or": [{"society_id": society_id}, {"athlete_id": {"$in": athlete_ids}}]},
            {"$or": [{"refunds_log": {"$exists": True, "$ne": []}}, {"refund_amount": {"$gt": 0}}]},
        ]
    }
    payments = await db.payments.find(query).to_list(100000)
    payments = await _exclude_test_athletes(payments)  # 🆕 26/12/2026 atleti di test fuori dalla contabilità

    d_from = _to_date(date_from)
    d_to = _to_date(date_to)

    rows = []
    total_refunded = 0.0

    for p in payments:
        athlete = athlete_map.get(p.get("athlete_id"), {})
        athlete_name = f"{athlete.get('last_name','')} {athlete.get('first_name','')}".strip() or "—"
        team_name = team_map.get(athlete.get("team_id"), "")
        description = p.get("installment_name") or p.get("description") or ""

        log = p.get("refunds_log") or []
        # Fallback legacy: rimborso presente ma senza log dettagliato
        if not log and float(p.get("refund_amount") or 0) > 0:
            log = [{
                "stripe_refund_id": p.get("last_refund_id") or "",
                "amount": float(p.get("refund_amount") or 0),
                "reason": p.get("last_refund_reason") or "",
                "created_at": p.get("last_refund_at"),
                "admin_email": p.get("last_refund_admin_email") or "",
            }]

        for entry in log:
            ed = _to_date(entry.get("created_at"))
            if d_from and (ed is None or ed < d_from):
                continue
            if d_to and (ed is None or ed > d_to):
                continue
            amount = float(entry.get("amount") or 0)
            total_refunded += amount
            rows.append({
                "id": entry.get("stripe_refund_id") or f"{p.get('id')}",
                "payment_id": p.get("id"),
                "date": _to_iso(entry.get("created_at")),
                "athlete_name": athlete_name,
                "team_name": team_name,
                "description": description,
                "amount": round(amount, 2),
                "reason": entry.get("reason") or "",
                "admin_email": entry.get("admin_email") or "",
            })

    rows.sort(key=lambda r: r.get("date") or "", reverse=True)

    return {
        "rows": rows,
        "totals": {"count": len(rows), "total_refunded": round(total_refunded, 2)},
    }



@router.get("/admin/payments/installment-reminders")
async def get_installment_reminders(current_user=Depends(get_current_user)):
    """🆕 Solleciti rate: per ogni rata (1/2/3) elenca atleti che HANNO PAGATO e
    atleti che NON hanno pagato, con evidenza delle rate SCADUTE (due_date < oggi).
    Per i non paganti restituisce i recapiti (atleta/padre/madre) per il sollecito
    WhatsApp. Consolida i record per evitare falsi 'non pagato' (un bonifico manuale
    'RATA 1' senza installment_number viene accoppiato alla rata programmata)."""
    if current_user.get("role") not in ("admin", "viewer"):
        raise HTTPException(status_code=403, detail="Solo admin")

    society_id = current_user.get("society_id")
    if not society_id:
        raise HTTPException(status_code=400, detail="Società non identificata")

    today = datetime.now(ZoneInfo("Europe/Rome")).date()

    athletes = await db.athletes.find(
        {"society_id": society_id, "is_withdrawn": {"$ne": True}},
        {"id": 1, "full_name": 1, "first_name": 1, "last_name": 1, "team_id": 1,
         "discount_amount": 1, "fees_waived": 1,
         "phone_athlete": 1, "phone_father": 1, "phone_mother": 1},
    ).to_list(20000)
    athlete_map = {a["id"]: a for a in athletes}
    athlete_ids = list(athlete_map.keys())

    # 🆕 Atleti con un piano di pagamento RICORRENTE in corso: esclusi dai solleciti
    rec_plans = await db.recurring_plans.find(
        {"society_id": society_id, "status": {"$in": ["pending", "active", "paused"]}},
        {"athlete_id": 1},
    ).to_list(100000)
    active_recurring_ath = {p.get("athlete_id") for p in rec_plans if p.get("athlete_id")}

    teams = await db.teams.find({"society_id": society_id}).to_list(500)
    team_map = {t["id"]: t for t in teams}

    society = await db.societies.find_one({"id": society_id}, {"name": 1}) or {}
    society_name = society.get("name", "")

    # Registro solleciti: ultimo invio e conteggio per (athlete_id, rata)
    reminders = await db.payment_reminders.find({"society_id": society_id}).to_list(100000)
    rem_map: dict = {}
    for r in reminders:
        k = (r.get("athlete_id"), r.get("installment_number"))
        e = rem_map.setdefault(k, {"sent_at": None, "role": None, "count": 0})
        e["count"] += 1
        sa = r.get("sent_at")
        if sa and (e["sent_at"] is None or sa > e["sent_at"]):
            e["sent_at"] = sa
            e["role"] = r.get("role")

    payments = await db.payments.find({"athlete_id": {"$in": athlete_ids}}).to_list(100000)
    payments = await _exclude_test_athletes(payments)  # 🆕 26/12/2026 atleti di test fuori dalla contabilità
    pay_by_ath: dict = {}
    for p in payments:
        pay_by_ath.setdefault(p.get("athlete_id"), []).append(p)

    def _schedule_for(team: dict):
        """Scadenzario della squadra: lista [{amount, due_date, name, rata}] per rata.
        🆕 Il numero di rata è ESPLICITO (posizione reale), così una squadra senza 'Rata 1'
        non fa scalare 'Rata 3' dentro il bucket 'Rata 2'."""
        sched = []
        dyn = (team or {}).get("installments") or []
        if dyn:
            for i, inst in enumerate(dyn):
                try:
                    amt = float(inst.get("amount") or 0)
                except (TypeError, ValueError):
                    amt = 0.0
                if amt > 0:
                    sched.append({
                        "amount": amt,
                        "due_date": _to_date(inst.get("due_date")),
                        "name": inst.get("name") or f"Rata {i + 1}",
                        "rata": i + 1,
                    })
        elif team:
            legacy = [
                (team.get("installment_1_amount"), None, "Iscrizione - Rata 1", 1),
                (team.get("installment_2_amount"), team.get("installment_2_due_date"), "Rata 2", 2),
                (team.get("installment_3_amount"), team.get("installment_3_due_date"), "Rata 3", 3),
            ]
            for amt, dd, nm, rata in legacy:
                try:
                    amt = float(amt or 0)
                except (TypeError, ValueError):
                    amt = 0.0
                if amt > 0:
                    sched.append({"amount": amt, "due_date": _to_date(dd), "name": nm, "rata": rata})
        return sched

    MAX_RATE = 3  # mostriamo al massimo 3 rate come richiesto
    rate_data: dict = {}

    for aid, a in athlete_map.items():
        # 🆕 Esclusioni: atleta esente (fees_waived/sponsorizzato) o con piano ricorrente in corso
        if a.get("fees_waived"):
            continue
        if aid in active_recurring_ath:
            continue
        team = team_map.get(a.get("team_id"))
        schedule = _schedule_for(team)
        if not schedule:
            continue
        # Sconto/sponsorizzazione: credito globale che copre le rate in ordine
        try:
            discount = float(a.get("discount_amount") or 0)
        except (TypeError, ValueError):
            discount = 0.0

        # Incassato = somma degli importi effettivamente pagati (no ricorrenti, no rimborsati).
        # Conta la cifra accreditata, NON la descrizione del pagamento.
        paid_sum = 0.0
        last_paid_date = None
        for p in pay_by_ath.get(aid, []):
            if p.get("recurring_plan_id") or p.get("status") == "refunded":
                continue
            if p.get("paid"):
                paid_sum += float(p.get("amount", 0) or 0)
                pd = _to_date(p.get("paid_date") or p.get("registration_date"))
                if pd and (last_paid_date is None or pd > last_paid_date):
                    last_paid_date = pd

        athlete_name = (
            (a.get("full_name") or "").strip()
            or f"{a.get('last_name','')} {a.get('first_name','')}".strip()
            or "—"
        )
        team_name = (team or {}).get("name", "") if team else ""
        phones = {}
        for role_key, field in (("atleta", "phone_athlete"), ("padre", "phone_father"), ("madre", "phone_mother")):
            v = (a.get(field) or "").strip()
            if v:
                phones[role_key] = v

        # Waterfall: incassato + sconto coprono le rate in ordine di rata (1ª → 2ª → 3ª)
        remaining = paid_sum + discount
        for inst in sorted(schedule, key=lambda s: s["rata"]):
            rata = inst["rata"]
            if rata > MAX_RATE:
                continue
            due_i = round(float(inst["amount"]), 2)
            pay_i = max(min(remaining, due_i), 0.0)
            remaining -= pay_i
            residual = round(max(due_i - pay_i, 0.0), 2)
            due_date = inst["due_date"]
            label = inst["name"]
            bucket = rate_data.setdefault(
                rata, {"installment_number": rata, "label": label, "paid": [], "unpaid": []}
            )
            if residual <= 0.01:
                bucket["paid"].append({
                    "athlete_id": aid,
                    "athlete_name": athlete_name,
                    "team_name": team_name,
                    "amount": due_i,
                    "paid_date": last_paid_date.isoformat() if last_paid_date else None,
                })
            else:
                overdue = bool(due_date and due_date < today)
                bucket["unpaid"].append({
                    "athlete_id": aid,
                    "installment_number": rata,
                    "athlete_name": athlete_name,
                    "team_name": team_name,
                    "label": label,
                    "amount": due_i,
                    "residual": residual,
                    "paid_so_far": round(pay_i, 2),
                    "due_date": due_date.isoformat() if due_date else None,
                    "overdue": overdue,
                    "phones": phones,
                    "last_reminder": rem_map.get((aid, rata)),
                })

    installments = []
    for n in sorted(rate_data.keys()):
        d = rate_data[n]
        # non paganti: scaduti prima, poi per scadenza crescente, poi per nome
        d["unpaid"].sort(key=lambda r: (not r["overdue"], r["due_date"] or "9999", r["athlete_name"].upper()))
        d["paid"].sort(key=lambda r: r["athlete_name"].upper())
        overdue_count = sum(1 for r in d["unpaid"] if r["overdue"])
        installments.append({
            "installment_number": n,
            "label": d["label"],
            "paid_count": len(d["paid"]),
            "unpaid_count": len(d["unpaid"]),
            "overdue_count": overdue_count,
            "unpaid_residual": round(sum(r["residual"] for r in d["unpaid"]), 2),
            "paid": d["paid"],
            "unpaid": d["unpaid"],
        })

    return {
        "society_name": society_name,
        "today": today.isoformat(),
        "installments": installments,
    }



class ReminderLogIn(BaseModel):
    athlete_id: str
    installment_number: int
    role: Optional[str] = None
    phone: Optional[str] = None
    label: Optional[str] = None


@router.post("/admin/payments/reminders/log")
async def log_payment_reminder(payload: ReminderLogIn, current_user=Depends(get_current_user)):
    """🆕 Registra un sollecito WhatsApp inviato (per non ricontattare due volte).
    Salva atleta, rata, destinatario e timestamp; non invia nulla, solo traccia."""
    if current_user.get("role") not in ("admin", "viewer"):
        raise HTTPException(status_code=403, detail="Solo admin")
    society_id = current_user.get("society_id")
    if not society_id:
        raise HTTPException(status_code=400, detail="Società non identificata")

    sent_at = datetime.now(timezone.utc).isoformat()
    if payload.installment_number not in (1, 2, 3):
        raise HTTPException(status_code=400, detail="Numero rata non valido")
    athlete = await db.athletes.find_one(
        {"id": payload.athlete_id, "society_id": society_id}, {"id": 1}
    )
    if not athlete:
        raise HTTPException(status_code=404, detail="Atleta non trovato")
    doc = {
        "society_id": society_id,
        "athlete_id": payload.athlete_id,
        "installment_number": payload.installment_number,
        "role": payload.role,
        "phone": payload.phone,
        "label": payload.label,
        "sent_by": current_user.get("id") or current_user.get("email"),
        "sent_by_name": current_user.get("name") or current_user.get("email"),
        "sent_at": sent_at,
    }
    await db.payment_reminders.insert_one(doc)
    return {"ok": True, "sent_at": sent_at, "role": payload.role}



@router.get("/admin/payments/income-detail")
async def get_income_detail(current_user=Depends(get_current_user)):
    """🆕 Dettaglio Incassato: elenco di TUTTI i pagamenti degli atleti attivi della
    società, con il flag 'counted' = conteggiato nell'Incassato (pagato e NON rimborsato).
    La somma dei 'counted' combacia con l'Incassato del riepilogo rate. Serve a capire
    perché un totale cambia nel tempo (pagamenti messi a non pagato / rimborsati / modificati)."""
    if current_user.get("role") not in ("admin", "viewer"):
        raise HTTPException(status_code=403, detail="Solo admin")
    society_id = current_user.get("society_id")

    athletes = await db.athletes.find(
        {"society_id": society_id, "is_withdrawn": {"$ne": True}},
        {"id": 1, "full_name": 1, "first_name": 1, "last_name": 1, "team_id": 1},
    ).to_list(20000)
    athlete_map = {a["id"]: a for a in athletes}
    athlete_ids = list(athlete_map.keys())

    teams = await db.teams.find({"society_id": society_id}, {"id": 1, "name": 1}).to_list(500)
    team_map = {t["id"]: t.get("name", "") for t in teams}

    payments = await db.payments.find({"athlete_id": {"$in": athlete_ids}}).to_list(100000)
    payments = await _exclude_test_athletes(payments)  # 🆕 26/12/2026 atleti di test fuori dalla contabilità

    rows = []
    incassato = 0.0
    counted_n = 0
    for p in payments:
        a = athlete_map.get(p.get("athlete_id"))
        if not a:
            continue
        refunded = p.get("status") == "refunded"
        paid = bool(p.get("paid"))
        # Questa vista mostra SOLO i movimenti di denaro reali (incassi e rimborsi).
        # Le rate programmate/non pagate NON sono incassi: vengono escluse (sono nei Solleciti rate).
        if not paid and not refunded:
            continue
        amount = float(p.get("amount", 0) or 0)
        recurring = bool(p.get("recurring_plan_id"))
        counted = paid and not refunded
        if counted:
            incassato += amount
            counted_n += 1
        pd = _to_date(p.get("paid_date"))
        rd = _to_date(p.get("registration_date") or p.get("created_at"))
        is_cash = bool(p.get("is_cash"))
        method = (p.get("payment_method") or ("Contanti" if is_cash else "")) or "—"
        athlete_name = (
            (a.get("full_name") or "").strip()
            or f"{a.get('last_name','')} {a.get('first_name','')}".strip()
            or "—"
        )
        rows.append({
            "id": p.get("id"),
            "athlete_name": athlete_name,
            "team_name": team_map.get(a.get("team_id"), ""),
            "amount": round(amount, 2),
            "method": method,
            "paid": paid,
            "refunded": refunded,
            "recurring": recurring,
            "counted": counted,
            "paid_date": pd.isoformat() if pd else None,
            "registration_date": rd.isoformat() if rd else None,
            "description": p.get("description") or "",
            "receipt_number": p.get("receipt_number") or "",
        })

    # Ordina per data pagamento (più recenti prima); i senza data in fondo
    rows.sort(key=lambda r: (r["paid_date"] or r["registration_date"] or ""), reverse=True)

    return {
        "rows": rows,
        "totals": {
            "incassato": round(incassato, 2),
            "counted_count": counted_n,
            "not_counted_count": len(rows) - counted_n,
            "total_rows": len(rows),
        },
    }
