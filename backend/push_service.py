"""🆕 03/12/2026 — Web Push (notifiche browser) con chiavi VAPID self-hosted.

Non richiede alcun vendor esterno: le chiavi VAPID vengono generate una sola volta e
salvate in `db.settings` (type="webpush"). Gli invii usano pywebpush.

Funziona su Chrome/Edge/Firefox (PC e Android). Su iPhone solo se il sito è aggiunto
alla schermata Home come PWA (iOS 16.4+).
"""
import base64
import json
import logging
from datetime import datetime, timezone

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from pywebpush import webpush, WebPushException

logger = logging.getLogger("push_service")

VAPID_SUBJECT = "mailto:noreply@registrateam.it"


def _b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


async def get_or_create_vapid(db) -> dict:
    """Ritorna {private_key, public_key} (base64url). Genera le chiavi al primo uso."""
    doc = await db.settings.find_one({"type": "webpush"})
    if doc and doc.get("private_key") and doc.get("public_key"):
        return {"private_key": doc["private_key"], "public_key": doc["public_key"]}

    priv = ec.generate_private_key(ec.SECP256R1())
    priv_raw = priv.private_numbers().private_value.to_bytes(32, "big")
    pub_point = priv.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    private_b64 = _b64u(priv_raw)
    public_b64 = _b64u(pub_point)

    await db.settings.update_one(
        {"type": "webpush"},
        {"$set": {
            "type": "webpush",
            "private_key": private_b64,
            "public_key": public_b64,
            "created_at": datetime.now(timezone.utc),
        }},
        upsert=True,
    )
    return {"private_key": private_b64, "public_key": public_b64}


async def send_web_push_to_users(db, user_ids, title: str, body: str,
                                 url: str = "/", tag: str | None = None,
                                 data: dict | None = None) -> int:
    """Invia una notifica web a tutte le subscription degli utenti indicati.
    Rimuove automaticamente le subscription scadute (404/410). Ritorna gli invii riusciti."""
    user_ids = [u for u in {u for u in (user_ids or [])} if u]
    if not user_ids:
        return 0
    vapid = await get_or_create_vapid(db)
    payload = json.dumps({
        "title": title,
        "body": body,
        "url": url,
        "tag": tag or "registrateam",
        **(data or {}),
    })
    sent = 0
    subs = await db.push_subscriptions.find({"user_id": {"$in": user_ids}}).to_list(5000)
    for s in subs:
        sub_info = s.get("subscription")
        if not sub_info or not sub_info.get("endpoint"):
            continue
        try:
            webpush(
                subscription_info=sub_info,
                data=payload,
                vapid_private_key=vapid["private_key"],
                vapid_claims={"sub": VAPID_SUBJECT},
                ttl=86400,
            )
            sent += 1
        except WebPushException as e:
            status = getattr(getattr(e, "response", None), "status_code", None)
            if status in (404, 410):
                await db.push_subscriptions.delete_one({"_id": s["_id"]})
            else:
                logger.warning(f"web push failed ({status}): {e}")
        except Exception as e:
            logger.warning(f"web push error: {e}")
    return sent
