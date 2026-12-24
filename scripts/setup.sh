#!/usr/bin/env bash
# One-time setup: Vercel login, project link, Neon database, Gemini key.
# The key is read without echo and stored only in .env.local (gitignored) and on Vercel.
set -euo pipefail
cd "$(dirname "$0")/.."
V="npx --yes vercel@latest"

if $V whoami 2>&1 | grep -qiE 'logged out|vercel login|no existing credentials'; then
  echo "== Step 1/3: log in to Vercel (approve in the browser)"
  $V login
fi
$V link --yes --project twiggy-genie

echo "== Step 2/3: Gemini API key"
read -rsp "Paste your Gemini API key, then press Enter (input is hidden): " KEY; echo
[ -n "$KEY" ] || { echo "No key entered."; exit 1; }
umask 077
{ grep -v '^GEMINI_API_KEY=' .env.local 2>/dev/null || true; printf 'GEMINI_API_KEY=%s\n' "$KEY"; } > .env.tmp
mv .env.tmp .env.local
for target in production development; do
  printf '%s' "$KEY" | $V env add GEMINI_API_KEY "$target" --force
done

echo "== Step 3/3: free Neon Postgres database (accept the terms if asked)"
$V integration add neon || echo "If this failed: vercel.com > twiggy-genie > Storage > Create Database > Neon"
echo "Done. You can go to sleep."
