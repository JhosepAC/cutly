export default {
  "*.{ts,tsx,js,jsx,mjs,cjs,json,css,yml,yaml,md}": ["prettier --write"],
  "apps/web/**/*.{ts,tsx}": ["pnpm --filter @cutly/web exec eslint --fix --max-warnings=0"],
  "services/ai/**/*.py": [
    "uv run --directory services/ai ruff check --fix",
    "uv run --directory services/ai ruff format",
  ],
};
