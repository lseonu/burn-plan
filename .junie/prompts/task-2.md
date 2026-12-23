Add property-based tests with fast-check (install as a devDependency) for src/core/hungarian.ts (solveAssignment)
and src/core/rules.ts (burnedFor, availableFor). Create src/core/hungarian.property.test.ts and
src/core/rules.property.test.ts using Vitest. Properties: assignment injective, never uses -Infinity cells, total equals
sum of chosen cells, equals a brute-force optimum for matrices up to 6x6 (lexicographic: maximize number of allowed
matches, then weight), invariance under transpose. For rules: hard ⊇ soft burned sets, soft excludes opponent-only
picks, mode 'none' is empty, finalGameReset empties burns only in game === bestOf, burns monotone in game number.
Use fc.assert with { numRuns: 200, seed: 42 }. Do not modify production code; if a property fails, report it.
