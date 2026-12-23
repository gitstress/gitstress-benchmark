# GitStress Benchmark

[![Lab](https://github.com/gitstress/gitstress-benchmark/actions/workflows/lab.yml/badge.svg)](https://github.com/gitstress/gitstress-benchmark/actions/workflows/lab.yml)

[GitStress](https://github.com/gitstress/gitstress) finds code that breaks under load and suggests a fix. This repository measures what four of those fixes are worth, on several computers.

**[The results](lab/RESULTS.md)**, with every single measurement in [`lab/results`](lab/results).

| Experiment | What runs |
|---|---|
| [Missing index](lab/experiments/missing-index.mjs) | The count query of the FastAPI template on PostgreSQL, 1,000 to 100,000 rows |
| [One query per item](lab/experiments/query-per-item.mjs) | Updating 1 to 500 rows on PostgreSQL, one by one and at once |
| [Synchronous hashing](lab/experiments/sync-crypto/index.mjs) | A Node server that checks API keys while somebody else asks for an empty page |
| [Lock held while sending](lab/experiments/lock-fanout/main.go) | A Go broadcast over ten TCP connections, one of which reads slowly |

## Run it on your computer

Node 22 or newer, and Go for the last experiment. It takes 10 to 30 minutes.

```bash
npm install
npm run lab -- --name my-computer
npm run report
```

A quick look at one experiment: `npm run lab -- --only missing-index --blocks 1`. To use your own PostgreSQL instead of the built-in one, set `DATABASE_URL`; the lab works in a schema of its own and removes it afterwards.

## Why you can trust the numbers

- **Blocks.** Each of the 8 blocks is a new process that measures before and after right after each other, in random order. What slows the computer for a while slows both.
- **A control.** The fixed program is also measured against itself. The lab has to find no difference there.
- **Sizes.** Every experiment runs at four or five sizes, so you see whether a problem grows with your data or stays small.
- **Exact intervals.** The gain is the Hodges–Lehmann estimate of the paired log ratios, and its interval comes from the exact Wilcoxon signed-rank distribution. No normal distribution is assumed. [The code](lab/stats.mjs) is short, and [its tests](lab/stats.test.mjs) check how often the intervals are right.
- **Checked work.** The database experiments fail when both versions do not count or change the same rows.
- **Checked report.** CI recomputes the published gains from the raw measurements.

## What they do not show

- They are small programs, not whole applications. A fix helps an application only as much as that code matters in it.
- PGlite, used on Windows and macOS, runs inside the process, so those database numbers contain no network. The Linux numbers use a PostgreSQL server on the same machine. A database on another machine makes one query per item slower still.
- In the lock experiment, the gain follows from the setting: the publisher offers 2,000 messages per second and the slow client reads fewer. The finding is that everybody gets the speed of the slowest client. After the fix that client misses messages.
- Shared CI computers are noisy. That widens the intervals.

`archetypes` contains two small Go programs with a known defect, to try the scanner on.

Earlier versions of this repository contained simulated results, such as a fixed delay in place of a database. They were removed.

## License

[MIT](LICENSE)
