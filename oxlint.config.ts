import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...(cloudflare.ignorePatterns ?? []), 'dist/**'],
  // Legacy violations are tracked in docs/OXLINT_MIGRATION.md.
  // Re-enable one rule at a time, preserving behavioral coverage.
  rules: {
    'typescript/no-unnecessary-type-assertion': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'quality/no-known-value-widening': 'off',
    'unicorn/consistent-function-scoping': 'off',
    'typescript/no-misused-promises': 'off',
    '@nkzw/no-instanceof': 'off',
    'import/no-namespace': 'off',
    'quality/no-chained-type-assertions': 'off',
    'quality/no-unknown-returns': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
    'typescript/no-non-null-assertion': 'off',
    'typescript/no-unsafe-type-assertion': 'off',
    'typescript/unbound-method': 'off',
  },
})
