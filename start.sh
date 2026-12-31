#!/usr/bin/env bash
# Afterglow launcher for WSL, Linux or macOS. On WSL, stop Windows from sleeping yourself.
cd "$(dirname "$0")" || exit 1
bad=0
check() { if eval "$2" >/dev/null 2>&1; then echo "[ok]   $1"; else echo "[FIX]  $1  ->  $3"; bad=$((bad+1)); fi; }
check "Node.js 22.18 or newer" "node -e 'const [a,b]=process.versions.node.split(\".\").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)'" "install Node.js LTS"
check "Git" "command -v git" "install git"
check "Claude Code" "command -v claude" "install Claude Code"
check "GitHub sign-in" "gh auth status" "gh auth login"
check "Vercel sign-in" "npx --yes vercel whoami --non-interactive" "npx vercel login"
check "Devfolio MCP connected" "claude mcp list 2>&1 | grep -i devfolio | grep -Eqi '(✓|✔|: *|- *)connected'" "see step 1 in START_HERE.md"
node get-footage.mjs
check "Real fireworks videos in footage" "ls footage | grep -Eiq '\.(mp4|mov|webm|m4v)$'" "check the internet, then run: node get-footage.mjs"
if [ "$bad" -gt 0 ]; then read -r -p "$bad thing(s) need fixing. Start anyway? (y/n) " a; [ "$a" = y ] || exit 1; fi
exec claude --permission-mode auto --settings ./run-settings.json "$(cat GOAL.txt)"
