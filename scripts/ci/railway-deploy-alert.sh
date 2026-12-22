#!/usr/bin/env bash
set -euo pipefail

# Turns one Railway commit status into issue state (#421): one open issue per
# failing service, commented on repeats, closed when a deploy succeeds. Railway
# reports a failed cron run through the same status, with no way to tell it apart.
# Env: CONTEXT STATE DESCRIPTION SHA MESSAGE TARGET_URL GH_TOKEN; optional REPO, GITHUB_RUN_ID.

case "$CONTEXT" in
  "kavtsya - "*) ;;
  *) exit 0 ;;
esac

title="Railway failure: ${CONTEXT#kavtsya - }"
repo_args=()
[ -n "${REPO:-}" ] && repo_args=(--repo "$REPO")

number=$(gh issue list "${repo_args[@]}" --label railway-deploy --state open --limit 200 \
  --json number,title | jq -r --arg t "$title" '[.[] | select(.title == $t)][0].number // empty')

body=$(mktemp)
trap 'rm -f "$body"' EXIT

case "$STATE" in
  failure | error)
    {
      echo "**${DESCRIPTION:-Deployment failed}**"
      echo
      if [[ "${DESCRIPTION:-}" == Skipped* ]]; then
        echo "Railway never started this deploy, so production still runs the previous version. The check that failed may be unrelated to the code. If \`ci\` passed on this commit, redeploy it: [docs/deploy.md](https://github.com/${REPO:-git-sparrow/kavtsya}/blob/main/docs/deploy.md#a-skipped-deploy)."
        echo
      fi
      echo "Commit \`${SHA:0:7}\`: ${MESSAGE%%$'\n'*}"
      echo
      echo "[Railway deployment]($TARGET_URL)"
      if [[ "${DESCRIPTION:-}" != Skipped* ]]; then
        echo
        echo "For a cron service this can also be a failed run of a version that did deploy. Check the time of the failure against its schedule."
        echo
        echo "Railway keeps build logs for only 7 days on the current plan, so read them now."
      fi
      if [ -n "${GITHUB_RUN_ID:-}" ] && [ -n "${GITHUB_REPOSITORY:-}" ]; then
        echo
        echo "_Posted by [railway-deploy-alert](https://github.com/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID)._"
      fi
    } >"$body"
    if [ -n "$number" ]; then
      gh issue comment "$number" "${repo_args[@]}" --body-file "$body"
    else
      gh issue create "${repo_args[@]}" --title "$title" --label railway-deploy --body-file "$body"
    fi
    ;;
  success)
    # Railway also reports success when a commit touches none of the service's files.
    [[ "${DESCRIPTION:-}" == "No deployment needed"* ]] && exit 0
    if [ -n "$number" ]; then
      echo "Recovered at \`${SHA:0:7}\`." >"$body"
      gh issue comment "$number" "${repo_args[@]}" --body-file "$body"
      gh issue close "$number" "${repo_args[@]}"
    fi
    ;;
esac
