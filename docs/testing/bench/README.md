# Benchmark record

What every benchmark run on GitHub measured, by kind. Written by `node scripts/bench-record.mjs`; never edited by hand.
Before timing a version, look here: a version already timed by the same benchmark is read from the record (`show <kind>`), not timed again.

| Kind | Runs | First | Last |
| --- | --- | --- | --- |
| [ab](#ab) | 9 | 2026-12-26 | 2026-12-26 |
| [brushes](#brushes) | 15 | 2026-12-25 | 2026-12-26 |
| [brushes-bisect](#brushes-bisect) | 1 | 2026-12-28 | 2026-12-28 |
| [brushes-compare](#brushes-compare) | 6 | 2026-12-26 | 2026-12-28 |
| [brushes-start](#brushes-start) | 4 | 2026-12-27 | 2026-12-27 |
| [compare](#compare) | 33 | 2026-12-26 | 2026-12-28 |
| [kra](#kra) | 38 | 2026-12-25 | 2027-01-02 |
| [land](#land) | 7 | 2027-01-02 | 2027-01-02 |
| [library](#library) | 73 | 2026-10-29 | 2026-12-24 |
| [paint](#paint) | 78 | 2026-12-24 | 2026-12-29 |
| [sqlite](#sqlite) | 1 | 2026-10-29 | 2026-10-29 |
| [start](#start) | 10 | 2026-12-27 | 2026-12-28 |
| [tools](#tools) | 3 | 2027-01-02 | 2027-01-02 |

## ab

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-26 09:41 | 1.4.456 |  | perf/ab | [51929706729](https://github.com/emarpiee/canvast/actions/runs/51929706729) | ✅ | 34 |
| 2026-12-26 09:58 | 1.4.457 |  | perf/ab | [51931435213](https://github.com/emarpiee/canvast/actions/runs/51931435213) | ✅ | 34 |
| 2026-12-26 11:02 | 1.4.462 |  | perf/ab2 | [51938328980](https://github.com/emarpiee/canvast/actions/runs/51938328980) | ✅ | 50 |
| 2026-12-26 11:24 | 1.4.466 |  | perf/ab2 | [51940804156](https://github.com/emarpiee/canvast/actions/runs/51940804156) | ✅ | 50 |
| 2026-12-26 11:41 | 1.4.469 |  | perf/ab2 | [51942625336](https://github.com/emarpiee/canvast/actions/runs/51942625336) | ✅ | 50 |
| 2026-12-26 11:57 | 1.4.470 |  | perf/ab-gl | [51944323767](https://github.com/emarpiee/canvast/actions/runs/51944323767) | ✅ | 50 |
| 2026-12-26 12:24 | 1.4.471 |  | perf/ab-glprof | [51947269122](https://github.com/emarpiee/canvast/actions/runs/51947269122) | ✅ | 5 |
| 2026-12-26 12:28 | 1.4.471 |  | perf/ab-glprof | [51947785235](https://github.com/emarpiee/canvast/actions/runs/51947785235) | ✅ | 6 |
| 2026-12-26 12:42 | 1.4.472 |  | perf/ab-glprof | [51949357739](https://github.com/emarpiee/canvast/actions/runs/51949357739) | ✅ | 14 |

## brushes

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-25 20:08 | 1.4.406 |  | bench/brushes1 | [51841271003](https://github.com/emarpiee/canvast/actions/runs/51841271003) | ✅ | 74 |
| 2026-12-25 21:02 | 1.4.410 |  | bench/brushes1 | [51847504301](https://github.com/emarpiee/canvast/actions/runs/51847504301) | ✅ | 74 |
| 2026-12-25 21:25 | 1.4.415 |  | bench/brushes1 | [51850228426](https://github.com/emarpiee/canvast/actions/runs/51850228426) | ❌ | 40 |
| 2026-12-25 21:54 | 1.4.410 |  | bench/brushes2 | [51853572945](https://github.com/emarpiee/canvast/actions/runs/51853572945) | ❌ | 69 |
| 2026-12-25 21:54 | 1.4.420 |  | bench/brushes1 | [51853583762](https://github.com/emarpiee/canvast/actions/runs/51853583762) | ✅ | 74 |
| 2026-12-26 05:27 | 1.4.439 |  | bench/brushes-1.4.439 | [51902941426](https://github.com/emarpiee/canvast/actions/runs/51902941426) | ❌ | 69 |
| 2026-12-26 09:05 | 1.4.453 |  | bench/brushes-1.4.453 | [51925796544](https://github.com/emarpiee/canvast/actions/runs/51925796544) | ❌ | 69 |
| 2026-12-26 09:22 | 1.4.455 |  | bench/brushes-1.4.455 | [51927596800](https://github.com/emarpiee/canvast/actions/runs/51927596800) | ❌ | 69 |
| 2026-12-26 16:30 | 1.4.491 |  | bench/brushes-smudge | [51975697980](https://github.com/emarpiee/canvast/actions/runs/51975697980) | ✅ | 22 |
| 2026-12-26 16:58 | 1.4.493 |  | bench/brushes-smudge2 | [51979049734](https://github.com/emarpiee/canvast/actions/runs/51979049734) | ❌ | 17 |
| 2026-12-26 18:11 | 1.4.498 |  | bench/brushes-knife | [51987817561](https://github.com/emarpiee/canvast/actions/runs/51987817561) | ❌ | 27 |
| 2026-12-26 18:56 | 1.4.502 |  | bench/brushes-502 | [51993274499](https://github.com/emarpiee/canvast/actions/runs/51993274499) | ❌ | 27 |
| 2026-12-26 19:17 | 1.4.505 |  | bench/brushes-505 | [51995818995](https://github.com/emarpiee/canvast/actions/runs/51995818995) | ✅ | 32 |
| 2026-12-26 19:43 | 1.4.508 |  | bench/brushes-508 | [51998974082](https://github.com/emarpiee/canvast/actions/runs/51998974082) | ❌ | 27 |
| 2026-12-26 20:24 | 1.4.509 |  | bench/brushes-509 | [52003807406](https://github.com/emarpiee/canvast/actions/runs/52003807406) | ❌ | 27 |

## brushes-bisect

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-28 04:58 | 1.4.586 | 1.4.574 1.4.561 1.4.513 1.4.532 1.4.575 1.4.576 1.4.573 1.4.525 1.4.526 1.4.531 1.4.572 1.4.585 | bench/bisect-smear | [52227984561](https://github.com/emarpiee/canvast/actions/runs/52227984561) | ✅ | 36 |

## brushes-compare

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-26 21:41 | 1.4.511 |  | bench/bcmp-wasm | [52012780221](https://github.com/emarpiee/canvast/actions/runs/52012780221) | ✅ | 25 |
| 2026-12-26 22:45 | 1.4.511 |  | bench/bcmp-wasm | [52020135532](https://github.com/emarpiee/canvast/actions/runs/52020135532) | ✅ | 25 |
| 2026-12-27 01:03 | 1.4.513 |  | bench/bcmp-wasm | [52035456647](https://github.com/emarpiee/canvast/actions/runs/52035456647) | ✅ | 25 |
| 2026-12-28 03:27 | 1.4.583 |  | bench/bcmp-psn583 | [52217047161](https://github.com/emarpiee/canvast/actions/runs/52217047161) | ✅ | 13 |
| 2026-12-28 04:02 | 1.4.585 |  | bench/bcmp-psn585 | [52221204270](https://github.com/emarpiee/canvast/actions/runs/52221204270) | ✅ | 25 |
| 2026-12-28 05:30 | 1.4.587 |  | bench/bcmp-slow587 | [52232080598](https://github.com/emarpiee/canvast/actions/runs/52232080598) | ✅ | 25 |

## brushes-start

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-27 08:14 | 1.4.532 |  | bench/bstart-1 | [52079964413](https://github.com/emarpiee/canvast/actions/runs/52079964413) | ✅ | 24 |
| 2026-12-27 08:23 | 1.4.532 |  | bench/bstart-2 | [52080901218](https://github.com/emarpiee/canvast/actions/runs/52080901218) | ✅ | 24 |
| 2026-12-27 08:30 | 1.4.532 |  | bench/bstart-3 | [52081740406](https://github.com/emarpiee/canvast/actions/runs/52081740406) | ✅ | 24 |
| 2026-12-27 11:52 | 1.4.532 |  | bench/bstart-4 | [52104434912](https://github.com/emarpiee/canvast/actions/runs/52104434912) | ✅ | 24 |

## compare

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-26 22:52 | 1.4.511 |  | bench/cmp-511 | [52020851825](https://github.com/emarpiee/canvast/actions/runs/52020851825) | ✅ | 82 |
| 2026-12-26 23:15 | 1.4.511 |  | bench/cmp-mdraw | [52023509556](https://github.com/emarpiee/canvast/actions/runs/52023509556) | ❌ | 111 |
| 2026-12-26 23:45 | 1.4.511 |  | bench/cmp-mem | [52026844333](https://github.com/emarpiee/canvast/actions/runs/52026844333) | ❌ | 73 |
| 2026-12-26 23:55 | 1.4.512 |  | bench/cmp-mem2 | [52028013477](https://github.com/emarpiee/canvast/actions/runs/52028013477) | ✅ | 193 |
| 2026-12-27 00:33 | 1.4.512 |  | bench/cmp-mem3 | [52032175474](https://github.com/emarpiee/canvast/actions/runs/52032175474) | ✅ | 123 |
| 2026-12-27 00:36 | 1.4.512 |  | bench/cmp-under-reuse | [52032407147](https://github.com/emarpiee/canvast/actions/runs/52032407147) | ✅ | 219 |
| 2026-12-27 00:36 | 1.4.512 |  | bench/cmp-masked-2048 | [52032420215](https://github.com/emarpiee/canvast/actions/runs/52032420215) | ✅ | 129 |
| 2026-12-27 01:33 | 1.4.517 |  | bench/cmp-undo | [52038693362](https://github.com/emarpiee/canvast/actions/runs/52038693362) | ✅ | 133 |
| 2026-12-27 01:34 | 1.4.517 |  | bench/cmp-undo | [52038782788](https://github.com/emarpiee/canvast/actions/runs/52038782788) | ✅ | 140 |
| 2026-12-27 01:57 | 1.4.523 |  | bench/cmp-prof | [52041179415](https://github.com/emarpiee/canvast/actions/runs/52041179415) | ✅ | 139 |
| 2026-12-27 02:26 | 1.4.526 |  | bench/cmp-undo2 | [52044309166](https://github.com/emarpiee/canvast/actions/runs/52044309166) | ✅ | 162 |
| 2026-12-27 02:51 | 1.4.528 |  | bench/cmp-528 | [52046895981](https://github.com/emarpiee/canvast/actions/runs/52046895981) | ✅ | 154 |
| 2026-12-27 02:51 | 1.4.528 |  | bench/cmp-membudget | [52046910229](https://github.com/emarpiee/canvast/actions/runs/52046910229) | ✅ | 145 |
| 2026-12-27 03:16 | 1.4.528 |  | bench/cmp-8192 | [52049457511](https://github.com/emarpiee/canvast/actions/runs/52049457511) | ✅ | 130 |
| 2026-12-27 03:39 | 1.4.528 |  | bench/cmp-drawn | [52051847222](https://github.com/emarpiee/canvast/actions/runs/52051847222) | ✅ | 123 |
| 2026-12-27 04:03 | 1.4.528 |  | bench/cmp-drawn | [52054295391](https://github.com/emarpiee/canvast/actions/runs/52054295391) | ✅ | 148 |
| 2026-12-27 04:28 | 1.4.529 |  | bench/cmp-undomask | [52056785560](https://github.com/emarpiee/canvast/actions/runs/52056785560) | ✅ | 112 |
| 2026-12-27 06:41 | 1.4.530 |  | bench/cmp-bands | [52070314975](https://github.com/emarpiee/canvast/actions/runs/52070314975) | ✅ | 102 |
| 2026-12-27 07:07 | 1.4.530 |  | bench/cmp-runs | [52072972142](https://github.com/emarpiee/canvast/actions/runs/52072972142) | ✅ | 122 |
| 2026-12-27 07:09 | 1.4.530 |  | bench/cmp-viewlow | [52073209484](https://github.com/emarpiee/canvast/actions/runs/52073209484) | ✅ | 105 |
| 2026-12-27 07:34 | 1.4.531 |  | bench/cmp-mips | [52075786314](https://github.com/emarpiee/canvast/actions/runs/52075786314) | ✅ | 121 |
| 2026-12-27 08:00 | 1.4.532 |  | bench/cmp-stand | [52078467938](https://github.com/emarpiee/canvast/actions/runs/52078467938) | ✅ | 119 |
| 2026-12-27 11:52 | 1.4.540 |  | bench/cmp-strokeend | [52104410320](https://github.com/emarpiee/canvast/actions/runs/52104410320) | ✅ | 106 |
| 2026-12-27 12:41 | 1.4.545 |  | bench/cmp-m4096 | [52110100504](https://github.com/emarpiee/canvast/actions/runs/52110100504) | ✅ | 119 |
| 2026-12-27 12:41 | 1.4.545 |  | bench/cmp-m8192 | [52110142215](https://github.com/emarpiee/canvast/actions/runs/52110142215) | ✅ | 95 |
| 2026-12-27 16:52 | 1.4.549 |  | bench/cmp-undopic | [52140681107](https://github.com/emarpiee/canvast/actions/runs/52140681107) | ✅ | 83 |
| 2026-12-27 17:46 | 1.4.559 |  | bench/cmp-undopic2 | [52147311744](https://github.com/emarpiee/canvast/actions/runs/52147311744) | ✅ | 99 |
| 2026-12-28 03:27 | 1.4.583 |  | bench/cmp-psn583 | [52217047287](https://github.com/emarpiee/canvast/actions/runs/52217047287) | ✅ | 159 |
| 2026-12-28 04:11 | 1.4.586 |  | bench/cmp-clear | [52222232170](https://github.com/emarpiee/canvast/actions/runs/52222232170) | ✅ | 125 |
| 2026-12-28 07:29 | 1.4.587 |  | bench/cmp-orders-big | [52248189834](https://github.com/emarpiee/canvast/actions/runs/52248189834) | ✅ | 432 |
| 2026-12-28 07:29 | 1.4.587 |  | bench/cmp-orders-med | [52248189818](https://github.com/emarpiee/canvast/actions/runs/52248189818) | ✅ | 347 |
| 2026-12-28 19:17 | 1.4.587 |  | bench/cmp-orders-prof | [52366904433](https://github.com/emarpiee/canvast/actions/runs/52366904433) | ✅ | 187 |
| 2026-12-28 19:26 | 1.4.587 |  | bench/cmp-orders-sig | [52368471280](https://github.com/emarpiee/canvast/actions/runs/52368471280) | ✅ | 324 |

## kra

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-25 14:31 | 1.4.373 |  | bench/kra1 | [51800090167](https://github.com/emarpiee/canvast/actions/runs/51800090167) | ❌ | 2 |
| 2026-12-25 14:46 | 1.4.375 |  | bench/kra1 | [51801929804](https://github.com/emarpiee/canvast/actions/runs/51801929804) | ❌ | 1 |
| 2026-12-25 15:43 | 1.4.379 |  | bench/kra1 | [51809013108](https://github.com/emarpiee/canvast/actions/runs/51809013108) | ❌ | 522 |
| 2026-12-25 16:16 | 1.4.381 |  | bench/kra1 | [51813116813](https://github.com/emarpiee/canvast/actions/runs/51813116813) | ❌ | 467 |
| 2026-12-25 16:54 | 1.4.384 |  | bench/kra1 | [51817760179](https://github.com/emarpiee/canvast/actions/runs/51817760179) | ❌ | 435 |
| 2026-12-25 17:19 | 1.4.390 |  | bench/kra1 | [51820860491](https://github.com/emarpiee/canvast/actions/runs/51820860491) | ❌ | 406 |
| 2026-12-25 17:48 | 1.4.394 |  | bench/kra1 | [51824443815](https://github.com/emarpiee/canvast/actions/runs/51824443815) | ❌ | 356 |
| 2026-12-25 19:52 | 1.4.404 |  | bench/kra1 | [51839326679](https://github.com/emarpiee/canvast/actions/runs/51839326679) | ❌ | 302 |
| 2026-12-26 09:11 | 1.4.453 |  | bench/kra1 | [51926418767](https://github.com/emarpiee/canvast/actions/runs/51926418767) | ❌ | 275 |
| 2026-12-26 09:29 | 1.4.456 |  | bench/kra-1.4.456 | [51928369872](https://github.com/emarpiee/canvast/actions/runs/51928369872) | ❌ | 298 |
| 2026-12-26 10:21 | 1.4.458 |  | bench/kra-1.4.458 | [51933977160](https://github.com/emarpiee/canvast/actions/runs/51933977160) | ❌ | 274 |
| 2026-12-26 10:23 | 1.4.459 |  | bench/kra-1.4.459 | [51934175635](https://github.com/emarpiee/canvast/actions/runs/51934175635) | ❌ | 278 |
| 2026-12-26 11:46 | 1.4.470 |  | bench/kra-470 | [51943183693](https://github.com/emarpiee/canvast/actions/runs/51943183693) | ❌ | 256 |
| 2026-12-26 15:54 | 1.4.487 |  | bench/kra-487 | [51971252062](https://github.com/emarpiee/canvast/actions/runs/51971252062) | ❌ | 267 |
| 2026-12-26 16:27 | 1.4.491 |  | bench/kra-491 | [51975304190](https://github.com/emarpiee/canvast/actions/runs/51975304190) | ❌ | 252 |
| 2026-12-26 16:54 | 1.4.492 |  | bench/kra-492 | [51978506716](https://github.com/emarpiee/canvast/actions/runs/51978506716) | ❌ | 228 |
| 2026-12-26 17:24 | 1.4.495 |  | bench/kra-495 | [51982211076](https://github.com/emarpiee/canvast/actions/runs/51982211076) | ❌ | 235 |
| 2026-12-26 17:49 | 1.4.497 |  | bench/kra-497 | [51985196612](https://github.com/emarpiee/canvast/actions/runs/51985196612) | ❌ | 218 |
| 2026-12-26 18:22 | 1.4.499 |  | bench/kra-499 | [51989185770](https://github.com/emarpiee/canvast/actions/runs/51989185770) | ❌ | 292 |
| 2026-12-26 18:32 | 1.4.500 |  | bench/kra-500 | [51990461594](https://github.com/emarpiee/canvast/actions/runs/51990461594) | ❌ | 294 |
| 2026-12-26 19:02 | 1.4.504 |  | bench/kra-504 | [51994059373](https://github.com/emarpiee/canvast/actions/runs/51994059373) | ❌ | 194 |
| 2026-12-26 19:22 | 1.4.506 |  | bench/kra-506 | [51996384067](https://github.com/emarpiee/canvast/actions/runs/51996384067) | ❌ | 294 |
| 2026-12-26 19:53 | 1.4.508 |  | bench/kra-508 | [52000135395](https://github.com/emarpiee/canvast/actions/runs/52000135395) | ❌ | 212 |
| 2026-12-26 20:24 | 1.4.509 |  | bench/kra-509 | [52003821650](https://github.com/emarpiee/canvast/actions/runs/52003821650) | ❌ | 292 |
| 2026-12-26 20:26 | 1.4.509 |  | bench/kra-masked256 | [52004027341](https://github.com/emarpiee/canvast/actions/runs/52004027341) | ❌ | 250 |
| 2026-12-26 21:07 | 1.4.511 |  | bench/kra-511 | [52008777659](https://github.com/emarpiee/canvast/actions/runs/52008777659) | ❌ | 254 |
| 2026-12-28 01:17 | 1.4.576 |  | bench/kra-brushes1 | [52201149008](https://github.com/emarpiee/canvast/actions/runs/52201149008) | ✅ | 334 |
| 2026-12-28 01:41 | 1.4.576 |  | bench/kra-brushes2 | [52204043232](https://github.com/emarpiee/canvast/actions/runs/52204043232) | ✅ | 359 |
| 2026-12-28 02:06 | 1.4.576 |  | bench/kra-brushes3 | [52206938789](https://github.com/emarpiee/canvast/actions/runs/52206938789) | ✅ | 369 |
| 2026-12-28 02:24 | 1.4.576 |  | bench/kra-brushes4 | [52209181717](https://github.com/emarpiee/canvast/actions/runs/52209181717) | ✅ | 343 |
| 2026-12-28 02:44 | 1.4.576 |  | bench/kra-brushes5 | [52211651070](https://github.com/emarpiee/canvast/actions/runs/52211651070) | ✅ | 323 |
| 2027-01-02 15:42 | 1.4.602 |  | fix/duet | [53319255097](https://github.com/emarpiee/canvast/actions/runs/53319255097) | ❌ | 658 |
| 2027-01-02 16:03 | 1.4.604 |  | fix/duet | [53321677428](https://github.com/emarpiee/canvast/actions/runs/53321677428) | ❌ | 629 |
| 2027-01-02 16:40 | 1.4.607 |  | fix/duet | [53326246904](https://github.com/emarpiee/canvast/actions/runs/53326246904) | ❌ | 628 |
| 2027-01-02 16:41 | 1.4.607 |  | fix/duet | [53326367291](https://github.com/emarpiee/canvast/actions/runs/53326367291) | ✅ | 228 |
| 2027-01-02 17:22 | 1.4.612 |  | fix/duet | [53331333523](https://github.com/emarpiee/canvast/actions/runs/53331333523) | ✅ | 174 |
| 2027-01-02 17:29 | 1.4.614 |  | fix/duet | [53332145115](https://github.com/emarpiee/canvast/actions/runs/53332145115) | ❌ | 52 |
| 2027-01-02 17:29 | 1.4.614 |  | fix/duet | [53332183278](https://github.com/emarpiee/canvast/actions/runs/53332183278) | ✅ | 25 |

## land

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2027-01-02 15:45 | 1.4.602 | browser desktop | bench/land1 | [53319588054](https://github.com/emarpiee/canvast/actions/runs/53319588054) | ✅ | 48 |
| 2027-01-02 16:10 | 1.4.604 | desktop browser | bench/land1 | [53322546287](https://github.com/emarpiee/canvast/actions/runs/53322546287) | ✅ | 48 |
| 2027-01-02 16:27 | 1.4.606 | browser desktop | bench/land1 | [53324685969](https://github.com/emarpiee/canvast/actions/runs/53324685969) | ✅ | 48 |
| 2027-01-02 16:51 | 1.4.608 | browser desktop | fix/duet | [53327565334](https://github.com/emarpiee/canvast/actions/runs/53327565334) | ✅ | 32 |
| 2027-01-02 16:53 | 1.4.609 | browser desktop | fix/duet | [53327830844](https://github.com/emarpiee/canvast/actions/runs/53327830844) | ✅ | 32 |
| 2027-01-02 16:53 | 1.4.609 | browser desktop | fix/duet | [53327836951](https://github.com/emarpiee/canvast/actions/runs/53327836951) | ✅ | 32 |
| 2027-01-02 16:57 | 1.4.610 | desktop browser | fix/duet | [53328285442](https://github.com/emarpiee/canvast/actions/runs/53328285442) | ✅ | 32 |

## library

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-29 21:47 | 0.50.60 |  | trace-1m | [40960671170](https://github.com/emarpiee/canvast/actions/runs/40960671170) | ✅ | 10 |
| 2026-10-29 22:01 | 0.50.60 |  | trace-1m | [40962619057](https://github.com/emarpiee/canvast/actions/runs/40962619057) | ✅ | 10 |
| 2026-10-29 22:23 | 0.50.60 |  | sqlite-desktop | [40965538952](https://github.com/emarpiee/canvast/actions/runs/40965538952) | ✅ | 10 |
| 2026-10-29 22:23 | 0.50.60 |  | sqlite-desktop | [40965548816](https://github.com/emarpiee/canvast/actions/runs/40965548816) | ✅ | 10 |
| 2026-10-29 22:39 | 0.50.60 |  | sqlite-desktop | [40967577148](https://github.com/emarpiee/canvast/actions/runs/40967577148) | ✅ | 10 |
| 2026-10-29 22:54 | 0.51.0 |  | sqlite-desktop | [40969340524](https://github.com/emarpiee/canvast/actions/runs/40969340524) | ✅ | 10 |
| 2026-10-29 22:54 | 0.51.0 |  | sqlite-desktop | [40969352575](https://github.com/emarpiee/canvast/actions/runs/40969352575) | ✅ | 10 |
| 2026-10-29 23:38 | 0.51.0 |  | trace-list | [40974496650](https://github.com/emarpiee/canvast/actions/runs/40974496650) | ✅ | 10 |
| 2026-10-29 23:57 | 0.51.0 |  | sqlite-desktop | [40976520381](https://github.com/emarpiee/canvast/actions/runs/40976520381) | ✅ | 10 |
| 2026-10-30 00:08 | 0.51.0 |  | trace-list2 | [40977732535](https://github.com/emarpiee/canvast/actions/runs/40977732535) | ✅ | 10 |
| 2026-10-30 01:44 | 0.51.0 |  | sqlite-desktop | [40987597951](https://github.com/emarpiee/canvast/actions/runs/40987597951) | ✅ | 10 |
| 2026-10-30 01:54 | 0.51.0 |  | trace-3 | [40988622441](https://github.com/emarpiee/canvast/actions/runs/40988622441) | ✅ | 10 |
| 2026-10-30 02:08 | 0.51.0 |  | sqlite-desktop | [40989906769](https://github.com/emarpiee/canvast/actions/runs/40989906769) | ✅ | 10 |
| 2026-11-15 20:45 | 0.60.2 |  | bench-scroll | [43759845104](https://github.com/emarpiee/canvast/actions/runs/43759845104) | ✅ | 20 |
| 2026-11-15 22:31 | 0.60.2 |  | bench-scroll | [43769798829](https://github.com/emarpiee/canvast/actions/runs/43769798829) | ✅ | 20 |
| 2026-11-16 09:13 | 0.60.12 |  | scroll-perf | [43837779053](https://github.com/emarpiee/canvast/actions/runs/43837779053) | ✅ | 29 |
| 2026-11-16 09:19 | 0.60.12 |  | scroll-perf | [43838769372](https://github.com/emarpiee/canvast/actions/runs/43838769372) | ✅ | 29 |
| 2026-11-16 09:26 | 0.60.12 |  | scroll-perf | [43839776449](https://github.com/emarpiee/canvast/actions/runs/43839776449) | ✅ | 29 |
| 2026-11-16 10:01 | 0.60.12 |  | scroll-perf | [43844996207](https://github.com/emarpiee/canvast/actions/runs/43844996207) | ✅ | 29 |
| 2026-11-23 10:36 | 0.63.0 |  | main | [45157617780](https://github.com/emarpiee/canvast/actions/runs/45157617780) | ✅ | 29 |
| 2026-11-23 11:07 | 0.63.2 |  | perf/library-scroll-resize | [45162237749](https://github.com/emarpiee/canvast/actions/runs/45162237749) | ✅ | 29 |
| 2026-11-23 11:13 | 0.63.2 |  | perf/library-scroll-resize | [45163211848](https://github.com/emarpiee/canvast/actions/runs/45163211848) | ✅ | 34 |
| 2026-12-05 21:47 | 1.1.11 |  | fix/high-backlog | [47573151554](https://github.com/emarpiee/canvast/actions/runs/47573151554) | ✅ | 36 |
| 2026-12-05 22:20 | 1.1.14 |  | fix/high-backlog | [47576366438](https://github.com/emarpiee/canvast/actions/runs/47576366438) | ✅ | 36 |
| 2026-12-05 22:35 | 1.1.15 |  | fix/high-backlog | [47577804984](https://github.com/emarpiee/canvast/actions/runs/47577804984) | ✅ | 36 |
| 2026-12-05 22:45 | 1.1.15 |  | fix/high-backlog | [47578696841](https://github.com/emarpiee/canvast/actions/runs/47578696841) | ✅ | 36 |
| 2026-12-05 22:58 | 1.1.16 |  | fix/high-backlog | [47579880084](https://github.com/emarpiee/canvast/actions/runs/47579880084) | ✅ | 36 |
| 2026-12-05 23:22 | 1.1.16 |  | fix/high-backlog | [47582098103](https://github.com/emarpiee/canvast/actions/runs/47582098103) | ✅ | 36 |
| 2026-12-05 23:32 | 1.1.17 |  | fix/high-backlog | [47582959800](https://github.com/emarpiee/canvast/actions/runs/47582959800) | ✅ | 36 |
| 2026-12-05 23:41 | 1.1.18 |  | fix/high-backlog | [47583809448](https://github.com/emarpiee/canvast/actions/runs/47583809448) | ✅ | 36 |
| 2026-12-06 00:04 | 1.1.18 |  | fix/high-backlog | [47585812553](https://github.com/emarpiee/canvast/actions/runs/47585812553) | ✅ | 36 |
| 2026-12-06 00:16 | 1.1.19 |  | fix/high-backlog | [47586869102](https://github.com/emarpiee/canvast/actions/runs/47586869102) | ✅ | 36 |
| 2026-12-06 01:30 | 1.1.20 |  | fix/high-backlog | [47593417426](https://github.com/emarpiee/canvast/actions/runs/47593417426) | ✅ | 10 |
| 2026-12-06 01:33 | 1.1.20 |  | fix/high-backlog | [47593667336](https://github.com/emarpiee/canvast/actions/runs/47593667336) | ✅ | 10 |
| 2026-12-06 02:05 | 1.1.21 |  | fix/high-backlog | [47596430438](https://github.com/emarpiee/canvast/actions/runs/47596430438) | ✅ | 10 |
| 2026-12-06 02:32 | 1.1.22 |  | fix/high-backlog | [47598734172](https://github.com/emarpiee/canvast/actions/runs/47598734172) | ✅ | 10 |
| 2026-12-06 02:37 | 1.1.23 |  | fix/high-backlog | [47599188640](https://github.com/emarpiee/canvast/actions/runs/47599188640) | ✅ | 10 |
| 2026-12-06 02:41 | 1.1.24 |  | fix/high-backlog | [47599480154](https://github.com/emarpiee/canvast/actions/runs/47599480154) | ✅ | 10 |
| 2026-12-24 11:45 | 1.4.229 |  | perf/library-memory | [51578135992](https://github.com/emarpiee/canvast/actions/runs/51578135992) | ✅ | 5 |
| 2026-12-24 11:45 | 1.4.229 |  | perf/library-memory | [51578145376](https://github.com/emarpiee/canvast/actions/runs/51578145376) | ✅ | 5 |
| 2026-12-24 11:45 | 1.4.229 |  | perf/library-memory | [51578152310](https://github.com/emarpiee/canvast/actions/runs/51578152310) | ✅ | 5 |
| 2026-12-24 11:45 | 1.4.229 |  | perf/library-memory | [51578160618](https://github.com/emarpiee/canvast/actions/runs/51578160618) | ✅ | 5 |
| 2026-12-24 12:02 | 1.4.229 |  | perf/library-memory | [51580811504](https://github.com/emarpiee/canvast/actions/runs/51580811504) | ✅ | 8 |
| 2026-12-24 12:02 | 1.4.229 |  | perf/library-memory | [51580819235](https://github.com/emarpiee/canvast/actions/runs/51580819235) | ✅ | 8 |
| 2026-12-24 12:05 | 1.4.229 |  | perf/library-memory | [51581281256](https://github.com/emarpiee/canvast/actions/runs/51581281256) | ✅ | 4 |
| 2026-12-24 12:05 | 1.4.229 |  | perf/library-memory | [51581289305](https://github.com/emarpiee/canvast/actions/runs/51581289305) | ✅ | 4 |
| 2026-12-24 12:05 | 1.4.229 |  | perf/library-memory | [51581299117](https://github.com/emarpiee/canvast/actions/runs/51581299117) | ✅ | 4 |
| 2026-12-24 12:07 | 1.4.229 |  | perf/library-memory | [51581671434](https://github.com/emarpiee/canvast/actions/runs/51581671434) | ✅ | 4 |
| 2026-12-24 12:13 | 1.4.229 |  | perf/library-memory | [51582592800](https://github.com/emarpiee/canvast/actions/runs/51582592800) | ✅ | 5 |
| 2026-12-24 12:22 | 1.4.357 |  | perf/library-memory | [51584059109](https://github.com/emarpiee/canvast/actions/runs/51584059109) | ✅ | 9 |
| 2026-12-24 12:22 | 1.4.357 |  | perf/library-memory | [51584068177](https://github.com/emarpiee/canvast/actions/runs/51584068177) | ✅ | 5 |
| 2026-12-24 12:22 | 1.4.357 |  | perf/library-memory | [51584075496](https://github.com/emarpiee/canvast/actions/runs/51584075496) | ✅ | 9 |
| 2026-12-24 12:23 | 1.4.357 |  | perf/library-memory | [51584236551](https://github.com/emarpiee/canvast/actions/runs/51584236551) | ✅ | 9 |
| 2026-12-24 12:24 | 1.4.357 |  | perf/library-memory | [51584382435](https://github.com/emarpiee/canvast/actions/runs/51584382435) | ✅ | 9 |
| 2026-12-24 12:33 | 1.4.357 |  | perf/library-memory | [51585829790](https://github.com/emarpiee/canvast/actions/runs/51585829790) | ✅ | 9 |
| 2026-12-24 12:34 | 1.4.357 |  | perf/library-memory | [51586052889](https://github.com/emarpiee/canvast/actions/runs/51586052889) | ✅ | 9 |
| 2026-12-24 12:34 | 1.4.357 |  | perf/library-memory | [51586094947](https://github.com/emarpiee/canvast/actions/runs/51586094947) | ✅ | 9 |
| 2026-12-24 12:45 | 1.4.357 |  | perf/library-memory | [51587790300](https://github.com/emarpiee/canvast/actions/runs/51587790300) | ✅ | 9 |
| 2026-12-24 12:45 | 1.4.357 |  | perf/library-memory | [51587789701](https://github.com/emarpiee/canvast/actions/runs/51587789701) | ✅ | 9 |
| 2026-12-24 13:11 | 1.4.357 |  | perf/library-memory | [51591961644](https://github.com/emarpiee/canvast/actions/runs/51591961644) | ✅ | 9 |
| 2026-12-24 13:11 | 1.4.229 |  | test/1.4.357-before | [51591961475](https://github.com/emarpiee/canvast/actions/runs/51591961475) | ✅ | 9 |
| 2026-12-24 13:28 | 1.4.357 |  | test/1.4.358-before | [51594788225](https://github.com/emarpiee/canvast/actions/runs/51594788225) | ✅ | 9 |
| 2026-12-24 13:28 | 1.4.357 |  | test/1.4.358-before | [51594788210](https://github.com/emarpiee/canvast/actions/runs/51594788210) | ✅ | 9 |
| 2026-12-24 13:28 | 1.4.358 |  | perf/library-memory | [51594790233](https://github.com/emarpiee/canvast/actions/runs/51594790233) | ✅ | 9 |
| 2026-12-24 13:28 | 1.4.358 |  | perf/library-memory | [51594789708](https://github.com/emarpiee/canvast/actions/runs/51594789708) | ✅ | 9 |
| 2026-12-24 13:44 | 1.4.358 |  | perf/library-memory | [51597518027](https://github.com/emarpiee/canvast/actions/runs/51597518027) | ✅ | 9 |
| 2026-12-24 13:44 | 1.4.357 |  | test/1.4.358-before | [51597517050](https://github.com/emarpiee/canvast/actions/runs/51597517050) | ✅ | 9 |
| 2026-12-24 13:46 | 1.4.358 |  | perf/library-memory | [51597803683](https://github.com/emarpiee/canvast/actions/runs/51597803683) | ✅ | 10 |
| 2026-12-24 14:00 | 1.4.359 |  | perf/library-memory | [51599927600](https://github.com/emarpiee/canvast/actions/runs/51599927600) | ✅ | 10 |
| 2026-12-24 14:00 | 1.4.359 |  | perf/library-memory | [51599927288](https://github.com/emarpiee/canvast/actions/runs/51599927288) | ✅ | 10 |
| 2026-12-24 14:47 | 1.4.360 |  | perf/library-memory | [51607886917](https://github.com/emarpiee/canvast/actions/runs/51607886917) | ✅ | 5 |
| 2026-12-24 14:47 | 1.4.360 |  | perf/library-memory | [51607885620](https://github.com/emarpiee/canvast/actions/runs/51607885620) | ✅ | 10 |
| 2026-12-24 14:47 | 1.4.360 |  | perf/library-memory | [51607888017](https://github.com/emarpiee/canvast/actions/runs/51607888017) | ✅ | 10 |

## paint

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24 03:38 | 1.4.356 |  | bench/paint1 | [51502072876](https://github.com/emarpiee/canvast/actions/runs/51502072876) | ❌ | 7 |
| 2026-12-24 04:03 | 1.4.356 |  | bench/paint1 | [51505632425](https://github.com/emarpiee/canvast/actions/runs/51505632425) | ✅ | 8 |
| 2026-12-24 04:29 | 1.4.356 |  | bench/paint2 | [51509403359](https://github.com/emarpiee/canvast/actions/runs/51509403359) | ❌ | 1 |
| 2026-12-24 04:30 | 1.4.356 |  | bench/paint3 | [51509556960](https://github.com/emarpiee/canvast/actions/runs/51509556960) | ❌ | 1 |
| 2026-12-24 04:33 | 1.4.356 |  | bench/paint2 | [51510121681](https://github.com/emarpiee/canvast/actions/runs/51510121681) | ❌ | 8 |
| 2026-12-24 04:34 | 1.4.356 |  | bench/paint3 | [51510139071](https://github.com/emarpiee/canvast/actions/runs/51510139071) | ✅ | 9 |
| 2026-12-24 04:34 | 1.4.356 |  | bench/paint4 | [51510153466](https://github.com/emarpiee/canvast/actions/runs/51510153466) | ✅ | 9 |
| 2026-12-24 05:08 | 1.4.356 |  | bench/paint2 | [51515062481](https://github.com/emarpiee/canvast/actions/runs/51515062481) | ✅ | 9 |
| 2026-12-24 05:16 | 1.4.356 |  | bench/paint2 | [51516150894](https://github.com/emarpiee/canvast/actions/runs/51516150894) | ✅ | 9 |
| 2026-12-24 05:55 | 1.4.356 |  | bench/paint5 | [51521943038](https://github.com/emarpiee/canvast/actions/runs/51521943038) | ✅ | 9 |
| 2026-12-24 05:57 | 1.4.356 |  | bench/paint6 | [51522230030](https://github.com/emarpiee/canvast/actions/runs/51522230030) | ✅ | 11 |
| 2026-12-24 06:11 | 1.4.356 |  | bench/paint7 | [51524296680](https://github.com/emarpiee/canvast/actions/runs/51524296680) | ✅ | 9 |
| 2026-12-24 06:34 | 1.4.356 |  | bench/paint8 | [51527707817](https://github.com/emarpiee/canvast/actions/runs/51527707817) | ✅ | 9 |
| 2026-12-24 06:39 | 1.4.356 |  | bench/paint9 | [51528538359](https://github.com/emarpiee/canvast/actions/runs/51528538359) | ✅ | 9 |
| 2026-12-24 07:01 | 1.4.356 |  | bench/paint10 | [51531903228](https://github.com/emarpiee/canvast/actions/runs/51531903228) | ❌ | 10 |
| 2026-12-24 07:06 | 1.4.356 |  | bench/paint11 | [51532615641](https://github.com/emarpiee/canvast/actions/runs/51532615641) | ❌ | 10 |
| 2026-12-24 07:48 | 1.4.356 |  | bench/paint12 | [51539271727](https://github.com/emarpiee/canvast/actions/runs/51539271727) | ✅ | 19 |
| 2026-12-24 08:20 | 1.4.356 |  | bench/paint13 | [51544428215](https://github.com/emarpiee/canvast/actions/runs/51544428215) | ✅ | 22 |
| 2026-12-24 08:21 | 1.4.356 |  | bench/paint14 | [51544591274](https://github.com/emarpiee/canvast/actions/runs/51544591274) | ✅ | 22 |
| 2026-12-24 08:59 | 1.4.356 |  | bench/paint15 | [51550731093](https://github.com/emarpiee/canvast/actions/runs/51550731093) | ✅ | 22 |
| 2026-12-24 09:32 | 1.4.356 |  | bench/paint16 | [51556390044](https://github.com/emarpiee/canvast/actions/runs/51556390044) | ✅ | 22 |
| 2026-12-24 10:04 | 1.4.356 |  | bench/paint17 | [51561661778](https://github.com/emarpiee/canvast/actions/runs/51561661778) | ✅ | 22 |
| 2026-12-24 10:04 | 1.4.356 |  | bench/paint18 | [51561678852](https://github.com/emarpiee/canvast/actions/runs/51561678852) | ✅ | 22 |
| 2026-12-24 10:42 | 1.4.356 |  | bench/paint19 | [51567963195](https://github.com/emarpiee/canvast/actions/runs/51567963195) | ✅ | 22 |
| 2026-12-24 10:43 | 1.4.356 |  | bench/paint20 | [51568184768](https://github.com/emarpiee/canvast/actions/runs/51568184768) | ✅ | 24 |
| 2026-12-24 11:17 | 1.4.356 |  | bench/paint21 | [51573665027](https://github.com/emarpiee/canvast/actions/runs/51573665027) | ✅ | 24 |
| 2026-12-24 11:30 | 1.4.356 |  | bench/paint22 | [51575762646](https://github.com/emarpiee/canvast/actions/runs/51575762646) | ✅ | 24 |
| 2026-12-24 11:36 | 1.4.356 |  | bench/paint23 | [51576774309](https://github.com/emarpiee/canvast/actions/runs/51576774309) | ✅ | 24 |
| 2026-12-24 11:38 | 1.4.356 |  | bench/paint24 | [51577021936](https://github.com/emarpiee/canvast/actions/runs/51577021936) | ❌ | 28 |
| 2026-12-24 12:13 | 1.4.356 |  | bench/paint25 | [51582675411](https://github.com/emarpiee/canvast/actions/runs/51582675411) | ✅ | 29 |
| 2026-12-24 12:26 | 1.4.356 |  | bench/paint26 | [51584790914](https://github.com/emarpiee/canvast/actions/runs/51584790914) | ✅ | 29 |
| 2026-12-24 13:04 | 1.4.356 |  | bench/paint27 | [51590918321](https://github.com/emarpiee/canvast/actions/runs/51590918321) | ✅ | 29 |
| 2026-12-24 13:25 | 1.4.356 |  | bench/paint28 | [51594308531](https://github.com/emarpiee/canvast/actions/runs/51594308531) | ✅ | 30 |
| 2026-12-24 13:45 | 1.4.356 |  | bench/paint29 | [51597635682](https://github.com/emarpiee/canvast/actions/runs/51597635682) | ✅ | 32 |
| 2026-12-24 13:54 | 1.4.356 |  | bench/paint30 | [51599029736](https://github.com/emarpiee/canvast/actions/runs/51599029736) | ✅ | 32 |
| 2026-12-24 14:17 | 1.4.356 |  | bench/paint31 | [51602997117](https://github.com/emarpiee/canvast/actions/runs/51602997117) | ✅ | 32 |
| 2026-12-24 14:31 | 1.4.356 |  | bench/paint32 | [51605231075](https://github.com/emarpiee/canvast/actions/runs/51605231075) | ✅ | 32 |
| 2026-12-24 14:54 | 1.4.356 |  | bench/paint33 | [51609140273](https://github.com/emarpiee/canvast/actions/runs/51609140273) | ✅ | 32 |
| 2026-12-24 15:17 | 1.4.356 |  | bench/paint34 | [51613073882](https://github.com/emarpiee/canvast/actions/runs/51613073882) | ✅ | 30 |
| 2026-12-24 16:06 | 1.4.356 |  | bench/paint35 | [51621280310](https://github.com/emarpiee/canvast/actions/runs/51621280310) | ✅ | 32 |
| 2026-12-24 16:14 | 1.4.356 |  | bench/paint36 | [51622508104](https://github.com/emarpiee/canvast/actions/runs/51622508104) | ✅ | 32 |
| 2026-12-24 16:14 | 1.4.356 |  | bench/paint37 | [51622543933](https://github.com/emarpiee/canvast/actions/runs/51622543933) | ✅ | 32 |
| 2026-12-24 16:27 | 1.4.356 |  | bench/paint36 | [51624736742](https://github.com/emarpiee/canvast/actions/runs/51624736742) | ✅ | 31 |
| 2026-12-24 16:27 | 1.4.356 |  | bench/paint37 | [51624752725](https://github.com/emarpiee/canvast/actions/runs/51624752725) | ✅ | 32 |
| 2026-12-24 16:57 | 1.4.356 |  | bench/paint38 | [51629576343](https://github.com/emarpiee/canvast/actions/runs/51629576343) | ✅ | 32 |
| 2026-12-24 17:15 | 1.4.356 |  | bench/paint40 | [51632482998](https://github.com/emarpiee/canvast/actions/runs/51632482998) | ✅ | 31 |
| 2026-12-24 17:15 | 1.4.356 |  | bench/paint39 | [51632521292](https://github.com/emarpiee/canvast/actions/runs/51632521292) | ✅ | 32 |
| 2026-12-24 17:40 | 1.4.356 |  | bench/paint41 | [51636541241](https://github.com/emarpiee/canvast/actions/runs/51636541241) | ✅ | 32 |
| 2026-12-24 17:59 | 1.4.356 |  | bench/paint42 | [51639384680](https://github.com/emarpiee/canvast/actions/runs/51639384680) | ✅ | 33 |
| 2026-12-24 18:07 | 1.4.356 |  | bench/paint43 | [51640595072](https://github.com/emarpiee/canvast/actions/runs/51640595072) | ✅ | 33 |
| 2026-12-24 18:49 | 1.4.356 |  | bench/paint44 | [51647122675](https://github.com/emarpiee/canvast/actions/runs/51647122675) | ✅ | 36 |
| 2026-12-24 19:02 | 1.4.356 |  | bench/paint45 | [51649031273](https://github.com/emarpiee/canvast/actions/runs/51649031273) | ✅ | 36 |
| 2026-12-24 19:03 | 1.4.361 |  | bench/paint45 | [51649290310](https://github.com/emarpiee/canvast/actions/runs/51649290310) | ✅ | 35 |
| 2026-12-25 00:41 | 1.4.362 |  | bench/paint46 | [51695804237](https://github.com/emarpiee/canvast/actions/runs/51695804237) | ✅ | 36 |
| 2026-12-25 00:51 | 1.4.362 |  | bench/paint47 | [51697076477](https://github.com/emarpiee/canvast/actions/runs/51697076477) | ✅ | 36 |
| 2026-12-25 01:05 | 1.4.363 |  | bench/paint48 | [51698920596](https://github.com/emarpiee/canvast/actions/runs/51698920596) | ✅ | 35 |
| 2026-12-25 01:05 | 1.4.363 |  | bench/paint49 | [51698945416](https://github.com/emarpiee/canvast/actions/runs/51698945416) | ✅ | 36 |
| 2026-12-25 01:16 | 1.4.363 |  | bench/paint50 | [51700355716](https://github.com/emarpiee/canvast/actions/runs/51700355716) | ✅ | 35 |
| 2026-12-25 01:16 | 1.4.363 |  | bench/paint51 | [51700370221](https://github.com/emarpiee/canvast/actions/runs/51700370221) | ✅ | 36 |
| 2026-12-25 14:18 | 1.4.372 |  | bench/paint52 | [51798489882](https://github.com/emarpiee/canvast/actions/runs/51798489882) | ✅ | 36 |
| 2026-12-27 18:52 | 1.4.569 | 356 400 470 500 545 561 569 | bench/paint-lag1 | [52155430503](https://github.com/emarpiee/canvast/actions/runs/52155430503) | ✅ | 56 |
| 2026-12-27 19:34 | 1.4.569 | 500 509 518 527 536 545 | bench/paint-lag2 | [52160506469](https://github.com/emarpiee/canvast/actions/runs/52160506469) | ✅ | 48 |
| 2026-12-28 01:26 | 1.4.577 | 576 577 | bench/paint-cpu1 | [52202279872](https://github.com/emarpiee/canvast/actions/runs/52202279872) | ✅ | 28 |
| 2026-12-28 07:30 | 1.4.577 | 577 | bench/paint-cpu2 | [52248419263](https://github.com/emarpiee/canvast/actions/runs/52248419263) | ✅ | 18 |
| 2026-12-28 19:18 | 1.4.577 | 587 | bench/paint-cpu3 | [52366981409](https://github.com/emarpiee/canvast/actions/runs/52366981409) | ✅ | 9 |
| 2026-12-28 19:33 | 1.4.587 | 587 588 | bench/paint-cpu4 | [52369565661](https://github.com/emarpiee/canvast/actions/runs/52369565661) | ✅ | 36 |
| 2026-12-28 20:05 | 1.4.587 | 588 nb nw | bench/paint-cpu5 | [52375251612](https://github.com/emarpiee/canvast/actions/runs/52375251612) | ✅ | 54 |
| 2026-12-28 20:54 | 1.4.587 | 590 plain | bench/paint-cpu6 | [52383556620](https://github.com/emarpiee/canvast/actions/runs/52383556620) | ✅ | 36 |
| 2026-12-29 17:11 | 1.4.587 | 591 fix | bench/paint-undo2 | [52571934508](https://github.com/emarpiee/canvast/actions/runs/52571934508) | ✅ | 24 |
| 2026-12-29 17:35 | 1.4.587 | 591 fix | bench/paint-undo2 | [52576248044](https://github.com/emarpiee/canvast/actions/runs/52576248044) | ✅ | 16 |
| 2026-12-29 17:57 | 1.4.587 | fix warm | bench/paint-undo2 | [52580210845](https://github.com/emarpiee/canvast/actions/runs/52580210845) | ✅ | 8 |
| 2026-12-29 18:21 | 1.4.587 | 591 fix | bench/paint-undo2 | [52584705741](https://github.com/emarpiee/canvast/actions/runs/52584705741) | ✅ | 28 |
| 2026-12-29 18:47 | 1.4.587 | 591 fix | bench/paint-undo2 | [52589333374](https://github.com/emarpiee/canvast/actions/runs/52589333374) | ✅ | 34 |
| 2026-12-29 19:53 | 1.4.587 | 591 fix | bench/paint-undo2 | [52600983078](https://github.com/emarpiee/canvast/actions/runs/52600983078) | ✅ | 24 |
| 2026-12-29 22:08 | 1.4.587 | 592 | bench/paint-undo2 | [52624346818](https://github.com/emarpiee/canvast/actions/runs/52624346818) | ✅ | 14 |
| 2026-12-29 22:20 | 1.4.587 | 592 | bench/paint-undo2 | [52626342141](https://github.com/emarpiee/canvast/actions/runs/52626342141) | ✅ | 16 |
| 2026-12-29 22:34 | 1.4.587 | 592 fix | bench/paint-undo2 | [52628487107](https://github.com/emarpiee/canvast/actions/runs/52628487107) | ✅ | 16 |
| 2026-12-29 22:49 | 1.4.587 | 592 fix | bench/paint-undo2 | [52630870430](https://github.com/emarpiee/canvast/actions/runs/52630870430) | ✅ | 32 |

## sqlite

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-10-29 20:19 | 0.50.59 |  | experiment/sqlite-index | [40947979591](https://github.com/emarpiee/canvast/actions/runs/40947979591) | ✅ | 61 |

## start

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-27 20:06 | 1.4.572 | base | bench/start1 | [52164325595](https://github.com/emarpiee/canvast/actions/runs/52164325595) | ✅ | 96 |
| 2026-12-27 20:20 | 1.4.572 | base | bench/start2 | [52165987288](https://github.com/emarpiee/canvast/actions/runs/52165987288) | ✅ | 32 |
| 2026-12-27 21:56 | 1.4.573 | base fix exp | bench/start3 | [52177425581](https://github.com/emarpiee/canvast/actions/runs/52177425581) | ✅ | 192 |
| 2026-12-27 22:25 | 1.4.573 | base fix2 | bench/start4 | [52180968056](https://github.com/emarpiee/canvast/actions/runs/52180968056) | ✅ | 128 |
| 2026-12-27 23:20 | 1.4.575 | base try tryprof | bench/start5 | [52187333894](https://github.com/emarpiee/canvast/actions/runs/52187333894) | ✅ | 264 |
| 2026-12-27 23:51 | 1.4.575 | tryprof | bench/start6 | [52190754448](https://github.com/emarpiee/canvast/actions/runs/52190754448) | ✅ | 8 |
| 2026-12-27 23:57 | 1.4.575 | try1 try3 | bench/start7 | [52191423445](https://github.com/emarpiee/canvast/actions/runs/52191423445) | ✅ | 96 |
| 2026-12-28 00:14 | 1.4.575 | try3 try4 | bench/start8 | [52193459135](https://github.com/emarpiee/canvast/actions/runs/52193459135) | ✅ | 48 |
| 2026-12-28 00:25 | 1.4.575 | try5 | bench/start9 | [52194713819](https://github.com/emarpiee/canvast/actions/runs/52194713819) | ✅ | 16 |
| 2026-12-28 00:34 | 1.4.575 | try5 try6 | bench/start10 | [52195809535](https://github.com/emarpiee/canvast/actions/runs/52195809535) | ✅ | 48 |

## tools

| Date | Version | Versions timed | Branch | Run | Result | Rows |
| --- | --- | --- | --- | --- | --- | --- |
| 2027-01-02 16:05 | 1.4.604 | head | bench/tools1 | [53321951867](https://github.com/emarpiee/canvast/actions/runs/53321951867) | ✅ | 12 |
| 2027-01-02 16:22 | 1.4.605 | 604 605 | bench/tools2 | [53324081500](https://github.com/emarpiee/canvast/actions/runs/53324081500) | ✅ | 25 |
| 2027-01-02 17:10 | 1.4.611 | head | bench/tools-undo-adjust | [53329800405](https://github.com/emarpiee/canvast/actions/runs/53329800405) | ✅ | 11 |
