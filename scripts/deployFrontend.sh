#!/usr/bin/env bash
#
# deployFrontend.sh — build the site and upload dist/ to SiteGround over FTPS.
#
# The manual counterpart to .github/workflows/deploy.yml, for when CI can't do
# it: a broken runner, an urgent fix, or the first upload after changing how the
# pipeline authenticates. Same transport (explicit FTPS on port 21), so if this
# works from your machine the workflow will work from GitHub's.
#
# Credentials are read from a file that is NEVER committed (see .gitignore) and
# never echoed. Create it once:
#
#     cat > .ftp-credentials <<'EOF'
#     FTP_SERVER=35.214.80.103
#     FTP_USERNAME=your-ftp-user@mindgigs.com
#     FTP_PASSWORD=the-password
#     # Where the FTP account lands. Leave blank if it opens straight into the
#     # document root; otherwise the path to it, e.g. www/mindgigs.com/public_html
#     FTP_SERVER_DIR=
#     EOF
#
# Then:  bash scripts/deployFrontend.sh
#
# curl rather than lftp/rsync: it's the one FTPS client present on every macOS
# box by default, and this must work on a laptop with nothing installed.

set -euo pipefail

cd "$(dirname "$0")/.."

CREDS_FILE="${FTP_CREDENTIALS_FILE:-.ftp-credentials}"

if [ ! -f "$CREDS_FILE" ]; then
  echo "No $CREDS_FILE found. See the comment at the top of this script." >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a; . "./$CREDS_FILE"; set +a

: "${FTP_SERVER:?FTP_SERVER missing from $CREDS_FILE}"
: "${FTP_USERNAME:?FTP_USERNAME missing from $CREDS_FILE}"
: "${FTP_PASSWORD:?FTP_PASSWORD missing from $CREDS_FILE}"
FTP_SERVER_DIR="${FTP_SERVER_DIR:-}"
# Normalize to "" or "path/" so the URLs below concatenate cleanly.
FTP_SERVER_DIR="${FTP_SERVER_DIR#/}"
FTP_SERVER_DIR="${FTP_SERVER_DIR%/}"
[ -n "$FTP_SERVER_DIR" ] && FTP_SERVER_DIR="${FTP_SERVER_DIR}/"

BASE="ftp://${FTP_SERVER}/${FTP_SERVER_DIR}"

echo "── Building ────────────────────────────────────────────────"
npm run build

# A build that produced no JS is a build that will take the site down.
[ -f dist/index.html ] || { echo "dist/index.html missing — build produced nothing" >&2; exit 1; }
[ -f dist/.htaccess ] || { echo "dist/.htaccess missing — SPA routing would 404" >&2; exit 1; }
BUNDLE=$(grep -o 'assets/index-[a-z0-9]*\.js' dist/index.html | head -1)
[ -n "$BUNDLE" ] && [ -f "dist/$BUNDLE" ] || { echo "index.html points at a bundle that wasn't built" >&2; exit 1; }
echo "Built — entry bundle $BUNDLE"

echo
echo "── Uploading to ${FTP_SERVER}/${FTP_SERVER_DIR:-(root)} ────"

# Every file under dist/, dotfiles included (.htaccess is one, and the site
# 404s on every deep link without it). .DS_Store is the only thing skipped.
count=0
failed=0
while IFS= read -r -d '' file; do
  rel="${file#dist/}"
  # --ftp-create-dirs builds assets/, images/ etc. on the way in.
  if curl --ssl-reqd --silent --show-error --fail --ftp-create-dirs \
       --user "${FTP_USERNAME}:${FTP_PASSWORD}" \
       --upload-file "$file" "${BASE}${rel}"; then
    count=$((count + 1))
    printf '.'
  else
    failed=$((failed + 1))
    printf '\n  FAILED: %s\n' "$rel"
  fi
done < <(find dist -type f ! -name '.DS_Store' -print0)

echo
echo "Uploaded $count file(s), $failed failure(s)."
[ "$failed" -eq 0 ] || { echo "Some files did not transfer — the site may be inconsistent. Re-run." >&2; exit 1; }

echo
echo "── Verifying the live site ─────────────────────────────────"
# The upload reporting success is not the same as the site serving it — this
# pipeline has silently dropped files before. Ask the live URL what it serves.
for attempt in 1 2 3 4 5; do
  live=$(curl -sL --max-time 30 "https://www.mindgigs.com/?cachebust=$(date +%s)-${attempt}" \
         | grep -o 'assets/index-[a-z0-9]*\.js' | head -1 || true)
  echo "Attempt ${attempt}: live serves ${live:-(nothing)}"
  if [ "$live" = "$BUNDLE" ]; then
    echo
    echo "✅ mindgigs.com is serving this build."
    exit 0
  fi
  sleep 10
done

echo >&2
echo "❌ Live site is still serving ${live:-an unknown build}, not ${BUNDLE}." >&2
echo "   The files uploaded, so either FTP_SERVER_DIR is not the document root," >&2
echo "   or SiteGround's proxy cache is still serving the old index.html — open" >&2
echo "   the site in a browser to tell the two apart." >&2
exit 1
