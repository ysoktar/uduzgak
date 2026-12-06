import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...(cloudflare.ignorePatterns ?? []), 'dist/**'],
  // Legacy violations are tracked in docs/OXLINT_MIGRATION.md.
  // Re-enable one rule at a time, preserving behavioral coverage.
  rules: {
    '@nkzw/no-instanceof': 'off',
    'curly': 'off',
    'import/consistent-type-specifier-style': 'off',
    'import/no-namespace': 'off',
    'no-promise-executor-return': 'off',
    'no-useless-assignment': 'off',
    'oxc/no-accumulating-spread': 'off',
    'prefer-object-has-own': 'off',
    'preserve-caught-error': 'off',
    'quality/no-array-filter-map': 'off',
    'quality/no-chained-type-assertions': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'quality/no-known-value-widening': 'off',
    'quality/no-reflect-get': 'off',
    'quality/no-unknown-returns': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
    'react-hooks/exhaustive-deps': 'off',
    'typescript/array-type': 'off',
    'typescript/no-misused-promises': 'off',
    'typescript/no-non-null-assertion': 'off',
    'typescript/no-unnecessary-type-assertion': 'off',
    'typescript/no-unsafe-assignment': 'off',
    'typescript/no-unsafe-call': 'off',
    'typescript/no-unsafe-return': 'off',
    'typescript/no-unsafe-type-assertion': 'off',
    'typescript/unbound-method': 'off',
    'unicorn/catch-error-name': 'off',
    'unicorn/consistent-function-scoping': 'off',
    'unicorn/numeric-separators-style': 'off',
    'unicorn/prefer-native-coercion-functions': 'off',
    'unicorn/prefer-string-replace-all': 'off',
    'unicorn/prefer-structured-clone': 'off'
  },
})
