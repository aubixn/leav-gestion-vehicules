"""
LEAV — Serveur Flask
API REST + serveur de fichiers statiques React

Usage :  python app.py
App  :   http://localhost:5000/
API  :   http://localhost:5000/api/...
"""
import csv
import datetime
import io
import json
import logging
import os
from functools import wraps
from pathlib import Path

from flask import Flask, Response, jsonify, request, send_from_directory

from engine import LEAVEngine, OBLIGATIONS

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
log = logging.getLogger(__name__)

# ── Chemins ────────────────────────────────────────────────────────────────
HERE         = Path(__file__).parent.resolve()
DATA_DIR     = Path("/mnt/user-data/uploads")   # fichiers Excel
FRONTEND_DIR = HERE.parent / "frontend"         # dossier React

app = Flask(__name__, static_folder=str(FRONTEND_DIR / "public"), static_url_path="")

# ── Chargement moteur ──────────────────────────────────────────────────────
try:
    _engine  = LEAVEngine(str(DATA_DIR)).load()
    _base    = _engine.build_payload()           # payload original (référence)
    _asgn    = json.loads(json.dumps(_base["assignments"]))   # copie mutable
    _unasgn  = json.loads(json.dumps(_base["unassigned"]))
    log.info("Moteur LEAV prêt — %d préleveurs, %d véhicules, %d jours",
             len(_base["preleveurs"]), len(_base["vehicles"]), len(_base["work_dates"]))
except Exception as exc:
    log.error("Échec initialisation moteur : %s", exc)
    _engine = _base = None
    _asgn = _unasgn = {}

# ── Helpers ────────────────────────────────────────────────────────────────
def require_engine(f):
    @wraps(f)
    def wrapper(*args, **kwargs):
        if _base is None:
            return jsonify({"error": "Moteur non initialisé — vérifier les fichiers source"}), 503
        return f(*args, **kwargs)
    return wrapper

@app.after_request
def cors(resp):
    resp.headers["Access-Control-Allow-Origin"]  = "*"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return resp

@app.before_request
def preflight():
    if request.method == "OPTIONS":
        return cors(Response())

def _stats():
    pref_map = {i["pref_pr"]: v for v, i in _base["vehicles"].items() if i.get("pref_pr")}
    total    = sum(len(v) for v in _asgn.values())
    preferred = sum(1 for d, day in _asgn.items() for pr, v in day.items() if pref_map.get(pr) == v)
    nv       = sum(1 for d in _unasgn.values() for u in d.values() if u["type"] == "no_vehicle")
    ind      = sum(1 for d in _unasgn.values() for u in d.values() if u["type"] == "indispo")
    ab       = sum(1 for d in _unasgn.values() for u in d.values() if u["type"] == "absent")
    return {
        "total": total, "preferred": preferred,
        "pct_preferred": round(100 * preferred / max(1, total)),
        "no_vehicle": nv, "indispo": ind, "absent": ab,
        "total_days": len(_base["work_dates"]),
        "months": _base["months"],
    }

# ── Routes API ─────────────────────────────────────────────────────────────

@app.get("/api/health")
def health():
    ok = _base is not None
    return jsonify({
        "status": "ok" if ok else "error",
        "loaded": ok,
        "preleveurs": len(_base["preleveurs"]) if ok else 0,
        "vehicles":   len(_base["vehicles"])   if ok else 0,
        "work_dates": len(_base["work_dates"]) if ok else 0,
    })


@app.get("/api/data")
@require_engine
def get_data():
    """Payload complet avec assignements courants (incluant modifications manuelles)."""
    return jsonify({**_base, "assignments": _asgn, "unassigned": _unasgn, "stats": _stats()})


@app.get("/api/stats")
@require_engine
def get_stats():
    return jsonify(_stats())


@app.post("/api/assignment/update")
@require_engine
def update():
    """
    Modifie une association manuellement.
    Body JSON : { "date": "2025-10-15", "pr": "PR3", "vehicle": "AA-007-BB" | null }
    """
    body    = request.get_json(force=True, silent=True) or {}
    ds      = body.get("date", "").strip()
    pr      = body.get("pr",   "").strip()
    vehicle = (body.get("vehicle") or "").strip() or None

    if not ds or not pr:
        return jsonify({"error": "Champs 'date' et 'pr' requis"}), 400
    if ds not in _base["work_dates"]:
        return jsonify({"error": f"Date inconnue : {ds}"}), 404
    if pr not in _base["preleveurs"]:
        return jsonify({"error": f"Préleveur inconnu : {pr}"}), 404
    if vehicle and vehicle not in _base["vehicles"]:
        return jsonify({"error": f"Véhicule inconnu : {vehicle}"}), 404

    warnings = []
    if vehicle:
        tts      = _base["tournee_by_pr"].get(f"{ds}||{pr}", [])
        req_info = _engine.requirements(tts)
        ok, unmet = _engine.vehicle_ok(vehicle, req_info["req"])
        if not ok:
            warnings.append(f"Contrainte non satisfaite : {', '.join(unmet)} ({', '.join(req_info['labels'])})")
        avail, motif = _engine.is_available(vehicle, ds)
        if not avail:
            warnings.append(f"Véhicule indisponible : {motif or 'garage/maintenance'}")

        _asgn.setdefault(ds, {})[pr] = vehicle
        if _unasgn.get(ds, {}).get(pr):
            del _unasgn[ds][pr]
    else:
        _asgn.get(ds, {}).pop(pr, None)

    log.info("Association : %s %s → %s", ds, pr, vehicle)
    return jsonify({"ok": True, "warnings": warnings, "stats": _stats()})


@app.post("/api/assignment/reset")
@require_engine
def reset():
    """Réinitialise toutes les modifications vers l'optimisation automatique."""
    global _asgn, _unasgn
    _asgn   = json.loads(json.dumps(_base["assignments"]))
    _unasgn = json.loads(json.dumps(_base["unassigned"]))
    log.info("Associations réinitialisées")
    return jsonify({"ok": True, "stats": _stats()})


@app.get("/api/export/csv")
@require_engine
def export_csv():
    """Exporte toutes les associations au format CSV (BOM UTF-8)."""
    FR_DAYS = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"]
    pref_map = {i["pref_pr"]: v for v, i in _base["vehicles"].items() if i.get("pref_pr")}

    buf = io.StringIO()
    buf.write("\ufeff")   # BOM
    w = csv.writer(buf)
    w.writerow(["Date","Jour","Code_Préleveur","Nom_Préleveur","Immatriculation",
                "Type_Véhicule","Catégories","Véhicule_Préférentiel",
                "Contrainte_Tournée","Statut","Motif"])

    for ds in _base["work_dates"]:
        jour = FR_DAYS[datetime.date.fromisoformat(ds).isoweekday() % 7]
        for pr, info in _base["preleveurs"].items():
            v  = (_asgn.get(ds)   or {}).get(pr)
            u  = (_unasgn.get(ds) or {}).get(pr)
            tk = f"{ds}||{pr}"
            lbls = _engine.requirements(_base["tournee_by_pr"].get(tk, []))["labels"]
            contr = " | ".join(lbls)
            if v:
                vi   = _base["vehicles"][v]
                cats = " | ".join(vi.get("categories", []))
                ip   = "Oui" if pref_map.get(pr) == v else "Non"
                w.writerow([ds, jour, pr, info["nom"], v, vi["type"], cats, ip, contr, "Assigné", ""])
            elif u:
                st = {"no_vehicle": "Sans véhicule", "indispo": "Indisponible", "absent": "Absent"}.get(u["type"], u["type"])
                w.writerow([ds, jour, pr, info["nom"], "", "", "", "", contr, st, u.get("reason","")])

    return Response(
        buf.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="LEAV_Vehicules_Q4_2025_Q1_2026.csv"'},
    )


# ── Servir le frontend React ──────────────────────────────────────────────
@app.get("/", defaults={"path": ""})
@app.get("/<path:path>")
def frontend(path):
    root = Path(app.static_folder)
    target = root / path if path else root / "index.html"
    if path and target.is_file():
        return send_from_directory(str(root), path)
    return send_from_directory(str(root), "index.html")


# ── Démarrage ─────────────────────────────────────────────────────────────
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"\n{'='*52}")
    print(f"  LEAV · Module Gestion des Véhicules")
    print(f"  Laboratoire Département de la Vendée")
    print(f"{'='*52}")
    print(f"  App  → http://localhost:{port}/")
    print(f"  API  → http://localhost:{port}/api/data")
    print(f"{'='*52}\n")
    app.run(host="0.0.0.0", port=port, debug=False)
