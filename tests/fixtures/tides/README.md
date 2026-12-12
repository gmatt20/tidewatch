# Tide fixtures (issue #3)

Recorded on 2026-12-12 so `npm test` runs with no network. Station 9410580 is Newport Bay Entrance; BYBC1 is the harbor gauge.

## Recorded responses

| File | Request |
|---|---|
| `predictions-6min-dec22-26.json` | NOAA datagetter, `product=predictions&datum=MLLW&time_zone=lst_ldt&units=english&interval=6`, 20261222–20261226 |
| `predictions-hilo-dec22-26.json` | Same, `interval=hilo` |
| `predictions-6min-dec05-11.json` | Same as the first, 20261205–20261211 (for the harbor offset) |
| `predictions-hilo-dec05-11.json` | Same, `interval=hilo` |
| `datums.json` | NOAA mdapi `stations/9410580/datums.json?units=english` |
| `bybc1-dec05-11.csv` | IEM HADS, `stations=BYBC1&network=CA_DCP&sts=2026-12-05T08:00Z&ets=2026-12-12T08:00Z&what=txt&delim=comma` |
| `noaa-error.json` | NOAA datagetter with an invalid station: the error comes back with HTTP 200 |
| `bybc1-no-results.txt` | IEM HADS with an unknown station: plain text, no CSV header |

Notes:

- NOAA times are local (`lst_ldt`), formatted `YYYY-MM-DD HH:mm`. BYBC1 `utc_valid` is UTC. In December, Pacific time is UTC−8.
- The BYBC1 response includes the reading at `ets` (2026-12-12 08:00Z = Dec 12 00:00 PST), so treat the end as exclusive or drop days that aren't complete.
- `HMIRGZZ` is roughly MLLW, so observed minus predicted needs no datum conversion.
- Readings come every 6 minutes, at most 240 a day. In this capture Dec 6 has 210 and Dec 9 and 11 have 230.

## Derived from `bybc1-dec05-11.csv`

| File | Change | Expected result |
|---|---|---|
| `bybc1-missing-readings.csv` | On Dec 6 PST, 30 `HMIRGZZ` values are blank and 10 are `M`, which leaves 170 readings | Dec 6 is dropped; 6 days used; `expectedFt` ≈ 1.135 |
| `bybc1-two-days.csv` | Only Dec 10–11 PST | Too few days: fallback 1.15, `basis: 'fallback'` |
| `bybc1-empty.csv` | Header only (a 200 with no data) | Fallback 1.15, `basis: 'fallback'` |

Simulate a gauge timeout or 5xx by mocking the fetch, not with a fixture.

## Values these fixtures give

From `datums.json`: MLLW 3.33 and NAVD88 3.51, so `mllwToNavd88Ft` = −0.18.

Harbor offset over Dec 5–11 PST (highest observed minus highest predicted; all 7 days have ≥ 200 readings):

| Day | Readings | Observed max | Predicted max | Difference |
|---|---|---|---|---|
| Dec 5 | 240 | 7.07 | 5.880 | 1.190 |
| Dec 6 | 210 | 7.23 | 6.006 | 1.224 |
| Dec 7 | 240 | 7.23 | 6.057 | 1.173 |
| Dec 8 | 240 | 7.09 | 6.050 | 1.040 |
| Dec 9 | 230 | 6.99 | 5.990 | 1.000 |
| Dec 10 | 240 | 7.03 | 5.876 | 1.154 |
| Dec 11 | 230 | 6.95 | 5.696 | 1.254 |

Mean: **1.148**. The predicted max is the same from the 6-minute or the hi/lo series, to within 0.001.

Daily peaks, Dec 22–26 (highest `H` in the hi/lo series; ft NAVD88; expected uses the 1.148 offset; worst case adds 22/12):

| Time (PST) | MLLW | Predicted | Expected | Worst case |
|---|---|---|---|---|
| Dec 22 06:52 | 6.799 | 6.619 | 7.767 | 8.452 |
| Dec 23 07:38 | 7.084 | 6.904 | 8.052 | 8.737 |
| **Dec 24 08:26** | 7.169 | **6.989** | **8.137** | **8.822** |
| Dec 25 09:15 | 7.010 | 6.830 | 7.978 | 8.663 |
| Dec 26 10:05 | 6.586 | 6.406 | 7.554 | 8.239 |

Use the hi/lo series for peak times: the 6-minute series puts the Dec 24 peak at 08:24, not 08:26.
