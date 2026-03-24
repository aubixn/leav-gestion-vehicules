# LEAV · Module Gestion des Véhicules
**Laboratoire de l'Environnement et de l'Alimentation de la Vendée**
SAE Niort 2024–2025

---

## Architecture

```
leav_project/
├── api/
│   ├── engine.py     # Moteur de données + algorithme d'optimisation
│   └── app.py        # Serveur Flask — API REST + fichiers statiques
│
└── frontend/
    └── public/
        ├── index.html  # Shell HTML + Design System LEAV (CSS)
        └── app.jsx     # Application React (Babel CDN, aucun npm)
```

---

## Démarrage

```bash
# 1. Placer les fichiers Excel dans /mnt/user-data/uploads/
#    (ou modifier DATA_DIR dans api/app.py)

# 2. Lancer le serveur
cd api/
python app.py

# 3. Ouvrir http://localhost:5000/
```

---

## API REST

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/api/health` | Healthcheck |
| GET | `/api/data` | Payload complet |
| GET | `/api/stats` | KPIs uniquement |
| POST | `/api/assignment/update` | Modifier une association |
| POST | `/api/assignment/reset` | Réinitialiser |
| GET | `/api/export/csv` | Export CSV complet |

### POST /api/assignment/update
```json
{ "date": "2025-10-15", "pr": "PR3", "vehicle": "AA-007-BB" }
```

---

## Technologies

| Couche | Stack |
|--------|-------|
| Backend | Python 3.12 · Flask 3.x · Pandas · openpyxl |
| Frontend | React 18 · Babel (CDN) · CSS Variables |
| Fonts | Outfit · Fira Code |
| Design | Charte LEAV — Vert `#007A4D` · Marine `#1A3A5C` |

> Aucun `npm install` requis — React et Babel sont chargés via CDN Cloudflare.

---

## Contraintes métier

| Tournée | Véhicule requis |
|---------|-----------------|
| SAUR | Attelage |
| APSC | TRAFIC 3 places |
| THM | 3 places min. |
| CUIS / cuisine | Kangoo |
| LAV | Kangoo R |
| Autres | Tout type |

---

## Algorithme d'optimisation

1. **Tri** par contrainte décroissante (ATTELAGE en premier)
2. **Pass 1** — véhicule préférentiel (1 véhicule = 1 préleveur)
3. **Pass 2** — meilleure alternative avec scoring d'impact
