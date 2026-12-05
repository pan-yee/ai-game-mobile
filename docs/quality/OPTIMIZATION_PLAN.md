# Optimization plan

1. Keep the current spatial hash baseline and re-run [bench-sim.ts](../../scripts/bench-sim.ts) under the same Node version and host load. Repeat in fresh processes and compare medians and p99 distributions at 50, 100, 300 and 500 units. Investigate the 50/100 mean and 300 p99 changes before setting thresholds. Preserve before and after captures.
2. Profile target phones at 1.25× eco and 2× high caps, with a busy siege and chapter weather. Capture frame time, render calls, triangles and temperature. Use those results to choose particle, shadow and geometry budgets.
3. Capture cold and warm cache traces with network throttling. Prioritize initial gameplay readiness and assess deferring media before changing the 519,308-byte renderer chunk. Verify the deployed headers and version the fixed-path files if replaced.
4. Extend restart profiling to chapter transitions, UI restart and return-to-lobby paths. Report active WebGL resources, JS heap after GC sampling, driver memory if available, exceptions and any retained listeners.
5. Re-run soak and save migration tests after any simulation or economy change. Keep the funded soak as command coverage and use a separate stock-economy campaign balance run.
