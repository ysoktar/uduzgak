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
| `import/consistent-type-specifier-style` | 250 | Enabled |
| `import/no-namespace` | 50 | Enabled |
| `oxc/no-accumulating-spread` | 7 | Enabled |
| `quality/no-array-filter-map` | 8 | Enabled |
| `quality/no-chained-type-assertions` | 37 | Enabled |
| `quality/no-conditional-empty-object-spread` | 15 | Enabled |
| `quality/no-known-value-widening` | 11 | Enabled |
| `quality/no-reflect-get` | 1 | Enabled |
| `quality/no-unknown-returns` | 8 | Temporary exception |
| `quality/no-unsafe-dictionary-type` | 11 | Temporary exception |
| `react-hooks/exhaustive-deps` | 1 | Enabled |
| `typescript/array-type` | 385 | Enabled |
| `typescript/no-misused-promises` | 3 | Enabled |
| `typescript/no-non-null-assertion` | 39 | Enabled |
| `typescript/no-unnecessary-type-assertion` | 256 | Enabled |
| `typescript/no-unsafe-assignment` | 2 | Enabled |
| `typescript/no-unsafe-call` | 1 | Enabled |
| `typescript/no-unsafe-return` | 1 | Enabled |
| `typescript/no-unsafe-type-assertion` | 324 | Temporary exception |
| `typescript/unbound-method` | 36 | Enabled |
| `unicorn/catch-error-name` | 46 | Enabled |
| `unicorn/consistent-function-scoping` | 10 | Enabled |
| `unicorn/numeric-separators-style` | 19 | Enabled |
| `unicorn/prefer-native-coercion-functions` | 1 | Enabled |
| `unicorn/prefer-string-replace-all` | 1 | Enabled |
| `unicorn/prefer-structured-clone` | 1 | Enabled |

28 of the 32 originally failing rules are enabled. The other 4 are temporary exceptions, not evidence of compliance. Prioritize replacing unchecked runtime casts at persisted and remote input boundaries, then mechanical style rules. The original counts are not current diagnostic counts.

The remaining exceptions cover real runtime checks (DOM and binary values), untrusted storage/transport data at the validation boundary, and unchecked assertions. Do not remove executable validation just to satisfy style rules.
