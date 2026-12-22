# Issue tracker: GitHub

Issues and PRDs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Write the issue as behaviour**: the problem, the intended behaviour and the acceptance criteria. State observable behaviour in the criteria and leave the test seam to the implementer. An issue that proposes infrastructure (a workflow, a script, a service) also names the **lightest option** it considered, starting with what `.github/workflows/` and the existing skills already do, and why that falls short. #342 prescribed a CI pipeline, and #344 built ~1000 lines of it, where the existing `@claude` workflow and an on-demand skill fit.
- **Read an issue**: `gh issue view <n> --json title,body,labels,comments,author` (checked against #221 with gh 2.106.1 on 2026-12-22).
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

Implemented work closes through a merged PR whose body says `Closes #<number>`;
never close an issue directly for code or docs that have not merged. Direct
`gh issue close` is for triage outcomes (duplicate, `wontfix`, out of scope).

## Before dispatching an issue

Check that `main` doesn't already meet it. A fix merged without `Closes #N`
leaves its issue open: #327 fixed #401 five days after it was filed, and an
agent later spent a run finding that out. Each of these finds #327 for #401
(checked 2026-12-02):

```sh
gh pr list --state merged --search "<number> OR <key term>"
git log origin/main --oneline -i --grep '<key term>'
git log origin/main --oneline -S '<identifier the fix adds or removes>'
```

If `main` meets the issue, close it with a comment naming the commit.

Infer the repo from `git remote -v` — `gh` does this automatically when run inside a clone.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Use the **Read an issue** command above.
