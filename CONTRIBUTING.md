# Public contributions

Use a public alias and the noreply address shown in [GitHub email settings](https://github.com/settings/emails).
Check both author and committer, including when reusing someone else's commit.
Keep personal names, contact details, local logins and absolute home paths out
of files, messages, branch names and tags. Use relative paths and synthetic
examples such as `person@example.invalid`. Review logs, screenshots, archives,
IDE state and build outputs before sharing them.

## Install local checks

Git does not install hooks when cloning. From the repository root, use Git 2.40+
and Python 3.9+ (on Windows, use `py -3` in place of `python3`).
Review [.githooks/privacy.py](.githooks/privacy.py) before installing.

Replace the two placeholders before running these commands:

```sh
git config --local user.name "PUBLIC_ALIAS"
git config --local user.email "YOUR_GITHUB_NOREPLY_ADDRESS"
python3 -I .githooks/privacy.py install
```

The installer copies a reviewed snapshot into the common Git hooks directory.
It covers linked worktrees and refuses to replace different hooks or a custom
`core.hooksPath`. Review changes before updating installed copies of `privacy.py`
and the four launchers.

- `pre-commit` and `pre-merge-commit` check identities, staged paths and added text.
- `commit-msg` checks the message. `pre-push` rechecks outgoing commits, destination
  refs and annotated tags, including changes introduced and later reverted.
  Fetch first so new branches can use the remote-tracking history as a baseline.

These are local checks, not a server policy. They require GitHub noreply metadata
and flag common personal mail services, home paths and some locally configured
identifiers. They cannot recognize every name, inspect binary content, undo past
publication or protect pushes from clients that skip hooks. On a rejection,
fix the cause before publishing. Report privacy concerns privately without
quoting the personal data in a public issue.
