#!/usr/bin/env bash
# One-time setup: Vercel login, project link, Neon database, Gemini key.
# The key is read without echo and stored only in .env.local (gitignored) and on Vercel.
set -uo pipefail
cd "$(dirname "$0")/.."
V="npx --yes vercel@latest"

if $V whoami 2>&1 | grep -qiE 'logged out|vercel login|no existing credentials'; then
  echo "== Step 1/4: log in to Vercel (approve in the browser)"
  $V login
fi
$V link --yes --project twiggy-genie || { echo "Could not link the project. Run this script again."; exit 1; }

echo "== Step 2/4: Gemini API key"
read -rsp "Paste your Gemini API key, then press Enter (input is hidden): " KEY; echo
[ -n "$KEY" ] || { echo "No key entered."; exit 1; }
umask 077
{ grep -v '^GEMINI_API_KEY=' .env.local 2>/dev/null || true; printf 'GEMINI_API_KEY=%s\n' "$KEY"; } > .env.tmp
mv .env.tmp .env.local
for target in production development; do
  printf '%s' "$KEY" | $V env add GEMINI_API_KEY "$target" --force
done

echo "== Step 3/4: free Neon Postgres database (accept the terms if asked)"
$V integration add neon || echo "If this failed: vercel.com > twiggy-genie > Storage > Create Database > Neon"
echo "== Step 4/4: deploy"
$V deploy --prod --yes
echo "Done. The line above starting with https:// is your live link."
