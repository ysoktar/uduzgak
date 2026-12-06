# Cloudflare Oxlint migration

The original lint command passed. The initial preset scan found 1,784 diagnostics across 32 rules. Temporary exceptions keep the baseline green while rules are reintroduced separately. Mechanical test changes are permitted; preserve the assertions and behavioral coverage. TypeScript build remains a separate required check.

| Rule | Initial diagnostics |
| --- | ---: |
| `@nkzw/no-instanceof` | 11 |
| `curly` | 236 |
| `no-promise-executor-return` | 10 |
| `no-useless-assignment` | 1 |
| `prefer-object-has-own` | 1 |
| `preserve-caught-error` | 1 |
| `import/consistent-type-specifier-style` | 250 |
| `import/no-namespace` | 50 |
| `oxc/no-accumulating-spread` | 7 |
| `quality/no-array-filter-map` | 8 |
| `quality/no-chained-type-assertions` | 37 |
| `quality/no-conditional-empty-object-spread` | 15 |
| `quality/no-known-value-widening` | 11 |
| `quality/no-reflect-get` | 1 |
| `quality/no-unknown-returns` | 8 |
| `quality/no-unsafe-dictionary-type` | 11 |
| `react-hooks/exhaustive-deps` | 1 |
| `typescript/array-type` | 385 |
| `typescript/no-misused-promises` | 3 |
| `typescript/no-non-null-assertion` | 39 |
| `typescript/no-unnecessary-type-assertion` | 256 |
| `typescript/no-unsafe-assignment` | 2 |
| `typescript/no-unsafe-call` | 1 |
| `typescript/no-unsafe-return` | 1 |
| `typescript/no-unsafe-type-assertion` | 324 |
| `typescript/unbound-method` | 36 |
| `unicorn/catch-error-name` | 46 |
| `unicorn/consistent-function-scoping` | 10 |
| `unicorn/numeric-separators-style` | 19 |
| `unicorn/prefer-native-coercion-functions` | 1 |
| `unicorn/prefer-string-replace-all` | 1 |
| `unicorn/prefer-structured-clone` | 1 |
