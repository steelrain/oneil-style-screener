# 검증 보고서

카탈로그에 적힌 상승률·주수와, 우리가 공개 일봉으로 만든 주봉을 대조한 결과입니다. 베이스 패턴은 만들지 않았습니다.

For rows with start and peak months, search weekly bars inside those months. Report the low-to-high pair closest to the listed gain and week count. Weeks are the index distance between those weekly bars. Pass: gain within 15 percentage points or 5% relative, and weeks within 3. Warn: gain within 40 points or 12% relative, and weeks within 6. No base pattern is inferred. Successor tickers DD, KALU, SKY, L are not overlay-checked.

생성: 2026-12-09T07:19:39Z

## 요약

```json
{
  "rows": 210,
  "core": 100,
  "supplement": 22,
  "book_chart_extra": 88,
  "badges": {
    "pass": 45,
    "warn": 2,
    "fail": 1,
    "unverified": 2,
    "after_move_only": 12,
    "no_data": 124,
    "missing_prices": 0,
    "series_only": 24,
    "no_window": 0,
    "no_window_in_data": 0
  },
  "second_source": {
    "skipped_successor": 7,
    "pass": 65,
    "no_overlap": 8,
    "fail": 5,
    "missing": 1
  },
  "medians": {
    "computed_gain_pct": 857.5,
    "computed_weeks": 121.0,
    "low_week_dist_ma10_pct": -3.33
  }
}
```

## 구간이 있는 종목

| no | 티커 | 회사 | 배지 | 목록 % | 계산 % | 목록 주 | 계산 주 | 저점주 10주 이격 | 2차 출처 |
|---:|---|---|---|---:|---:|---:|---:|---:|---|
| 32 | XRX | Xerox | pass | 660 | 663.71 | 168 | 167 | 7.02 | no_overlap |
| 44 | MCD | McDonald's | pass | 422 | 419.03 | 108 | 108 | 6.82 | no_overlap |
| 53 | WMT | Wal-Mart | pass | 882 | 884.83 | 158 | 159 | 6.41 | no_overlap |
| 55 | HD | Home Depot | pass | 892 | 880.78 | 64 | 64 | 5.04 | no_overlap |
| 59 | PHM | Pulte Home | pass | 733 | 730.56 | 47 | 47 | 11.95 | no_overlap |
| 61 | BEN | Franklin Resources | pass | 811 | 808.64 | 78 | 79 | -0.34 | no_overlap |
| 62 | MSFT | Microsoft | pass | 272 | 261.82 | 30 | 29 | -2.71 | no_overlap |
| 63 | ADBE | Adobe Systems | pass | 307 | 305.71 | 23 | 23 | None | no_overlap |
| 65 | MSFT | Microsoft | pass | 517 | 521.69 | 121 | 120 | 12.2 | pass |
| 67 | AMGN | Amgen | pass | 681 | 665.83 | 96 | 96 | -6.4 | pass |
| 70 | CSCO | Cisco Systems | pass | 1602 | 1592.64 | 169 | 169 | -3.15 | pass |
| 73 | IT | Gartner Group | pass | 667 | 667.16 | 98 | 99 | -5.9 | pass |
| 82 | SCHW | Charles Schwab | pass | 409 | 416.18 | 26 | 28 | 11.82 | pass |
| 84 | VIAV | JDS Uniphase | pass | 1946 | 1935.6 | 66 | 65 | 11.31 | pass |
| 85 | QCOM | Qualcomm | pass | 2091 | 2149.56 | 45 | 44 | 17.94 | pass |
| 87 | EBAY | eBay | pass | 282 | 279.16 | 115 | 115 | -5.72 | pass |
| 88 | DECK | Deckers Outdoor | pass | 766 | 765.2 | 88 | 88 | 1.6 | pass |
| 89 | AXON | TASER International | pass | 2228 | 2237.78 | 39 | 39 | 43.89 | pass |
| 90 | AAPL | Apple | pass | 1418 | 1395.42 | 199 | 199 | -5.06 | pass |
| 92 | CBRE | CB Richard Ellis | pass | 538 | 538.2 | 149 | 148 | 1.6 | pass |
| 93 | GOOGL | Google | pass | 536 | 535.79 | 164 | 164 | None | pass |
| 94 | MNST | Hansen Natural | pass | 1219 | 1219.47 | 86 | 86 | -3.5 | pass |
| 97 | ISRG | Intuitive Surgical | pass | 418 | 417.15 | 123 | 123 | 11.49 | pass |
| 98 | BKNG | Priceline.com | pass | 320 | 325.27 | 85 | 84 | 13.82 | pass |
| 99 | FSLR | First Solar | pass | 807 | 810.17 | 47 | 47 | None | pass |
| 100 | MOS | Mosaic | pass | 265 | 265.06 | 40 | 40 | 3.28 | pass |
| 101 | NVDA | NVIDIA (2015-18 run) | pass | 1434 | 1433.58 | 166 | 166 | -3.96 | pass |
| 102 | NVDA | NVIDIA (2022-25 AI run) | pass | 2151 | 2150.72 | 208 | 208 | -20.94 | pass |
| 103 | TSLA | Tesla | pass | 3413 | 3412.88 | 126 | 126 | -12.49 | pass |
| 104 | NFLX | Netflix | warn | 827 | 768.54 | 110 | 110 | -16.84 | pass |
| 105 | SMCI | Super Micro Computer | pass | 1681 | 1680.64 | 59 | 59 | -13.59 | pass |
| 106 | CMG | Chipotle Mexican Grill | pass | 1533 | 1532.82 | 340 | 340 | -13.08 | pass |
| 107 | REGN | Regeneron | fail | 2863 | 2416.32 | 266 | 267 | -6.45 | pass |
| 108 | ENPH | Enphase Energy | pass | 5664 | 5664.49 | 150 | 150 | 6.55 | pass |
| 109 | MRNA | Moderna | pass | 2714 | 2713.86 | 83 | 83 | -0.75 | pass |
| 110 | CELH | Celsius Holdings | pass | 6324 | 6323.91 | 181 | 181 | -31.16 | pass |
| 111 | ANET | Arista Networks | pass | 497 | 496.83 | 132 | 132 | -15.33 | pass |
| 112 | TTD | The Trade Desk | pass | 5086 | 5085.91 | 262 | 262 | None | pass |
| 113 | SHOP | Shopify | pass | 9440 | 9439.6 | 305 | 305 | -22.43 | pass |
| 114 | PLTR | Palantir | pass | 3497 | 3496.96 | 198 | 198 | -13.28 | pass |
| 115 | APP | AppLovin | warn | 8058 | 7243.33 | 144 | 143 | -20.21 | pass |
| 116 | CRWD | CrowdStrike | pass | 834 | 834.21 | 86 | 86 | -14.29 | pass |
| 117 | DXCM | DexCom | pass | 257 | 256.97 | 58 | 58 | -29.29 | pass |
| 118 | AVGO | Broadcom | pass | 1093 | 1092.57 | 190 | 190 | -13.77 | pass |
| 119 | LLY | Eli Lilly | pass | 398 | 397.86 | 217 | 217 | -0.98 | pass |
| 120 | HIMS | Hims & Hers Health | pass | 1720 | 1719.95 | 122 | 122 | -22.1 | pass |
| 121 | DUOL | Duolingo | pass | 742 | 741.85 | 124 | 124 | -2.29 | pass |
| 122 | LULU | lululemon athletica | pass | 3711 | 3710.62 | 223 | 223 | -32.09 | pass |

## 구간을 그리지 않는 행

미확인(날짜 공란), 이동 이후 데이터만, 데이터 없음은 상승 구간 음영을 넣지 않습니다.

- 1 — Richmond & Danville Railroad: no_data
- 2 — Tennessee Coal, Iron & Railroad: no_data
- 3 — Northern Pacific Railway: no_data
- 4 — Bethlehem Steel: no_data
- 5 — General Motors (old GM): no_data
- 6 — S.S. Kresge: no_data
- 7 — Utah Securities: no_data
- 8 DD Du Pont de Nemours: after_move_only
- 9 — Burroughs Adding Machine: no_data
- 10 IBM International Business Machines: after_move_only
- 11 — Wright Aeronautical: no_data
- 12 — Radio Corporation of America (RCA): no_data
- 13 — Minneapolis-Honeywell Regulator: no_data
- 14 KO Coca-Cola: after_move_only
- 15 DE Deere & Co: after_move_only
- 16 — Schenley Distilling: no_data
- 17 — Conde Nast Publications: no_data
- 18 — Gimbel Brothers: no_data
- 19 — Outboard Marine: no_data
- 20 KALU Kaiser Aluminum: after_move_only
- 21 — Thiokol Chemical: no_data
- 22 BC Brunswick: after_move_only
- 23 — Zenith Radio: no_data
- 24 TXN Texas Instruments: after_move_only
- 25 — Universal Controls: no_data
- 26 XRX Xerox: after_move_only
- 27 — American Photocopy Equipment: no_data
- 28 — Fairchild Camera & Instrument: no_data
- 29 — Chrysler: no_data
- 30 — National Airlines: no_data
- 31 — Northwest Airlines: no_data
- 33 — Syntex: no_data
- 34 ROL Rollins: after_move_only
- 35 — Simmonds Precision: no_data
- 36 — Monogram Industries: no_data
- 37 — Digital Equipment: no_data
- 38 L Loews (Loew's Theatres): after_move_only
- 39 MAT Mattel: after_move_only
- 40 SKY Skyline: after_move_only
- 41 — Redman Industries: no_data
- 42 — Levitz Furniture: no_data
- 43 — Rite Aid: no_data
- 45 — Sambo's Restaurants: no_data
- 46 — Sea Containers: no_data
- 47 — FlightSafety International: no_data
- 48 — Wang Laboratories: no_data
- 49 — Resorts International: no_data
- 50 — Texas Oil & Gas: no_data
- 51 — Global Marine: no_data
- 52 — Pic 'N' Save: no_data
- 54 BBWI The Limited: unverified
- 56 — Price Co: no_data
- 57 — Stop & Shop: no_data
- 58 — Digital Switch (DSC Communications): no_data
- 60 — Liz Claiborne: no_data
- 64 COST Costco Wholesale: unverified
- 66 — American Power Conversion: no_data
- 68 — United States Surgical: no_data
- 69 — Healthcare COMPARE: no_data
- 71 — Newbridge Networks: no_data
- 72 — EMC: no_data
- 74 — PeopleSoft: no_data
- 75 — Alliance Semiconductor: no_data
- 76 — America Online: no_data
- 77 — Ascend Communications: no_data
- 78 — AccuStaff: no_data
- 79 — JLG Industries: no_data
- 80 — Dell Computer: no_data
- 81 — Yahoo!: no_data
- 83 — America Online: no_data
- 86 — Taro Pharmaceutical: no_data
- 91 — Southwestern Energy: no_data
- 95 — Titanium Metals: no_data
- 96 — Precision Castparts: no_data
- 123 — General Cable: no_data
- 124 — Jack Eckerd: no_data
- 125 — Dome Petroleum: no_data
- 126 — NVR: no_data
- 127 — Surgical Care Affiliates: no_data
- 128 — Lorillard: no_data
- 129 — E.J. Korvette: no_data
- 130 — American Chain & Cable: no_data
- 131 — E L Bruce: no_data
- 132 — Certain-teed: no_data
- 133 — Emulex: no_data
- 134 ORCL Oracle: series_only
- 135 — New England Nuclear: no_data
- 136 — Veritas Software: no_data
- 137 — Anaren Microwave: no_data
- 138 — Comverse Technology: no_data
- 139 — Houston Oil & Minerals: no_data
- 140 — Alexander & Alexander: no_data
- 141 — Global Crossing: no_data
- 142 — At Home: no_data
- 143 HAL Halliburton: series_only
- 144 — Comdata Network: no_data
- 145 — Food Fair: no_data
- 146 — Topps Chewing Gum: no_data
- 147 — TCBY Enterprises: no_data
- 148 — Corrections Corp. of America: no_data
- 149 ADI Analog Devices: series_only
- 150 — Human Genome Sciences: no_data
- 151 — Qlogic: no_data
- 152 — WorldCom: no_data
- 153 — Enron: no_data
- 154 AIG American International Group (AIG): series_only
- 155 C Citigroup: series_only
- 156 — Lucent Technologies: no_data
- 157 — Telex: no_data
- 158 — Waste Management: no_data
- 159 — Storage Technology: no_data
- 160 F Ford Motor: series_only
- 161 — King World Productions: no_data
- 162 — Reebok: no_data
- 163 — Compaq: no_data
- 164 — Macromedia: no_data
- 165 AMZN Amazon.com: series_only
- 166 VRSN VeriSign: series_only
- 167 ARM ARM Holdings: series_only
- 168 — TriQuint Semiconductor: no_data
- 169 CHKP Checkpoint Software: series_only
- 170 — RF Micro Devices: no_data
- 171 — BroadVision: no_data
- 172 — E-Tek Dynamics: no_data
- 173 — Siebel Systems: no_data
- 174 — Business Objects: no_data
- 175 MSTR MicroStrategy: series_only
- 176 — Vistacare: no_data
- 177 0941.HK China Mobile: series_only
- 178 — McDermott International: no_data
- 179 BB Research In Motion: series_only
- 180 BIDU Baidu.com: series_only
- 181 — Wards (Montgomery Ward): no_data
- 182 — C-Cube: no_data
- 183 — PMC-Sierra: no_data
- 184 — PE Celera (Celera Genomics): no_data
- 185 — Gen-Probe: no_data
- 186 — AMF: no_data
- 187 — Sun Microsystems: no_data
- 188 NOK Nokia: series_only
- 189 — OmniVision Technologies: no_data
- 190 — Quality Systems: no_data
- 191 CME Chicago Mercantile Exchange: series_only
- 192 — Handleman: no_data
- 193 HLT Hilton Hotels: series_only
- 194 — Jones Medical Industries: no_data
- 195 — SDL Inc: no_data
- 196 SBUX Starbucks: series_only
- 197 AMX America Movil: series_only
- 198 — Prime Computer: no_data
- 199 — Optical Coating Laboratory: no_data
- 200 NTAP Network Appliance: series_only
- 201 — Centex: no_data
- 202 KBH Kaufman & Broad: series_only
- 203 TPR Coach: series_only
- 204 URBN Urban Outfitters: series_only
- 205 — America Service Group: no_data
- 206 — HMS Holdings: no_data
- 207 — Neutral Tandem: no_data
- 208 — SXC Health Solutions: no_data
- 209 — CardioNet: no_data
- 210 TKO World Wrestling Entertainment: series_only
