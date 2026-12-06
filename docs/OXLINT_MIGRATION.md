# Cloudflare Oxlint migration

The original lint command passed. The initial preset scan found 1,784 diagnostics across 32 rules. Temporary exceptions keep the baseline green while rules are reintroduced separately. Mechanical test changes are permitted; preserve the assertions and behavioral coverage. TypeScript build remains a separate required check.

| Rule | Initial diagnostics | Current status |
| --- | ---: | --- |
| `@nkzw/no-instanceof` | 11 | Temporary exception |
| `curly` | 236 | Enabled |
| `no-promise-executor-return` | 10 | Enabled |
| `no-useless-assignment` | 1 | Enabled |
| `prefer-object-has-own` | 1 | Enabled |
| `preserve-caught-error` | 1 | Enabled |
| `import/consistent-type-specifier-style` | 250 | Temporary exception |
| `import/no-namespace` | 50 | Temporary exception |
| `oxc/no-accumulating-spread` | 7 | Temporary exception |
| `quality/no-array-filter-map` | 8 | Temporary exception |
| `quality/no-chained-type-assertions` | 37 | Temporary exception |
| `quality/no-conditional-empty-object-spread` | 15 | Temporary exception |
| `quality/no-known-value-widening` | 11 | Temporary exception |
| `quality/no-reflect-get` | 1 | Temporary exception |
| `quality/no-unknown-returns` | 8 | Temporary exception |
| `quality/no-unsafe-dictionary-type` | 11 | Temporary exception |
| `react-hooks/exhaustive-deps` | 1 | Enabled |
| `typescript/array-type` | 385 | Temporary exception |
| `typescript/no-misused-promises` | 3 | Temporary exception |
| `typescript/no-non-null-assertion` | 39 | Temporary exception |
| `typescript/no-unnecessary-type-assertion` | 256 | Temporary exception |
| `typescript/no-unsafe-assignment` | 2 | Temporary exception |
| `typescript/no-unsafe-call` | 1 | Temporary exception |
| `typescript/no-unsafe-return` | 1 | Temporary exception |
| `typescript/no-unsafe-type-assertion` | 324 | Temporary exception |
| `typescript/unbound-method` | 36 | Temporary exception |
| `unicorn/catch-error-name` | 46 | Enabled |
| `unicorn/consistent-function-scoping` | 10 | Temporary exception |
| `unicorn/numeric-separators-style` | 19 | Enabled |
| `unicorn/prefer-native-coercion-functions` | 1 | Enabled |
| `unicorn/prefer-string-replace-all` | 1 | Enabled |
| `unicorn/prefer-structured-clone` | 1 | Enabled |

11 of the 32 originally failing rules are enabled. The other 21 are temporary exceptions, not evidence of compliance. Prioritize replacing unchecked runtime casts at persisted and remote input boundaries, then command proxy typing, then mechanical style rules. The original counts are not current diagnostic counts.
