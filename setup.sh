#!/bin/bash
set -e

G='\033[0;32m' Y='\033[1;33m' B='\033[0;34m' D='\033[0;90m' BD='\033[1m' N='\033[0m'

LIBRARY_DIR="${LIBRARY_DIR:-/home/openclaw/library}"
INSTALL_DIR="${INSTALL_DIR:-/home/openclaw/library-manager}"
SKILL_DIR="${HOME}/.openclaw/workspace/skills/file-sender"
PORT="${PORT:-3456}"

echo ""
echo -e "${BD}🦞 Library Manager — Setup${N}"
echo -e "${D}──────────────────────────${N}"

# Check node
echo -e "${B}[1/5]${N} Prérequis..."
command -v node &>/dev/null || { echo "Node.js requis"; exit 1; }
echo -e "${G}✓${N} Node $(node -v)"

# Dirs
echo -e "${B}[2/5]${N} Dossiers..."
mkdir -p "$LIBRARY_DIR" "$INSTALL_DIR" "$SKILL_DIR"

# Copy
echo -e "${B}[3/5]${N} Fichiers..."
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cp "$SCRIPT_DIR/server.js" "$SCRIPT_DIR/package.json" "$INSTALL_DIR/"
cp -r "$SCRIPT_DIR/public" "$INSTALL_DIR/"
cp "$SCRIPT_DIR/skill/SKILL.md" "$SKILL_DIR/SKILL.md"

# npm
echo -e "${B}[4/5]${N} Dépendances..."
cd "$INSTALL_DIR" && npm install --production --silent 2>&1 | tail -1

# systemd
echo -e "${B}[5/5]${N} Service..."
if sudo -n true 2>/dev/null; then
  sudo tee /etc/systemd/system/library-manager.service > /dev/null <<EOF
[Unit]
Description=OpenClaw Library Manager
After=network.target

[Service]
Type=simple
User=$(whoami)
WorkingDirectory=$INSTALL_DIR
Environment=LIBRARY_DIR=$LIBRARY_DIR
Environment=PORT=$PORT
ExecStart=$(which node) server.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  sudo systemctl daemon-reload
  sudo systemctl enable --now library-manager
  echo -e "${G}✓${N} Service actif sur port $PORT"
else
  echo -e "${Y}⚠${N} Pas de sudo — lance manuellement:"
  echo -e "  ${D}cd $INSTALL_DIR && PORT=$PORT node server.js${N}"
fi

echo ""
echo -e "${G}${BD}✓ Prêt !${N}"
echo ""
echo -e "  Web    → ${BD}http://localhost:${PORT}${N}"
echo -e "  Lib    → ${D}${LIBRARY_DIR}${N}"
echo -e "  Skill  → ${D}${SKILL_DIR}/SKILL.md${N}"
echo ""
echo -e "${Y}Phase 1 (bootstrap) :${N}"
echo -e "  1. scp -r ~/tes_cours/ openclaw-vps:${LIBRARY_DIR}/"
echo -e "  2. Ouvre le site → onglet Admin → ${BD}Scanner le dossier${N}"
echo -e "  3. Enrichis les descriptions fichier par fichier"
echo -e "  4. ${BD}openclaw gateway restart${N}"
echo ""
echo -e "${Y}Phase 2 (communauté) :${N}"
echo -e "  Partage l'URL du site à ta promo."
echo -e "  Ils peuvent uploader + parcourir depuis l'onglet Contribuer."
echo ""
