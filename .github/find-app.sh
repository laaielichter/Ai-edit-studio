#!/usr/bin/env bash
# Prints the id of the newest artifact with this name, or nothing. Only from runs of this repository itself: a pull request
# from a fork can upload an artifact with any name, and that must never become a download. Needs GH_TOKEN.
set -euo pipefail
gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=$1&per_page=100" --jq \
  '[.artifacts[] | select((.expired | not) and .workflow_run.head_repository_id == .workflow_run.repository_id)] | max_by(.created_at) | .id // empty'
