# Branches and GitHub rules

## How work moves

| Branch            | What it is           | Gets changes from                         | Deploys to            |
| ----------------- | -------------------- | ----------------------------------------- | --------------------- |
| `main`            | Production           | Pull requests from `dev` only             | `app.levuche.com`     |
| `dev`             | Staging, for testing | Approved pull requests from work branches | `app-dev.levuche.com` |
| `type/short-name` | One feature or fix   | Commits, from a person or a task          | Nothing               |

1. **Start a branch** from `dev`, named `type/short-name` in lower case:
   `feature/`, `fix/`, `hotfix/`, `chore/`, `docs/` or `ci/`, for example
   `feature/page-editor` or `fix/sign-in`.
   (`git switch -c feature/page-editor origin/dev`)
2. **Open a pull request into `dev`.** CI runs on it, and a comment on it
   gives the pull request's own preview link
   (`https://pr-<number>-levuche-app-dev.<subdomain>.workers.dev`).
3. **A developer or tester tries the preview link, then reviews and
   approves it.** GitHub never lets the
   author approve their own pull request, so the approval comes from someone
   else. Pull requests opened by tasks are authored by the account the task
   pushes with, so approve those from a different account.
4. **Squash and merge** once it's approved and CI is green. The push to `dev`
   deploys `app-dev.levuche.com` for testing.
5. **Release:** open a pull request from `dev` into `main`. When CI is green,
   **merge** it (a merge commit, not squash, so `dev` and `main` stay in
   step). The push to `main` deploys `app.levuche.com`.

The required check **Branch rules** fails a pull request into `dev` from a
branch not named `type/short-name`, and a pull request into `main` from any
branch other than `dev`.

## What runs first

GitHub runs 20 jobs at once for all the Levuche repositories together (its
Free plan) and has no priority setting: jobs start roughly in the order they
came. So in this repository the work branches' long jobs wait in short lines
of their own, and main and dev don't:

| Order | What                          | Long jobs at once                                    |
| ----- | ----------------------------- | ---------------------------------------------------- |
| 1     | Merged into `main`            | All of its jobs, never in a line                     |
| 2     | Pull request into `main`      | All of its jobs, never in a line                     |
| 3     | Merged into `dev`             | All of its jobs, never in a line                     |
| 4     | Pull request into `dev`       | 14 for all of them together, plus 2 preview links    |
| 5     | Draft pull request into `dev` | 2 for all of them together; previews wait with row 4 |

- Rows 1 to 3 start as soon as a machine is free. Between themselves they go
  in the order they came; GitHub can't put one before another.
- A pull request into another work branch runs only GitHub's quick checks, as
  before, until its work reaches `dev`. One exception: the parent
  branch of the first selling release's last parts,
  `feature/selling-release-1-last`. They get the full CI, because they are merged into it one by one.
- Nothing is skipped. A pull request runs the same checks as before, and they
  must pass before a merge. When many are open, the last ones wait longer.
- A pull request joins the draft or the ready line when a push starts its
  checks. Marked ready while its checks still wait, it stays where it is until
  the next push.
- A line holds 100 waiting jobs. Past that, GitHub cancels the newest: re-run
  it.

The lines are the `concurrency` of the long jobs in `ci.yml` and `preview.yml`.
Give a new long job there one too, and keep `front-` names unique to the run
and the job, so main and dev never wait behind anything.

## GitHub rules

Two rulesets, under **Settings** > **Rules** > **Rulesets**:

| Rule                         | `dev`                                                              | `main`                                                             |
| ---------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Changes only by pull request | Yes                                                                | Yes                                                                |
| Required approvals           | 1                                                                  | 0 (the changes were approved into `dev`)                           |
| Dismiss approvals on push    | Yes                                                                | Yes                                                                |
| Merge method                 | Squash                                                             | Merge commit                                                       |
| Required checks              | Check and build, End-to-end tests, dependency-review, Branch rules | Check and build, End-to-end tests, dependency-review, Branch rules |
| Linear history               | Yes                                                                | No (merge commits from `dev`)                                      |
| Signed commits               | Yes (GitHub signs squash merges)                                   | Yes (GitHub signs merge commits)                                   |
| Block force pushes, deletion | Yes                                                                | Yes                                                                |
| Who can bypass               | Org admins, through a pull request only                            | Org admins, through a pull request only                            |

## Settings that can't be set from the repo files

- **Default branch:** `dev` (**Settings** > **General**), so new pull
  requests target it.
- **Environments:** in **Settings** > **Environments**, set `development` to
  deploy only from `dev` and `production` only from `main` (**Deployment
  branches and tags** > **Selected branches and tags**).
