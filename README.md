# 🦞 Library Manager

Interface web pour gérer la bibliothèque de fichiers du bot WhatsApp étudiant OpenClaw.

## Concept

Un `index.json` avec des descriptions en langage naturel pour chaque fichier. Le bot lit l'index, matche l'intention, envoie le fichier. Aucun PDF ouvert = zéro token gaspillé.

## Deux phases

### Phase 1 — Bootstrap (toi)

```bash
# 1. Copie ton dossier de cours sur le VPS
scp -r ~/mes_cours/ openclaw-vps:/home/openclaw/library/

# 2. Installe le Library Manager
chmod +x setup.sh && ./setup.sh

# 3. Ouvre le site → Admin → "Scanner le dossier"
#    Le scan détecte tous les fichiers et génère des descriptions automatiques

# 4. Enrichis les descriptions manuellement (inline editing)

# 5. Redémarre OpenClaw
openclaw gateway restart
```

### Phase 2 — Communauté (ta promo)

Partage l'URL du site. Tes camarades peuvent :
- **Parcourir** : chercher des cours, filtrer par matière, télécharger
- **Contribuer** : uploader un fichier, choisir la matière, décrire le contenu, mettre leur nom

## Structure

```
library-manager/
├── server.js          # API Express
├── public/index.html  # Interface complète (SPA)
├── skill/SKILL.md     # Skill OpenClaw
├── setup.sh           # Installation
└── package.json
```

## API

| Route | Description |
|-------|-------------|
| `POST /api/scan` | Scan le dossier, indexe les nouveaux fichiers |
| `GET /api/subjects` | Liste les matières |
| `POST /api/subjects` | Crée une matière |
| `GET /api/files` | Liste fichiers + descriptions |
| `POST /api/files` | Upload un fichier |
| `PATCH /api/files/:s/:f` | Modifie description/mots-clés |
| `GET /api/download/:s/:f` | Télécharge un fichier |

## Port par défaut

`3456` — modifiable via `PORT=xxxx`
