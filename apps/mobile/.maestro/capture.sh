#!/usr/bin/env bash
# Capture the docs/flows screenshot gallery by replaying the Maestro role flows
# against a running dev build + seeded demo world. Every flow runs once per
# system theme; the error-state flows run again at the largest accessibility
# text size. Screenshots land in docs/flows/shots/<platform>/<pass>/<role>/,
# where <pass> is light, dark, light-large-text or dark-large-text.
#
# Usage:
#   APP_ID=<bundle-id> ./capture.sh          # customer + owner flows
#   APP_ID=<bundle-id> CAPTURE_SCANNER=1 ./capture.sh   # + scanner (needs an active shift)
#   THEMES=light LARGE_TEXT=0 ./capture.sh   # one pass, no large-text pass (CI)
#   KEEP_GOING=1 ./capture.sh                # run every flow past a failure, fail at the end
#
# Prereqs (see docs/flows/README.md):
#   - Maestro installed:  curl -Ls https://get.maestro.mobile.dev | bash
#   - Stack up + seeded:  pnpm db:up && pnpm db:seed-demo && pnpm dev:api && pnpm dev:mobile
#   - A dev build of the app installed on the booted simulator.
set -euo pipefail

# Maestro installs to ~/.maestro/bin; make it resolvable even from a shell that
# hasn't sourced the user's profile (CI, non-interactive runners). Appended, not
# prepended: a maestro the caller already put on PATH (CI, a pinned side
# install) must win over whatever the default install dir happens to hold.
export PATH="$PATH:$HOME/.maestro/bin"

# Opt out of Maestro's anonymous analytics for every capture run.
export MAESTRO_CLI_NO_ANALYTICS=1

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"

THEMES="${THEMES:-light dark}"
LARGE_TEXT="${LARGE_TEXT:-1}"
CAPTURE_SCANNER="${CAPTURE_SCANNER:-0}"
KEEP_GOING="${KEEP_GOING:-0}"

read -r -a themes <<< "$THEMES"
read -r -a flow_filter <<< "${FLOWS:-}"
read -r -a pass_filter <<< "${PASSES:-}"
selected=()
valid_flows=""
valid_passes=""
plan() { # <pass> <flow>
  local pass="$1" flow="$2" number="${2%%-*}"
  [[ " $valid_flows " == *" $number "* ]] || valid_flows="${valid_flows:+$valid_flows }$number"
  [[ " $valid_passes " == *" $pass "* ]] || valid_passes="${valid_passes:+$valid_passes }$pass"
  if [[ ( ! ${FLOWS+x} || " ${flow_filter[*]:-} " == *" $number "* ) &&
        ( ! ${PASSES+x} || " ${pass_filter[*]:-} " == *" $pass "* ) ]]; then
    selected+=("$pass:$flow")
  fi
}

unique_themes=""
for theme in ${themes[@]+"${themes[@]}"}; do
  case "$theme" in
    light|dark) ;;
    *) echo "✗ Invalid theme '$theme'. Valid THEMES: light dark" >&2; exit 1 ;;
  esac
  [[ " $unique_themes " == *" $theme "* ]] && continue
  unique_themes="${unique_themes:+$unique_themes }$theme"
  for flow in 10-customer-signup.yaml 20-customer-core.yaml 30-owner.yaml \
              40-owner-onboarding.yaml 60-errors-sign-in.yaml 61-errors-onboarding.yaml 62-errors-owner.yaml; do
    plan "$theme" "$flow"
  done
done
read -r -a themes <<< "$unique_themes"
if [[ "$LARGE_TEXT" == "1" ]]; then
  for theme in ${themes[@]+"${themes[@]}"}; do
    for flow in 60-errors-sign-in.yaml 61-errors-onboarding.yaml 62-errors-owner.yaml; do
      plan "$theme-large-text" "$flow"
    done
  done
fi
if [[ "$CAPTURE_SCANNER" == "1" ]]; then
  for theme in ${themes[@]+"${themes[@]}"}; do plan "$theme" 50-scanner.yaml; done
fi
if (( ${#selected[@]} == 0 )); then
  echo "✗ FLOWS and PASSES select no captures. Valid FLOWS: ${valid_flows:-none}; valid PASSES: ${valid_passes:-none}" >&2
  exit 1
fi

# The flows are proven against ONE Maestro release, and that release lives in
# ./maestro-version — CI installs from the same file (#246). Refuse to run on
# anything else: driver defaults (launch permissions, Unicode input, what errors
# are surfaced) differ between releases, so a mismatch is a different test.
MAESTRO_EXPECTED="$(tr -d '[:space:]' < "$HERE/maestro-version")"
MAESTRO_ACTUAL="$(maestro --version 2>/dev/null | tail -n1 | tr -d '[:space:]' || true)"
if [[ "$MAESTRO_ACTUAL" != "$MAESTRO_EXPECTED" ]]; then
  echo "✗ Maestro $MAESTRO_EXPECTED required (apps/mobile/.maestro/maestro-version), found '${MAESTRO_ACTUAL:-none}' at $(command -v maestro || echo 'no maestro on PATH')" >&2
  echo "  Install it: curl -Ls https://get.maestro.mobile.dev | MAESTRO_VERSION=$MAESTRO_EXPECTED bash" >&2
  exit 1
fi

APP_ID="${APP_ID:-com.kavtsya.app}"                        # standalone dev build (app.json bundleIdentifier)
DEV_SIGN_IN_CODE="${DEV_SIGN_IN_CODE:?Set the same eight-digit DEV_SIGN_IN_CODE as the local API}"
SHOTS="${SHOTS:-$REPO/docs/flows/shots}"

# Every run's Maestro artifacts (commands.json, logs, failure screenshots + view
# hierarchy) go to one directory per flow under ARTIFACTS — the thing to read, or
# for CI to upload, when a flow fails. Defaults to a fresh temp dir.
ARTIFACTS="${ARTIFACTS:-$(mktemp -d "${TMPDIR:-/tmp}/kavtsya-maestro.XXXXXX")}"

# Maestro 2.7+ writes every `takeScreenshot` INSIDE the flow's artifact dir, even
# an absolute path (verified 2.7.0, #246). So the flows get a relative marker
# ("gallery") as ${SHOTS}, and run() copies what lands under it into the real
# gallery directory afterwards.
# The error lens's wrong guess must differ from the code the API accepts.
WRONG_CODE="$([[ "$DEV_SIGN_IN_CODE" == 00000000 ]] && echo 11111111 || echo 00000000)"
COMMON_ENV=(--env "APP_ID=$APP_ID" --env "DEV_SIGN_IN_CODE=$DEV_SIGN_IN_CODE"
            --env "WRONG_CODE=$WRONG_CODE" --env "SHOTS=gallery")

# Maestro types through whatever keyboard iOS last had up; pin it to en_US first.
# A nicety, not the job: no simulator (or an Android MAESTRO_DEVICE) must neither
# abort the capture nor print an error.
"$REPO/scripts/sim-pin-keyboard.sh" ${MAESTRO_DEVICE:-} >/dev/null 2>&1 || true

# An adb-attached device is Android; anything else is the booted iOS simulator.
if [[ -n "${MAESTRO_DEVICE:-}" ]]; then
  adb devices 2>/dev/null | grep -q "^$MAESTRO_DEVICE[[:space:]]" && PLATFORM=android || PLATFORM=ios
else
  [[ "$(adb get-state 2>/dev/null)" == device ]] && PLATFORM=android || PLATFORM=ios
fi

# The app follows the system theme by default, and a flow's launchApp starts it
# fresh, so each pass sets the device's appearance and text size before its flows.
appearance() { # <light|dark> <default|largest>
  if [[ "$PLATFORM" == android ]]; then
    local adb=(adb ${MAESTRO_DEVICE:+-s "$MAESTRO_DEVICE"} shell)
    "${adb[@]}" cmd uimode night "$([[ $1 == dark ]] && echo yes || echo no)" >/dev/null
    "${adb[@]}" settings put system font_scale "$([[ $2 == largest ]] && echo 2.0 || echo 1.0)"
  else
    local udid="${MAESTRO_DEVICE:-booted}"
    xcrun simctl ui "$udid" appearance "$1"
    xcrun simctl ui "$udid" content_size \
      "$([[ $2 == largest ]] && echo accessibility-extra-extra-extra-large || echo large)"
  fi
}
trap 'appearance light default || true' EXIT

# With more than one simulator/emulator attached, Maestro cannot pick one on its
# own — MAESTRO_DEVICE (a UDID or adb serial) names the target explicitly.
run() { # <pass> <flow>
  local pass="$1" flow="$2"
  local out="$ARTIFACTS/$pass/${flow%.yaml}"
  echo "▶ $pass: $flow"
  if ! maestro ${MAESTRO_DEVICE:+--device "$MAESTRO_DEVICE"} test "$HERE/$flow" \
       --test-output-dir "$out" "${COMMON_ENV[@]}" \
       --env "RUN_TAG=$RUN_ID-$pass"; then
    echo "✗ $pass: $flow failed — artifacts: $out" >&2
    node "$REPO/scripts/e2e/failed-steps.mjs" "$out" || true
    return 1
  fi
  # 2.7.0 nests the flow's artifacts as <out>/<timestamp>/<flow>/ despite its
  # --help saying "directly into it" — so locate the gallery folder, don't assume.
  local gallery
  gallery="$(find "$out" -type d -path '*/takeScreenshot/gallery' | sort | tail -n1)"
  [[ -n "$gallery" ]] || { echo "✗ $pass: $flow: no gallery screenshots under $out" >&2; return 1; }
  mkdir -p "$SHOTS/$PLATFORM/$pass"
  cp -R "$gallery/." "$SHOTS/$PLATFORM/$pass/"
}

# A before-and-after gallery needs every flow's screenshots even when one flow
# fails, so KEEP_GOING=1 records the failure and moves on; the run still fails.
FAILED=()
capture() { # <pass> <flow>
  run "$1" "$2" && return
  [[ "$KEEP_GOING" == "1" ]] || exit 1
  FAILED+=("$1: $2")
}

# Flows build fresh sign-up addresses from RUN_TAG.
RUN_ID="$(date +%s)"

# Reset the demo code budget and end any lingering Зміна before the first flow.
pnpm --filter @kavtsya/api exec tsx scripts/reset-demo-sign-in-attempts.ts
pnpm --filter @kavtsya/api demo-shift end

previous_pass=""
for entry in "${selected[@]}"; do
  pass="${entry%%:*}"
  flow="${entry#*:}"
  if [[ "$pass" != "$previous_pass" ]]; then
    case "$pass" in
      *-large-text) appearance "${pass%-large-text}" largest ;;
      *) appearance "$pass" default ;;
    esac
    previous_pass="$pass"
  fi

  if [[ "$flow" == "50-scanner.yaml" ]]; then
    echo "▶ granting active Зміна for barista@kavtsya.test"
    pnpm --filter @kavtsya/api demo-shift start
  fi
  if [[ "$flow" == "60-errors-sign-in.yaml" ]]; then
    for budget in "send errors.hourly" "guess errors.locked"; do
      pnpm --filter @kavtsya/api exec tsx scripts/exhaust-demo-sign-in-attempts.ts \
        "${budget% *}" "${budget#* }+$RUN_ID-$pass@kavtsya.test"
    done
  fi
  capture "$pass" "$flow"
  if [[ "$flow" == "50-scanner.yaml" ]]; then
    # The kiosk has no sign-out until the Зміна ends.
    pnpm --filter @kavtsya/api demo-shift end
    maestro ${MAESTRO_DEVICE:+--device "$MAESTRO_DEVICE"} test "$HERE/subflows/reset-to-signed-out.yaml" \
      --test-output-dir "$ARTIFACTS/$pass/50-scanner-sign-out" "${COMMON_ENV[@]}"
  fi
done
if [[ "$CAPTURE_SCANNER" != "1" ]]; then
  echo "⏭  Skipping scanner flow (set CAPTURE_SCANNER=1 to grant a Зміна + capture the kiosk)"
fi

if (( ${#FAILED[@]} )); then
  printf '✗ failed: %s\n' "${FAILED[@]}" >&2
  echo "  Gallery partly captured → $SHOTS (Maestro artifacts: $ARTIFACTS)" >&2
  exit 1
fi
echo "✓ Gallery captured → $SHOTS (Maestro artifacts: $ARTIFACTS)"
