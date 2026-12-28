# Greptile PR Review Setup

This repository stores its Greptile configuration in `.greptile/`, which takes precedence over legacy `greptile.json`. Dashboard settings apply only when the repo files omit a value. Greptile reads configuration from the PR source branch, and no tokens or Greptile secrets belong in git.

## Committed Configuration

- `.greptile/config.json` — Balanced strictness (`2`), `logic`/`syntax`/`style` comments, `autoReview` on `open` and `push`, drafts skipped, confidence score and status check enabled, `shouldUpdateDescription: false` (posts summaries as PR comments instead of editing the PR description), and generated/binary paths ignored (`ignorePatterns` uses a newline-separated string per Greptile's schema).
- `.greptile/rules.md` — Project-specific rules for layout sync, character/asset contracts, the 10 MB GLB budget, security hygiene, Blender `bpy` scripts, read-only test hooks, and verification isolation.
- `.greptile/files.json` — Context files Greptile reads during reviews (`AGENTS.md`, `README.md`, `docs/DESIGN.md`, `docs/SECURITY.md`, plus `game/public/bar_layout.json` and `game/scripts/verify.mjs` scoped to `game/**` and `blender/**`).

## One-Time Account & Dashboard Steps

1. Sign in to the [Greptile dashboard](https://app.greptile.com/) and open **Code Providers**.
2. Click **Connect** or **Add Provider**, then select **GitHub Cloud**.
3. On GitHub, install **Greptile Apps** (`greptile-apps`) on the `grold` account (or update the existing installation) and grant access to `grold/batumi-bar-game` (either **Only select repositories** → `batumi-bar-game`, or **All repositories**). Click **Install** / **Update access**.
4. Back in the Greptile dashboard, select `grold` and click **Link**.
5. Open the repository list in the Greptile dashboard and explicitly **enable** `grold/batumi-bar-game` for code reviews (linking the account alone does not enable individual repositories).

## Smoke-Test After Enabling

1. Open a small non-draft PR targeting `master` (for example, a targeted docs or config tweak).
2. Confirm Greptile automatically posts a review comment (without editing the PR description) with a summary, findings (if any), confidence score, and status check.
3. Push an additional commit to the same PR branch and confirm a follow-up review runs (`autoReview: ["open", "push"]`).
4. Confirm draft PRs do not trigger an automatic review (`triggerOnDrafts: false`).
5. Confirm ignored paths (`game/dist/**`, `game/node_modules/**`, `**/*.glb`, `**/*.blend`, `docs/screenshots/**`, `.playwright-cli/**`) are skipped and changes violating `.greptile/rules.md` are flagged.

## Updating Rules

- Edit `.greptile/config.json`, `.greptile/rules.md`, or `.greptile/files.json` via PRs rather than drifting in dashboard-only overrides.
- Validate JSON files before committing:
  ```bash
  python3 -m json.tool .greptile/config.json > /dev/null
  python3 -m json.tool .greptile/files.json > /dev/null
  ```
