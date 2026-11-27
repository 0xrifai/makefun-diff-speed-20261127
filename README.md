# makefun-diff-speed-20261127

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/0xrifai/makefun-diff-speed-20261127/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/0xrifai/makefun-diff-speed-20261127/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

Fast interned Myers — compact V-trace, exact deletion-tie: a dependency-free, faster drop-in for makefun-diff 1.0.0. It returns byte-identical patches for the "Diff two texts faster, 27 November 2026" bounty: lines are interned once to integer ids, the common prefix and suffix are trimmed, Myers's greedy search runs on typed arrays with the same deletion-on-tie rule and no edge pruning, and the patch is rebuilt with the same hunk merging, header and `%` handling as the reference.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=0xrifai&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
