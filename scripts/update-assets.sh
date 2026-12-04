#!/bin/bash

##
# update-assets.sh
#
# Refreshes the bundled IP address lists from their provider sources.
#
# Flow: download every source into a temporary staging directory, validate it,
# then compare each staged file to the live asset. The checksums manifest is
# built from the files that will be live, and only then are the changed assets
# and the manifest published together (publish_assets), so the bundle and its
# manifest never disagree.
#
# HTTPS downloads use TLS 1.2+ and certificate validation. FacebookBot routes
# come from RADb over WHOIS, which is unauthenticated, so every staged asset
# is also checked by scripts/validate-asset.mjs: syntax, family, prefix
# breadth and growth against the live copy.
#
# Exit codes:
#   0  - success, no assets changed (nothing to commit)
#   10 - success, one or more assets changed (review, version-bump, changelog)
#   1  - error (network/validation failure; nothing was written)
#
# See docs/regular-maintenance.md for the surrounding maintenance workflow.
#

set -e # Exit on error
set -u # Exit on undefined variable
set -o pipefail # A failure anywhere in a pipeline fails it

THIS_FULL_PATH=$(realpath "${BASH_SOURCE[0]}")
BASE_DIR=$(dirname "${THIS_FULL_PATH}")
BASE_DIR=$(dirname "${BASE_DIR}")
VALIDATE_ASSET="${BASE_DIR}/scripts/validate-asset.mjs"

SRC_DIR="${BASE_DIR}/src"
ASSETS_DIR="${SRC_DIR}/assets"
CHECKSUMS_FILE="${ASSETS_DIR}/checksums.json"

# Source URLs.
# Note: Google retired the /static/search/apis/ipranges/ paths; googlebot.json was
# replaced by common-crawlers.json under /static/crawling/ipranges/.
GOOGLEBOT_URL=https://developers.google.com/static/crawling/ipranges/common-crawlers.json
GOOGLE_SPECIAL_URL=https://developers.google.com/static/crawling/ipranges/special-crawlers.json
GOOGLE_USER_FETCHERS_URL=https://developers.google.com/static/crawling/ipranges/user-triggered-fetchers-google.json
BINGBOT_URL=https://www.bing.com/toolbox/bingbot.json
APPLEBOT_URL=https://search.developer.apple.com/applebot.json
# Note: OpenAI's search crawler feed is published as searchbot.json, not
# oai-searchbot.json (that path 404s).
GPTBOT_URL=https://openai.com/gptbot.json
OAI_SEARCHBOT_URL=https://openai.com/searchbot.json
CHATGPT_USER_URL=https://openai.com/chatgpt-user.json
BUNNYNET_IP4_URL=https://bunnycdn.com/api/system/edgeserverlist
BUNNYNET_IP6_URL=https://bunnycdn.com/api/system/edgeserverlist/IPv6

# wget options for secure downloads
WGET_OPTS="--secure-protocol=TLSv1_2 --https-only --timeout=30 --tries=3"

# Accumulators (populated by plan_asset / the checksums step)
CHANGED=()
declare -A NEXT_ASSET=() # live path -> staged replacement, for files that changed
PUBLISH_QUEUE=()         # live paths to replace, in order
IS_PUBLISHING=0
UNCHANGED=()

##
# Preflight: make sure every external tool we depend on is available.
#
for cmd in wget jq whois timeout node sha256sum mktemp cmp diff awk grep; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "ERROR: required command not found: ${cmd}" >&2
    exit 1
  fi
done

##
# Staging directory. Everything is downloaded here first; the live assets are
# only touched once a file has been validated AND found to differ.
#
if ! STAGE_DIR="$(mktemp -d)" || [ -z "${STAGE_DIR}" ]; then
  echo "ERROR: Failed to create staging directory" >&2
  exit 1
fi

# Restores the previous bundle if publishing was interrupted, then removes temporary files
cleanup() {
  local live_path backup_path
  for live_path in "${PUBLISH_QUEUE[@]}"; do
    rm -f "${live_path}.next"
    if [ "${IS_PUBLISHING}" = 1 ]; then
      backup_path="${STAGE_DIR}/backup/$(basename "${live_path}")"
      if [ -f "${backup_path}" ]; then
        cp -p "${backup_path}" "${live_path}"
      else
        rm -f "${live_path}"
      fi
    fi
  done
  if [ "${IS_PUBLISHING}" = 1 ]; then
    echo "ERROR: publishing was interrupted; the previous assets were restored" >&2
  fi
  rm -rf "${STAGE_DIR}"
}
trap cleanup EXIT
# Signals exit through the EXIT trap, so an interrupt still cleans up
trap 'exit 1' INT TERM HUP

##
# Helpers
#

# download <url> <dest> <label>
download() {
  local url="$1" dest="$2" label="$3"
  echo "Downloading ${label}..."
  # shellcheck disable=SC2086  # WGET_OPTS is intentionally word-split into flags
  if ! wget ${WGET_OPTS} -O "${dest}" "${url}"; then
    echo "ERROR: Failed to download ${url}" >&2
    exit 1
  fi
}

# validate_json <file> <jq-expr> <label>
# jq-expr must evaluate truthy for a structurally-valid payload.
validate_json() {
  local file="$1" expr="$2" label="$3"
  if ! jq -e "${expr}" "${file}" >/dev/null 2>&1; then
    echo "ERROR: ${label} failed structure validation (${expr})" >&2
    exit 1
  fi
}

# validate_asset <format> <staged> <live> <label>
# Runs the library's own validation over a staged asset; see validate-asset.mjs.
validate_asset() {
  local format="$1" staged="$2" live="$3" label="$4"
  if ! node "${VALIDATE_ASSET}" "${format}" "${staged}" "${live}"; then
    echo "ERROR: ${label} failed IP validation" >&2
    exit 1
  fi
}

# record_count <file> <prefixes|array|lines> -> prints a count
record_count() {
  case "$2" in
  prefixes) jq '.prefixes | length' "$1" 2>/dev/null || echo '?' ;;
  array) jq 'length' "$1" 2>/dev/null || echo '?' ;;
  lines) wc -l <"$1" 2>/dev/null | tr -d ' ' || echo '?' ;;
  esac
}

# content_same <staged> <live> <count-type>
# True when the two assets carry the same provider content. For "prefixes" JSON
# (Google/Bing crawler feeds) the upstream embeds a per-fetch `creationTime`
# that changes every run; comparing that verbatim would churn the file on a
# timestamp with identical IPs, so we compare the payload with creationTime
# stripped. Everything else is a byte-exact compare.
content_same() {
  local staged="$1" live="$2" ctype="$3"
  if [ "${ctype}" = 'prefixes' ]; then
    cmp -s \
      <(jq -S 'del(.creationTime)' "${staged}" 2>/dev/null) \
      <(jq -S 'del(.creationTime)' "${live}" 2>/dev/null)
  else
    cmp -s "${staged}" "${live}"
  fi
}

# plan_asset <staged> <live> <count-type> <unit>
# Diffs the staged file against the live asset and queues it for publishing
# (recorded as CHANGED) when they differ. Otherwise records it as UNCHANGED.
plan_asset() {
  local staged="$1" live="$2" ctype="$3" unit="$4"
  local name old new
  name=$(basename "${live}")
  new=$(record_count "${staged}" "${ctype}")

  if [ -f "${live}" ] && content_same "${staged}" "${live}" "${ctype}"; then
    echo "  unchanged: ${name} (${new} ${unit})"
    UNCHANGED+=("${name}")
  else
    old='new'
    [ -f "${live}" ] && old=$(record_count "${live}" "${ctype}")
    NEXT_ASSET["${live}"]="${staged}"
    PUBLISH_QUEUE+=("${live}")
    echo "  UPDATED:   ${name}  (${old} -> ${new} ${unit})"
    CHANGED+=("${name}  (${old} -> ${new} ${unit})")
  fi
}

##
# FacebookBot (via WHOIS) — one fetch, split into IPv4/IPv6 CIDR lists.
#
echo "Fetching FacebookBot IPs from WHOIS..."
FB_RAW="${STAGE_DIR}/facebook-raw.txt"
if ! timeout 120 whois -h whois.radb.net -- '-i origin AS32934' | grep ^route | awk '{print $2}' | awk '!seen[$0]++' >"${FB_RAW}"; then
  echo "ERROR: Failed to fetch FacebookBot IPs from WHOIS" >&2
  exit 1
fi

FB_COUNT=$(wc -l <"${FB_RAW}" | tr -d ' ')
if [ "${FB_COUNT}" -lt 10 ]; then
  echo "ERROR: FacebookBot returned an implausible route count (${FB_COUNT})" >&2
  exit 1
fi

FB_STAGE_V4="${STAGE_DIR}/facebookbot-ip4s.txt"
FB_STAGE_V6="${STAGE_DIR}/facebookbot-ip6s.txt"
grep -E '\..*/[0-9]+$' "${FB_RAW}" >"${FB_STAGE_V4}" || true
grep -E ':.*/[0-9]+$' "${FB_RAW}" >"${FB_STAGE_V6}" || true
if [ ! -s "${FB_STAGE_V4}" ] || [ ! -s "${FB_STAGE_V6}" ]; then
  echo "ERROR: FacebookBot split produced an empty IPv4 or IPv6 list" >&2
  exit 1
fi
validate_asset lines-ipv4 "${FB_STAGE_V4}" "${ASSETS_DIR}/facebookbot-ip4s.txt" "FacebookBot IPv4"
validate_asset lines-ipv6 "${FB_STAGE_V6}" "${ASSETS_DIR}/facebookbot-ip6s.txt" "FacebookBot IPv6"

##
# GoogleBot
#
GOOGLEBOT_STAGE="${STAGE_DIR}/googlebot-ips.json"
download "${GOOGLEBOT_URL}" "${GOOGLEBOT_STAGE}" "GoogleBot"
validate_json "${GOOGLEBOT_STAGE}" '.prefixes | length > 0' "GoogleBot"
validate_asset prefixes "${GOOGLEBOT_STAGE}" "${ASSETS_DIR}/googlebot-ips.json" "GoogleBot"

##
# Google Special Crawlers (AdsBot, AdSense/Mediapartners, APIs-Google, Google-Safety)
#
GOOGLE_SPECIAL_STAGE="${STAGE_DIR}/google-special-crawlers.json"
download "${GOOGLE_SPECIAL_URL}" "${GOOGLE_SPECIAL_STAGE}" "Google Special Crawlers"
validate_json "${GOOGLE_SPECIAL_STAGE}" '.prefixes | length > 0' "Google Special Crawlers"
validate_asset prefixes "${GOOGLE_SPECIAL_STAGE}" "${ASSETS_DIR}/google-special-crawlers.json" "Google Special Crawlers"

##
# Google User-Triggered Fetchers (Gmail image proxy, Chrome prefetch proxy, Feedfetcher, etc.)
#
GOOGLE_USER_FETCHERS_STAGE="${STAGE_DIR}/google-user-fetchers.json"
download "${GOOGLE_USER_FETCHERS_URL}" "${GOOGLE_USER_FETCHERS_STAGE}" "Google User-Triggered Fetchers"
validate_json "${GOOGLE_USER_FETCHERS_STAGE}" '.prefixes | length > 0' "Google User-Triggered Fetchers"
validate_asset prefixes "${GOOGLE_USER_FETCHERS_STAGE}" "${ASSETS_DIR}/google-user-fetchers.json" "Google User-Triggered Fetchers"

##
# Bingbot
#
BINGBOT_STAGE="${STAGE_DIR}/bingbot-ips.json"
download "${BINGBOT_URL}" "${BINGBOT_STAGE}" "Bingbot"
validate_json "${BINGBOT_STAGE}" '.prefixes | length > 0' "Bingbot"
validate_asset prefixes "${BINGBOT_STAGE}" "${ASSETS_DIR}/bingbot-ips.json" "Bingbot"

##
# Applebot (Siri / Spotlight / Safari search suggestions)
#
APPLEBOT_STAGE="${STAGE_DIR}/applebot-ips.json"
download "${APPLEBOT_URL}" "${APPLEBOT_STAGE}" "Applebot"
validate_json "${APPLEBOT_STAGE}" '.prefixes | length > 0' "Applebot"
validate_asset prefixes "${APPLEBOT_STAGE}" "${ASSETS_DIR}/applebot-ips.json" "Applebot"

##
# GPTBot (OpenAI training crawler)
#
GPTBOT_STAGE="${STAGE_DIR}/gptbot-ips.json"
download "${GPTBOT_URL}" "${GPTBOT_STAGE}" "GPTBot"
validate_json "${GPTBOT_STAGE}" '.prefixes | length > 0' "GPTBot"
validate_asset prefixes "${GPTBOT_STAGE}" "${ASSETS_DIR}/gptbot-ips.json" "GPTBot"

##
# OAI-SearchBot (OpenAI search/indexing crawler)
#
OAI_SEARCHBOT_STAGE="${STAGE_DIR}/oai-searchbot-ips.json"
download "${OAI_SEARCHBOT_URL}" "${OAI_SEARCHBOT_STAGE}" "OAI-SearchBot"
validate_json "${OAI_SEARCHBOT_STAGE}" '.prefixes | length > 0' "OAI-SearchBot"
validate_asset prefixes "${OAI_SEARCHBOT_STAGE}" "${ASSETS_DIR}/oai-searchbot-ips.json" "OAI-SearchBot"

##
# ChatGPT-User (OpenAI user-triggered fetcher)
#
CHATGPT_USER_STAGE="${STAGE_DIR}/chatgpt-user-ips.json"
download "${CHATGPT_USER_URL}" "${CHATGPT_USER_STAGE}" "ChatGPT-User"
validate_json "${CHATGPT_USER_STAGE}" '.prefixes | length > 0' "ChatGPT-User"
validate_asset prefixes "${CHATGPT_USER_STAGE}" "${ASSETS_DIR}/chatgpt-user-ips.json" "ChatGPT-User"

##
# BunnyNet IPv4 (JSON array of addresses)
#
BUNNYNET_IP4_STAGE="${STAGE_DIR}/bunnynet-ip4s.json"
download "${BUNNYNET_IP4_URL}" "${BUNNYNET_IP4_STAGE}" "BunnyNet IPv4"
validate_json "${BUNNYNET_IP4_STAGE}" 'type == "array" and length > 0' "BunnyNet IPv4"
validate_asset addresses "${BUNNYNET_IP4_STAGE}" "${ASSETS_DIR}/bunnynet-ip4s.json" "BunnyNet IPv4"

##
# BunnyNet IPv6 (JSON array of addresses)
#
BUNNYNET_IP6_STAGE="${STAGE_DIR}/bunnynet-ip6s.json"
download "${BUNNYNET_IP6_URL}" "${BUNNYNET_IP6_STAGE}" "BunnyNet IPv6"
validate_json "${BUNNYNET_IP6_STAGE}" 'type == "array" and length > 0' "BunnyNet IPv6"
validate_asset addresses "${BUNNYNET_IP6_STAGE}" "${ASSETS_DIR}/bunnynet-ip6s.json" "BunnyNet IPv6"

##
# All downloads validated: diff each against the live asset and queue only what
# changed. Nothing in src/assets/ is written until publish_assets.
#
echo ""
echo "Comparing against bundled assets..."
plan_asset "${FB_STAGE_V4}" "${ASSETS_DIR}/facebookbot-ip4s.txt" lines routes
plan_asset "${FB_STAGE_V6}" "${ASSETS_DIR}/facebookbot-ip6s.txt" lines routes
plan_asset "${GOOGLEBOT_STAGE}" "${ASSETS_DIR}/googlebot-ips.json" prefixes prefixes
plan_asset "${GOOGLE_SPECIAL_STAGE}" "${ASSETS_DIR}/google-special-crawlers.json" prefixes prefixes
plan_asset "${GOOGLE_USER_FETCHERS_STAGE}" "${ASSETS_DIR}/google-user-fetchers.json" prefixes prefixes
plan_asset "${BINGBOT_STAGE}" "${ASSETS_DIR}/bingbot-ips.json" prefixes prefixes
plan_asset "${APPLEBOT_STAGE}" "${ASSETS_DIR}/applebot-ips.json" prefixes prefixes
plan_asset "${GPTBOT_STAGE}" "${ASSETS_DIR}/gptbot-ips.json" prefixes prefixes
plan_asset "${OAI_SEARCHBOT_STAGE}" "${ASSETS_DIR}/oai-searchbot-ips.json" prefixes prefixes
plan_asset "${CHATGPT_USER_STAGE}" "${ASSETS_DIR}/chatgpt-user-ips.json" prefixes prefixes
plan_asset "${BUNNYNET_IP4_STAGE}" "${ASSETS_DIR}/bunnynet-ip4s.json" array addresses
plan_asset "${BUNNYNET_IP6_STAGE}" "${ASSETS_DIR}/bunnynet-ip6s.json" array addresses

##
# Regenerate the checksums manifest from the (post-commit) live assets. The
# manifest is treated like any other tracked asset: we only rewrite it when its
# provider content actually differs, ignoring the lastUpdated timestamp so an
# unchanged run stays a no-op in git.
#
sha() { sha256sum "$1" | cut -d' ' -f1; }

# next_asset <live> -> the file that will be live after publishing
next_asset() { echo "${NEXT_ASSET[$1]:-$1}"; }

NEW_CHECKSUMS="${STAGE_DIR}/checksums.json"
CURRENT_DATE=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

cat >"${NEW_CHECKSUMS}" <<EOF
{
  "comment": "SHA-256 checksums for provider data sources. Updated by update-assets.sh",
  "providers": {
    "googlebot": {
      "url": "${GOOGLEBOT_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/googlebot-ips.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "google-special-crawlers": {
      "url": "${GOOGLE_SPECIAL_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/google-special-crawlers.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "google-user-fetchers": {
      "url": "${GOOGLE_USER_FETCHERS_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/google-user-fetchers.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "bingbot": {
      "url": "${BINGBOT_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/bingbot-ips.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "applebot": {
      "url": "${APPLEBOT_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/applebot-ips.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "gptbot": {
      "url": "${GPTBOT_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/gptbot-ips.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "oai-searchbot": {
      "url": "${OAI_SEARCHBOT_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/oai-searchbot-ips.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "chatgpt-user": {
      "url": "${CHATGPT_USER_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/chatgpt-user-ips.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "bunnynet-ipv4": {
      "url": "${BUNNYNET_IP4_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/bunnynet-ip4s.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "bunnynet-ipv6": {
      "url": "${BUNNYNET_IP6_URL}",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/bunnynet-ip6s.json")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "facebookbot-ipv4": {
      "url": "whois.radb.net -i origin AS32934 (IPv4 routes)",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/facebookbot-ip4s.txt")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "facebookbot-ipv6": {
      "url": "whois.radb.net -i origin AS32934 (IPv6 routes)",
      "sha256": "$(sha "$(next_asset "${ASSETS_DIR}/facebookbot-ip6s.txt")")",
      "comment": "Bundled asset - checksum verified on load"
    },
    "stripe-api": {
      "url": "https://stripe.com/files/ips/ips_api.json",
      "sha256": null,
      "comment": "Runtime verification - structure validation used instead (data changes frequently)"
    },
    "stripe-webhooks": {
      "url": "https://stripe.com/files/ips/ips_webhooks.json",
      "sha256": null,
      "comment": "Runtime verification - structure validation used instead (data changes frequently)"
    }
  },
  "lastUpdated": "${CURRENT_DATE}"
}
EOF

# Validate the manifest we just generated, then diff (ignoring lastUpdated).
validate_json "${NEW_CHECKSUMS}" '.providers | length > 0' "checksums.json"
if [ -f "${CHECKSUMS_FILE}" ] &&
  diff -q <(jq -S 'del(.lastUpdated)' "${NEW_CHECKSUMS}") \
    <(jq -S 'del(.lastUpdated)' "${CHECKSUMS_FILE}") >/dev/null 2>&1; then
  echo "  unchanged: checksums.json"
  UNCHANGED+=("checksums.json")
else
  NEXT_ASSET["${CHECKSUMS_FILE}"]="${NEW_CHECKSUMS}"
  PUBLISH_QUEUE+=("${CHECKSUMS_FILE}")
  echo "  UPDATED:   checksums.json"
  CHANGED+=("checksums.json")
fi

##
# Publish: copy every queued file beside its target and back up the live copy.
# A failure there leaves src/assets/ untouched. Then rename each into place;
# the EXIT trap restores the backups if this phase is interrupted.
#
publish_assets() {
  local live_path
  mkdir -p "${STAGE_DIR}/backup"
  for live_path in "${PUBLISH_QUEUE[@]}"; do
    if ! cp "${NEXT_ASSET[${live_path}]}" "${live_path}.next"; then
      echo "ERROR: Failed to write ${live_path}.next" >&2
      exit 1
    fi
    if [ -f "${live_path}" ] && ! cp -p "${live_path}" "${STAGE_DIR}/backup/$(basename "${live_path}")"; then
      echo "ERROR: Failed to back up ${live_path}" >&2
      exit 1
    fi
  done

  IS_PUBLISHING=1
  for live_path in "${PUBLISH_QUEUE[@]}"; do
    mv "${live_path}.next" "${live_path}"
  done
  IS_PUBLISHING=0
}

if [ ${#PUBLISH_QUEUE[@]} -gt 0 ]; then
  publish_assets
fi

##
# Summary + exit code
#
echo ""
echo "=== ASSET UPDATE SUMMARY ==="
if [ ${#CHANGED[@]} -eq 0 ]; then
  echo "No assets changed. (${#UNCHANGED[@]} checked)"
  echo "============================"
  exit 0
fi

echo "Changed (${#CHANGED[@]}):"
for item in "${CHANGED[@]}"; do
  echo "  - ${item}"
done
if [ ${#UNCHANGED[@]} -gt 0 ]; then
  echo "Unchanged (${#UNCHANGED[@]}): ${UNCHANGED[*]}"
fi
echo "============================"
echo ""
echo "Assets changed — review the diff, then patch-bump the version and add a"
echo "CHANGELOG entry naming the changed assets (see docs/regular-maintenance.md)."
exit 10
