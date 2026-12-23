#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ -f .env && ! -L .env ]] || { echo 'Provjerite server/.env.' >&2; exit 1; }
chmod 600 .env
trap 'unset nova potvrda' EXIT
IFS= read -r -s -p 'Nova administratorska lozinka: ' nova
printf '\n'
IFS= read -r -s -p 'Ponovite lozinku: ' potvrda
printf '\n'
[[ "$nova" == "$potvrda" ]] || { echo 'Lozinke se razlikuju.' >&2; exit 1; }
printf '%s' "$nova" | node scripts/admin-lozinka.mjs
