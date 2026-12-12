#!/usr/bin/env bash
# Apply the branch protection rules from .github/branch-protection.json.
# Requires: gh authenticated with admin rights and the `main` branch pushed.
set -euo pipefail

repo="${1:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}"

echo "Applying branch protection to ${repo}:main"
gh api -X PUT "repos/${repo}/branches/main/protection" \
  --input .github/branch-protection.json

echo "Done. Verify with:"
echo "  gh api repos/${repo}/branches/main/protection"
