"""
LEAV — Moteur de données et d'optimisation
Laboratoire de l'Environnement et de l'Alimentation de la Vendée

Charge les 4 fichiers Excel et calcule l'association optimale
véhicule/préleveur pour chaque jour ouvré.
"""
import json
import logging
from datetime import timedelta
from pathlib import Path

import pandas as pd

log = logging.getLogger(__name__)

# ── Contraintes métier (tableau "Obligation des véhicules") ──────────────────
OBLIGATIONS = [
    {"kw": "SAUR",      "req": ["ATTELAGE"],          "label": "Attelage requis"},
    {"kw": "APSC",      "req": ["TRAFIC", "3PLACES"],  "label": "TRAFIC 3P requis"},
    {"kw": "CUIS",      "req": ["KANGOO"],             "label": "Kangoo requis"},
    {"kw": "CUISINE",   "req": ["KANGOO"],             "label": "Kangoo requis"},
    {"kw": "LAV",       "req": ["KANGOO_R"],           "label": "Kangoo R requis"},
    {"kw": "THM",       "req": ["3PLACES"],            "label": "3 places min."},
]

# Priorité : plus le score est élevé, plus la contrainte est traitée en premier
CONSTRAINT_SCORE = {
    frozenset(["ATTELAGE", "TRAFIC"]): 100,
    frozenset(["ATTELAGE"]):           90,
    frozenset(["TRAFIC", "3PLACES"]):  70,
    frozenset(["KANGOO_R"]):           50,
    frozenset(["3PLACES"]):            30,
    frozenset(["KANGOO"]):             20,
    frozenset():                        0,
}


class LEAVEngine:
    """Charge, prépare et optimise les données LEAV."""

    def __init__(self, data_dir: str):
        self.data_dir   = Path(data_dir)
        self.preleveurs = {}   # pr_code -> {code, matricule, nom, presence}
        self.vehicles   = {}   # immat   -> {immat, type, logo, pref_pr, categories}
        self.veh_dispo  = {}   # immat   -> {date_str -> {dispo, motif}}
        self.indispo    = {}   # pr_code -> {date_str -> reason}
        self.tournee    = {}   # (date_str, pr) -> [type_tournee, ...]
        self.work_dates = []
        self.months     = []

    # ─────────────────────────────── CHARGEMENT ──────────────────────────────

    def load(self) -> "LEAVEngine":
        self._load_preleveurs()
        self._load_vehicles()
        self._load_indispo()
        self._load_tournee()
        self._build_dates()
        log.info(
            "LEAV chargé : %d préleveurs, %d véhicules, %d jours",
            len(self.preleveurs), len(self.vehicles), len(self.work_dates),
        )
        return self

    def _load_preleveurs(self):
        df = pd.read_excel(self.data_dir / "preleveurs_trimestriel.xlsx")
        uniq = df[["MATRICULE", "NOM_PRENOM"]].drop_duplicates().reset_index(drop=True)
        for i in range(min(19, len(uniq))):
            pr  = f"PR{i+1}"
            mat = int(uniq.iloc[i]["MATRICULE"])
            nom = str(uniq.iloc[i]["NOM_PRENOM"])
            rows = df[df["MATRICULE"] == mat]
            presence = {
                str(r["DATE_JOUR"].date()): int(r["presence"])
                for _, r in rows.iterrows()
            }
            self.preleveurs[pr] = {
                "code": pr, "matricule": mat, "nom": nom, "presence": presence
            }

    def _load_vehicles(self):
        xl = pd.read_excel(self.data_dir / "vehicules.xlsx", sheet_name=None)

        # ── préférences ──
        df_pref = xl["préférence"].iloc[1:].copy()
        df_pref.columns = ["immat", "type_veh", "logo", "pref_pr", "pref_nom"] + \
                          [f"_x{i}" for i in range(len(df_pref.columns) - 5)]
        for _, row in df_pref.iterrows():
            imm = str(row["immat"]).strip()
            if not imm.startswith("AA-"):
                continue
            vtype = str(row["type_veh"]).strip()
            logo  = str(row["logo"]).strip()
            pref_pr = None
            if pd.notna(row["pref_pr"]) and str(row["pref_pr"]).startswith("PR"):
                pref_pr = str(row["pref_pr"]).strip()
            self.vehicles[imm] = {
                "immat":      imm,
                "type":       vtype,
                "logo":       logo,
                "pref_pr":    pref_pr,
                "categories": sorted(self._cats(vtype)),
            }

        # ── disponibilités ──
        df_dispo = xl["Véhicules dispo"]
        vcol = [c for c in df_dispo.columns if "VEHICULE" in str(c).upper()][0]
        for _, row in df_dispo.iterrows():
            v = str(row[vcol]).strip()
            if not v.startswith("AA-"):
                continue
            try:
                ds     = str(pd.Timestamp(row["Date"]).date())
                dispo  = int(row["Disponibilité"])
                motif  = str(row["Motif"]) if pd.notna(row.get("Motif")) else ""
                self.veh_dispo.setdefault(v, {})[ds] = {"dispo": dispo, "motif": motif}
            except Exception:
                pass

    @staticmethod
    def _cats(vtype: str) -> set:
        u = vtype.upper()
        c = set()
        if "TRAFIC"   in u: c.add("TRAFIC")
        if "KANGOO"   in u: c.add("KANGOO")
        if "KANGOO R" in u: c.add("KANGOO_R")
        if "EXPERT"   in u: c.add("EXPERT")
        if "CLIO"     in u: c.add("CLIO")
        if "ATTEL"    in u: c.add("ATTELAGE")
        if "2 PLACES" in u: c.add("2PLACES")
        if "3 PLACES" in u or "3PLACES" in u: c.add("3PLACES")
        if "EXPERT"   in u: c.add("3PLACES")
        if "TRAFIC" in u and "2 PLACES" not in u: c.add("3PLACES")
        return c

    def _load_indispo(self):
        df = pd.read_excel(self.data_dir / "indisponibilite.xlsx")
        for _, row in df.iterrows():
            pr = str(row["NMALPH2"]).strip()
            if not pr.startswith("PR"):
                continue
            start  = pd.Timestamp(row["DEBUT"]).date()
            end    = pd.Timestamp(row["FIN"]).date()
            reason = str(row["DSTOURNEE"]).strip()
            self.indispo.setdefault(pr, {})
            day = start
            while day <= end:
                self.indispo[pr].setdefault(str(day), reason)
                day += timedelta(days=1)

    def _load_tournee(self):
        df = pd.read_excel(
            self.data_dir / "Tournee.xlsx",
            sheet_name="Exporter la feuille de calcul",
        )
        for _, row in df.iterrows():
            pr = str(row["NMALPH2"]).strip()
            if pr not in self.preleveurs:
                continue
            ds = str(pd.Timestamp(row["DHDEBPER"]).date())
            tt = str(row["TYPE_TOURNEE"]).strip()
            key = (ds, pr)
            self.tournee.setdefault(key, [])
            if tt not in self.tournee[key]:
                self.tournee[key].append(tt)

    def _build_dates(self):
        df = pd.read_excel(self.data_dir / "preleveurs_trimestriel.xlsx")
        self.work_dates = sorted({str(r["DATE_JOUR"].date()) for _, r in df.iterrows()})
        self.months     = sorted({d[:7] for d in self.work_dates})

    # ────────────────────────────── CONTRAINTES ──────────────────────────────

    def requirements(self, tour_types: list) -> dict:
        req, labels = set(), set()
        for tt in tour_types:
            up = tt.upper()
            for ob in OBLIGATIONS:
                if ob["kw"] in up:
                    req.update(ob["req"])
                    labels.add(ob["label"])
        return {"req": sorted(req), "labels": sorted(labels)}

    def vehicle_ok(self, immat: str, req: list) -> tuple:
        """(ok: bool, unmet: list)"""
        if not req:
            return True, []
        cats  = set(self.vehicles[immat]["categories"])
        unmet = []
        for r in req:
            if r == "ATTELAGE" and "ATTELAGE" not in cats: unmet.append(r)
            elif r == "TRAFIC"  and "TRAFIC"   not in cats: unmet.append(r)
            elif r == "KANGOO"  and "KANGOO"   not in cats: unmet.append(r)
            elif r == "KANGOO_R" and "KANGOO_R" not in cats and "KANGOO" not in cats: unmet.append(r)
            elif r == "3PLACES" and "3PLACES"  not in cats: unmet.append(r)
        return len(unmet) == 0, unmet

    def is_available(self, immat: str, date_str: str) -> tuple:
        """(available: bool, motif: str)"""
        info  = self.veh_dispo.get(immat, {}).get(date_str, {})
        return info.get("dispo", 1) == 1, info.get("motif", "")

    # ──────────────────────────────── OPTIMISEUR ─────────────────────────────

    def optimize(self) -> tuple:
        """
        Retourne (assignments, unassigned).
        assignments : date -> {pr -> immat}
        unassigned  : date -> {pr -> {type, reason}}

        Algorithme :
        1. Trier les préleveurs par contrainte décroissante (ATTELAGE en premier).
        2. Pass 1 — attribuer le véhicule préférentiel si dispo et conforme.
        3. Pass 2 — pour les non servis, choisir le meilleur véhicule disponible
           avec scoring qui minimise l'impact sur les autres préleveurs.
        """
        pref = {info["pref_pr"]: v for v, info in self.vehicles.items() if info["pref_pr"]}
        asgn, unasgn = {}, {}

        for ds in self.work_dates:
            asgn[ds], unasgn[ds] = {}, {}
            used = set()

            # Classer chaque préleveur
            available = []
            for pr in self.preleveurs:
                if not self.preleveurs[pr]["presence"].get(ds, 0):
                    unasgn[ds][pr] = {"type": "absent", "reason": "Non travaillé (présence = 0)"}
                    continue
                if pr in self.indispo and ds in self.indispo[pr]:
                    unasgn[ds][pr] = {"type": "indispo", "reason": self.indispo[pr][ds]}
                    continue
                tts = self.tournee.get((ds, pr), [])
                req = self.requirements(tts)
                available.append({"pr": pr, "req": req["req"], "labels": req["labels"]})

            # Trier : contrainte la plus stricte en premier
            def _score(item):
                r = frozenset(item["req"])
                for pattern, sc in CONSTRAINT_SCORE.items():
                    if pattern <= r:
                        return -sc
                return 0

            available.sort(key=_score)

            # Pass 1 : préférentiels
            deferred = []
            for item in available:
                pr, req = item["pr"], item["req"]
                pv = pref.get(pr)
                if pv and pv not in used:
                    avail, _ = self.is_available(pv, ds)
                    ok, _    = self.vehicle_ok(pv, req)
                    if avail and ok:
                        asgn[ds][pr] = pv
                        used.add(pv)
                        continue
                deferred.append(item)

            # Pass 2 : meilleure alternative
            deferred_prs = {x["pr"] for x in deferred}
            for item in deferred:
                pr, req = item["pr"], item["req"]
                cands = []
                for v in self.vehicles:
                    if v in used:
                        continue
                    avail, _ = self.is_available(v, ds)
                    if not avail:
                        continue
                    ok, _ = self.vehicle_ok(v, req)
                    if not ok:
                        continue
                    owner = self.vehicles[v]["pref_pr"]
                    if owner is None:
                        sc = 0   # pool / réserve → idéal
                    elif owner == pr:
                        sc = 1   # son propre véhicule
                    elif owner not in deferred_prs:
                        sc = 2   # propriétaire absent / déjà servi
                    else:
                        # propriétaire encore en attente
                        ow = next((x for x in deferred if x["pr"] == owner), None)
                        if ow:
                            alts = sum(
                                1 for ov in self.vehicles
                                if ov not in used and ov != v
                                and self.is_available(ov, ds)[0]
                                and self.vehicle_ok(ov, ow["req"])[0]
                            )
                            sc = 3 if alts >= 2 else 8
                        else:
                            sc = 2
                    cands.append((sc, v))

                if cands:
                    best = sorted(cands)[0][1]
                    asgn[ds][pr] = best
                    used.add(best)
                else:
                    r_str = ", ".join(sorted(req)) if req else "tout type"
                    unasgn[ds][pr] = {
                        "type": "no_vehicle",
                        "reason": f"Aucun véhicule disponible ({r_str})",
                    }

        return asgn, unasgn

    # ───────────────────────────── EXPORT JSON ───────────────────────────────

    def build_payload(self) -> dict:
        asgn, unasgn = self.optimize()

        pref = {info["pref_pr"]: v for v, info in self.vehicles.items() if info["pref_pr"]}
        total   = sum(len(v) for v in asgn.values())
        prefcnt = sum(1 for d, day in asgn.items() for pr, v in day.items() if pref.get(pr) == v)
        nv      = sum(1 for d in unasgn.values() for u in d.values() if u["type"] == "no_vehicle")
        ind     = sum(1 for d in unasgn.values() for u in d.values() if u["type"] == "indispo")
        abs_cnt = sum(1 for d in unasgn.values() for u in d.values() if u["type"] == "absent")

        # Véhicules avec dispo embarquée
        veh_out = {
            v: {**info, "dispo": self.veh_dispo.get(v, {})}
            for v, info in self.vehicles.items()
        }

        # Tournées clé "date||pr"
        tournee_out = {f"{k[0]}||{k[1]}": v for k, v in self.tournee.items()}

        return {
            "preleveurs":    self.preleveurs,
            "vehicles":      veh_out,
            "work_dates":    self.work_dates,
            "months":        self.months,
            "assignments":   asgn,
            "unassigned":    unasgn,
            "indispo":       self.indispo,
            "tournee_by_pr": tournee_out,
            "obligations":   OBLIGATIONS,
            "stats": {
                "total":         total,
                "preferred":     prefcnt,
                "pct_preferred": round(100 * prefcnt / max(1, total)),
                "no_vehicle":    nv,
                "indispo":       ind,
                "absent":        abs_cnt,
                "total_days":    len(self.work_dates),
            },
        }
