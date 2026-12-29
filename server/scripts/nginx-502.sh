#!/bin/bash
# Dopuni samo postojeći namjenski virtualni host. Sačuvaj TLS i Certbot postavke.
set -eu
site=/etc/nginx/sites-available/bazadijelova
[ -f "$site" ] && [ ! -L "$site" ] && [ -w "$site" ] || exit 1
[ -r /var/www/bazadijelova/client/public/502.html ] || exit 1
grep -qF 'error_page 502 /502.html;' "$site" && exit 0
command -v nginx >/dev/null || exit 1
grep -Eq '^[[:space:]]*server_name[[:space:]]+.*bazadijelova\.com' "$site" || exit 1
if grep -E '^[[:space:]]*server_name ' "$site" | grep -Eqv '^[[:space:]]*server_name( +(www\.)?baza(dijelova|delova)\.com)+ *;'; then
  exit 1
fi
[ "$(grep -cE '^[[:space:]]*location +/ *\{' "$site")" = 1 ] || exit 1
grep -A1 -E '^[[:space:]]*location +/ *\{' "$site" | grep -qF 'proxy_pass http://127.0.0.1:3004;' || exit 1
if grep -Eq 'error_page +502|/502\.html|proxy_intercept_errors' "$site"; then exit 1; fi
nginx -t -q
backup=$(mktemp "$site.before502.XXXXXX")
tmp=$(mktemp "$site.new.XXXXXX")
trap 'rm -f "$tmp"' EXIT
cp -p "$site" "$backup"
cp -p "$site" "$tmp"
sed '/^[[:space:]]*location  *\/ *{/i\
    error_page 502 /502.html;\
    location = /502.html {\
        root /var/www/bazadijelova/client/public;\
        add_header Cache-Control "no-store" always;\
    }
 /^[[:space:]]*location  *\/ *{/a\
        proxy_intercept_errors on;
' "$backup" > "$tmp"
grep -qF 'error_page 502 /502.html;' "$tmp"
cmp -s "$backup" "$site"
mv "$tmp" "$site"
if ! nginx -t -q || ! nginx -s reload; then
  mv "$backup" "$site"
  exit 1
fi
