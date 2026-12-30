"""
🆕 29/12/2026 — Accordo di collaborazione su carta per il lavoratore sportivo
creato dall'admin (non usa l'app). L'admin stampa l'accordo precompilato, lo fa
firmare a penna e poi registra la scansione firmata in `signed_documents`.
"""
import io
import base64
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.pdfgen import canvas

from database import db
from auth_utils import get_current_user
from models.enums import UserRole
from routes.declaration_pdf import _wrap, store_signed_declaration

router = APIRouter()

DOC_TYPE = "offline_worker_contract"
ROLE_TASK = {
    "coach": "allenatore / istruttore sportivo",
    "dirigente": "dirigente sportivo",
    "collaboratore": "collaboratore sportivo",
}
BLANK = "____________________"


def _d(v) -> Optional[datetime]:
    if isinstance(v, datetime):
        return v
    if isinstance(v, str) and v:
        try:
            return datetime.fromisoformat(v.replace("Z", "+00:00")[:19])
        except ValueError:
            return None
    return None


def _fmt(v) -> str:
    d = _d(v)
    return d.strftime("%d/%m/%Y") if d else BLANK


def _eur(v: float) -> str:
    return f"€ {v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _months(start, end) -> int:
    s, e = _d(start), _d(end)
    if not s or not e or e < s:
        return 0
    return (e.year - s.year) * 12 + e.month - s.month + 1


async def _load(user_id: str, current_user: dict):
    if current_user["role"] != UserRole.ADMIN:
        raise HTTPException(status_code=403, detail="Solo admin")
    q = {"id": user_id}
    if current_user.get("society_id"):
        q["society_id"] = current_user["society_id"]
    u = await db.users.find_one(q, {"_id": 0, "password_hash": 0})
    if not u:
        raise HTTPException(status_code=404, detail="Lavoratore non trovato")
    return u


def _build_pdf(u: dict, s: dict, teams: list, task: str, weekly_hours: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    m = 2 * cm
    mw = W - 2 * m
    y = H - 2 * cm

    def ensure(h):
        nonlocal y
        if y - h < 2.2 * cm:
            c.showPage()
            y = H - 2 * cm

    def para(text, bold=False, size=10, gap=0.2):
        nonlocal y
        font = "Helvetica-Bold" if bold else "Helvetica"
        for ln in _wrap(c, text, font, size, mw):
            ensure(0.48 * cm)
            c.setFont(font, size)
            c.drawString(m, y, ln)
            y -= 0.48 * cm
        y -= gap * cm

    soc = s.get("ragione_sociale") or s.get("name") or "La Società"
    c.setFont("Helvetica-Bold", 14)
    c.drawCentredString(W / 2, y, soc[:80])
    y -= 0.5 * cm
    c.setFont("Helvetica", 9)
    c.setFillColor(colors.grey)
    c.drawCentredString(W / 2, y, f"{s.get('address', '')} - {s.get('postal_code', '')} {s.get('city', '')} ({s.get('province', '')}) - C.F./P.IVA {s.get('fiscal_code', '')}")
    c.setFillColor(colors.black)
    y -= 0.35 * cm
    c.line(m, y, W - m, y)
    y -= 0.9 * cm
    c.setFont("Helvetica-Bold", 12)
    for ln in _wrap(c, "ACCORDO DI COLLABORAZIONE COORDINATA E CONTINUATIVA DI LAVORO SPORTIVO", "Helvetica-Bold", 12, mw):
        c.drawCentredString(W / 2, y, ln)
        y -= 0.5 * cm
    c.setFont("Helvetica", 9)
    c.drawCentredString(W / 2, y, "(art. 28 D.Lgs. 28 febbraio 2021 n. 36 e successive modificazioni)")
    y -= 0.9 * cm

    name = u.get("full_name") or f"{u.get('last_name', '')} {u.get('first_name', '')}".strip()
    bprov = u.get("province_of_birth") or u.get("birth_province") or ""
    rprov = f" ({u['province']})" if u.get("province") else ""
    para("TRA", bold=True)
    para(f"{soc}, con sede in {s.get('address') or BLANK}, {s.get('postal_code', '')} {s.get('city') or BLANK} ({s.get('province', '')}), "
         f"C.F./P.IVA {s.get('fiscal_code') or BLANK}, in persona del legale rappresentante {s.get('president_name') or BLANK} "
         f"(di seguito \"la Società\")")
    para("E", bold=True)
    para(f"{name}, nato/a a {u.get('place_of_birth') or BLANK}{f' ({bprov})' if bprov else ''} il {_fmt(u.get('date_of_birth'))}, "
         f"C.F. {u.get('fiscal_code') or BLANK}, residente in {u.get('address') or BLANK}, {u.get('postal_code', '')} "
         f"{u.get('city') or BLANK}{rprov}, telefono {u.get('phone') or BLANK} "
         f"(di seguito \"il Collaboratore\")", gap=0.4)
    para("SI CONVIENE E SI STIPULA QUANTO SEGUE", bold=True, gap=0.3)

    monthly = float(u.get("monthly_compensation") or 0)
    n = _months(u.get("contract_start_date"), u.get("contract_end_date"))
    team_txt = f", in particolare per le squadre: {', '.join(teams)}" if teams else ""
    iban = u.get("iban") or BLANK
    holder = u.get("account_holder") or name
    arts = [
        ("Art. 1 - Oggetto",
         f"Il Collaboratore si impegna a svolgere in favore della Società l'attività di {task}{team_txt}, "
         "in modo coordinato con l'organizzazione e con le indicazioni tecniche della Società, in piena autonomia "
         "e senza vincolo di subordinazione."),
        ("Art. 2 - Durata",
         f"Il presente accordo ha efficacia dal {_fmt(u.get('contract_start_date'))} al {_fmt(u.get('contract_end_date'))}. "
         "Alla scadenza cessa senza necessità di disdetta, salvo rinnovo per iscritto."),
        ("Art. 3 - Impegno orario",
         f"La prestazione, pur avendo carattere continuativo, non supera le {weekly_hours or '____'} ore settimanali "
         "(e comunque non oltre 24 ore settimanali), escluso il tempo dedicato alla partecipazione a manifestazioni sportive."),
        ("Art. 4 - Compenso",
         f"Per l'attività svolta la Società corrisponde un compenso lordo mensile di {_eur(monthly) if monthly else '€ ________'}"
         f"{f', per complessivi {_eur(monthly * n)} lordi ({n} mensilità)' if monthly and n else ''}. "
         f"Il pagamento avviene mediante bonifico sul conto IBAN {iban} intestato a {holder}, oppure con altro mezzo tracciabile. "
         "Per ogni pagamento il Collaboratore sottoscrive la relativa quietanza mensile."),
        ("Art. 5 - Regime fiscale e previdenziale",
         "Ai sensi dell'art. 35 del D.Lgs. 36/2021 i compensi di lavoro sportivo nell'area del dilettantismo non sono imponibili "
         "ai fini previdenziali fino a € 5.000,00 annui e non costituiscono base imponibile ai fini fiscali fino a € 15.000,00 annui. "
         "Il Collaboratore dichiara di aver percepito nell'anno solare in corso, da altri enti sportivi dilettantistici, compensi di "
         "lavoro sportivo pari a € ____________ e si impegna a comunicare tempestivamente per iscritto ogni ulteriore compenso "
         "ricevuto, sollevando la Società da ogni conseguenza derivante da dichiarazioni incomplete o non veritiere."),
        ("Art. 6 - Obblighi del Collaboratore",
         "Il Collaboratore si impegna a rispettare lo statuto e i regolamenti della Società e della Federazione/Ente di affiliazione, "
         "le norme a tutela dei minori e contro abusi e discriminazioni (D.Lgs. 39/2021, modello organizzativo e codice di condotta "
         "della Società) e a mantenere valide le qualifiche e i tesseramenti richiesti per l'attività."),
        ("Art. 7 - Comunicazioni obbligatorie",
         "La Società provvede alla comunicazione del rapporto di lavoro sportivo nel Registro nazionale delle attività sportive "
         "dilettantistiche (RASD) nei termini previsti dalla legge."),
        ("Art. 8 - Recesso",
         "Ciascuna parte può recedere dal presente accordo con preavviso scritto di 15 giorni; in caso di giusta causa il recesso "
         "ha effetto immediato. Restano dovuti i compensi maturati fino alla data di cessazione."),
        ("Art. 9 - Trattamento dei dati personali",
         "Il Collaboratore dichiara di aver ricevuto l'informativa ai sensi del Regolamento UE 2016/679 (GDPR) e acconsente al "
         "trattamento dei propri dati per la gestione del rapporto e per gli adempimenti di legge."),
        ("Art. 10 - Rinvio",
         "Per quanto non previsto si rinvia al D.Lgs. 36/2021, alle norme del codice civile in materia di collaborazioni "
         "coordinate e continuative e ai regolamenti federali applicabili."),
    ]
    for t, body in arts:
        para(t, bold=True, gap=0.05)
        para(body, gap=0.3)

    ensure(4.5 * cm)
    y -= 0.4 * cm
    c.setFont("Helvetica", 10)
    c.drawString(m, y, f"Luogo {s.get('city') or '______________'}, data ____ / ____ / ________")
    y -= 1.3 * cm
    half = mw / 2
    c.setFont("Helvetica-Bold", 10)
    c.drawString(m, y, "Per la Società (legale rappresentante)")
    c.drawString(m + half + 0.5 * cm, y, "Il Collaboratore")
    y -= 1.4 * cm
    c.line(m, y, m + half - 0.5 * cm, y)
    c.line(m + half + 0.5 * cm, y, W - m, y)
    y -= 0.45 * cm
    c.setFont("Helvetica", 9)
    c.drawString(m, y, s.get("president_name") or "")
    c.drawString(m + half + 0.5 * cm, y, name)
    y -= 1.1 * cm
    ensure(1.2 * cm)
    c.setFont("Helvetica", 9)
    for ln in _wrap(c, "Ai sensi degli artt. 1341 e 1342 c.c. il Collaboratore approva specificamente gli artt. 3, 4, 5 e 8.", "Helvetica", 9, mw):
        c.drawString(m, y, ln)
        y -= 0.42 * cm
    y -= 0.9 * cm
    c.line(m + half + 0.5 * cm, y, W - m, y)
    y -= 0.4 * cm
    c.drawString(m + half + 0.5 * cm, y, "Firma del Collaboratore")
    c.save()
    return buf.getvalue()


class ContractPrintRequest(BaseModel):
    task: Optional[str] = None
    weekly_hours: Optional[str] = None


@router.post("/admin/offline-workers/{user_id}/contract-pdf")
async def offline_contract_pdf(user_id: str, body: ContractPrintRequest, current_user=Depends(get_current_user)):
    u = await _load(user_id, current_user)
    sid = u.get("society_id")
    s = await db.settings.find_one({"type": "society", "society_id": sid} if sid else {"type": "society"}, {"_id": 0, "logo": 0, "stamp_signature": 0}) or {}
    tids = u.get("assigned_teams") or []
    teams = [t["name"] async for t in db.teams.find({"id": {"$in": tids}}, {"_id": 0, "name": 1})] if tids else []
    task = (body.task or "").strip() or ROLE_TASK.get(u.get("role"), "collaboratore sportivo")
    pdf = _build_pdf(u, s, teams, task, (body.weekly_hours or "").strip())
    last = (u.get("last_name") or "lavoratore").replace(" ", "_")
    return {"pdf_base64": base64.b64encode(pdf).decode(), "pdf_filename": f"accordo_collaborazione_{last}.pdf"}


class ContractSignedRequest(BaseModel):
    signed_date: str                 # AAAA-MM-GG
    scan_base64: str
    scan_filename: Optional[str] = None


@router.post("/admin/offline-workers/{user_id}/contract-signed")
async def offline_contract_signed(user_id: str, body: ContractSignedRequest, current_user=Depends(get_current_user)):
    u = await _load(user_id, current_user)
    try:
        signed_at = datetime.strptime(body.signed_date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="Data firma non valida (AAAA-MM-GG)")
    if not body.scan_base64:
        raise HTTPException(status_code=400, detail="Allega la scansione dell'accordo firmato")
    raw = base64.b64decode(body.scan_base64.split(",")[-1])
    is_pdf = raw[:4] == b"%PDF"
    if not is_pdf:
        # immagine → la incapsulo in un PDF A4
        from reportlab.lib.utils import ImageReader
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        W, H = A4
        c.drawImage(ImageReader(io.BytesIO(raw)), 1 * cm, 1 * cm, width=W - 2 * cm, height=H - 2 * cm, preserveAspectRatio=True, mask="auto")
        c.save()
        raw = buf.getvalue()
    name = u.get("full_name") or ""
    doc_id = await store_signed_declaration(
        document_type=DOC_TYPE,
        document_title=f"Accordo di collaborazione firmato su carta - {name}",
        pdf_bytes=raw, signer_id=u["id"], signer_name=name, signer_email=u.get("email"),
        athlete_id=None, society_id=u.get("society_id"), signed_at=signed_at, signature_base64=None,
        extra={"paper_signed": True, "registered_by": current_user.get("id"), "related_entity_id": u["id"]},
    )
    await db.users.update_one({"id": u["id"]}, {"$set": {"paper_contract_doc_id": doc_id, "paper_contract_signed_at": signed_at}})
    return {"ok": True, "doc_id": doc_id}


@router.get("/admin/offline-workers/{user_id}/contract-signed")
async def offline_contract_signed_get(user_id: str, current_user=Depends(get_current_user)):
    u = await _load(user_id, current_user)
    doc_id = u.get("paper_contract_doc_id")
    if not doc_id:
        raise HTTPException(status_code=404, detail="Nessun accordo firmato registrato")
    d = await db.signed_documents.find_one({"id": doc_id}, {"_id": 0, "pdf_base64": 1, "pdf_filename": 1})
    if not d:
        raise HTTPException(status_code=404, detail="Documento non trovato")
    return d
