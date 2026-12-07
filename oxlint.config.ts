import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...(cloudflare.ignorePatterns ?? []), 'dist/**'],
  // Legacy malformed-input and fixture assertions remain only in test files.
  overrides: [
    {
      files: ['**/*.test.ts', '**/*.test.tsx'],
      rules: { 'typescript/no-unsafe-type-assertion': 'off' },
    },
  ],
})
