#!/usr/bin/env bash
set -e
echo "=== Dang thiet lap va day toan bo 12 mon len https://github.com/anh10-coder/HUB.git ==="
git init
git branch -M main
git remote remove origin 2>/dev/null || true
git remote add origin https://github.com/anh10-coder/HUB.git
git add .
git commit -m "Deploy Study Hub 12 mon (shared architecture)"
git push -u origin main --force
echo "=== XONG! Hay vao Settings -> Pages -> Branch: main / (root) de bat web ==="
