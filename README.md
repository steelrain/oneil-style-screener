# 리더 차트

미국 주식 시장의 역사적 주도주를 공개 시세로 모아 보는 로컬 웹 앱입니다. 목록의 회사·연도·상승률·주수를 차트 위에서 다시 계산하고, 두 번째 공개 시세가 있으면 나란히 겹쳐 차이를 봅니다.

화면의 글은 한국어이고, 티커와 회사명은 영어입니다. 노트는 한국어/영어를 전환할 수 있습니다.

## 저작권

오닐(William J. O'Neil)과 IBD 책의 차트 그림, 스캔, 주석 문장을 복제하거나 이 저장소에 넣지 않습니다.

- 핵심 100개는 공개된 2차 목록에 나온 **회사, 연도, 상승률, 주수**만 담습니다. 출처: [threadreader 정리](https://threadreaderapp.com/thread/1598053457667260419.html). 이 목록은 *How to Make Money in Stocks* 1장 차트 100개의 캡션 수치를 옮긴 공개 요약으로 취급합니다. 책의 그림은 쓰지 않습니다.
- 베이스 패턴 이름은 카탈로그에 이미 있는 경우만 표시합니다. 현재는 크라이슬러(공개 문헌에 cup-with-handle이 언급됨)뿐이고, 그 종목은 차트 데이터가 없습니다. **나머지 패턴은 추정해서 채우지 않습니다.**
- 피벗, 매수 구간, 돌파일은 시드에 없습니다. 화면에서 종목을 추가할 때만, 사용자가 입력한 값을 "우리 분석"으로 그립니다.
- 2008년 이후 보충 22개는 **책 목록이 아닙니다.** 상승률과 날짜는 Yahoo 주봉으로 계산한 값입니다. 화면과 이 문서 모두 그렇게 표시합니다.

## 카탈로그와 데이터 커버리지

원본은 `data/catalog/leaders.json` (210행)과 `data/catalog/leaders.csv`입니다.

| 구분 | 행 수 | 화면 |
|---|---:|---|
| 핵심 목록 (`core_book_list`) | 100 | 배지 "핵심 목록" |
| 그중 상승 구간이 공개 시세 안에 있음 | 28 | |
| 그중 목록 상승률·주수가 재현됨 | 26 | 구간 음영 |
| 시세는 있으나 수치가 안 맞음 (리미티드 BBWI, 코스트코) | 2 | 날짜를 비우고 미확인. 음영 없음 |
| 이동이 끝난 뒤의 시세만 있음 | 12 | 차트는 열리지만 그 역사적 구간은 없음 |
| 공개 일봉/주봉 없음 (상장폐지·합병) | 60 | 차트 없음 |
| 보충 (`supplement_post2008`) | 22 | "목록 외". 전부 차트 가능 |
| 책 차트 추가 (`book_chart_extra`) | 88 | 차트에 나온 회사 이름. 상승률·문구 없음. 공개 티커가 확인된 24개만 일봉 |

1960년 이전에 상승이 시작된 핵심 종목 28개는 그 구간을 덮는 공개 일봉이 없습니다. 살아남은 티커도 Yahoo 일봉이 대개 1962–1972년에 시작합니다. 1950년대 이전 주도주는 이 앱에서 차트로 재현할 수 없습니다.

목록은 기본으로 **데이터 상태 순**입니다. 구간 차트 가능, 미확인, 이동 이후만, 데이터 없음이 묶음으로 나뉩니다.

### 승계 티커

다음 티커는 과거 그 회사의 연속 시계열이 아닙니다. 겹침 검증에 쓰지 않고, 화면에서 별개 법인으로 알립니다.

- `DD` — 옛 듀폰이 아니라 이후 법인
- `KALU` — 2006년 재상장 법인
- `SKY` — 승계 법인
- `L` — 로우스의 연속 시계열이 아님

## 데이터 출처

| 용도 | 출처 | 비고 |
|---|---|---|
| 일봉 | Yahoo Finance chart API `interval=1d` | 1차 시계열 |
| 비교 일봉 | Nasdaq chart API | Stooq 대신 사용 |
| 상대강도 | Yahoo `^GSPC` (S&P 500 지수) | SPY도 받아 두었음 |
| 분기 EPS | SEC EDGAR companyfacts | 없으면 비움. 만들지 않음 |
| Stooq | `https://stooq.com/q/d/l/` | CSV가 `Access denied`. 값을 만들지 않음 |

가격 기준:

- Yahoo chart API의 quote OHLC와 거래량은 **이미 액면분할이 반영된 값**입니다. 분할 이벤트를 한 번 더 나누면 분할일에 가짜 갭이 생깁니다(AAPL 2014년 7대 1, 2020년 4대 1에서 Nasdaq과 어긋남을 확인). 그래서 quote를 그대로 저장합니다. 배당 조정은 하지 않습니다.
- `adj_close` 열은 Yahoo가 준 분할+배당 조정 종가입니다. 차트와 상승률 계산에는 쓰지 않습니다.
- Nasdaq OHLC는 API가 준 값 그대로입니다. 같은 날 AAPL 종가가 Yahoo quote와 맞습니다. 거래량도 API 공개값입니다.
- 두 종가가 일정한 배수로 어긋나면 중앙 비율을 곱해 눈금을 맞추고, 맞춘 뒤의 잔차를 표시합니다. 원시 차이도 판독 칸에 같이 나옵니다.

Yahoo에 `period1=0`만 쓰면 일봉이 약 1.4만 행에서 잘려 1970년 무렵에서 시작할 수 있습니다. `firstTradeDate`보다 첫 봉이 20일 넘게 늦으면 8년 단위로 앞부분을 이어 붙입니다. 이렇게 받은 S&P 500은 1927-12-30부터, 제록스 일봉은 1962-01-02부터입니다. 이어 붙인 제록스 1969년 말과 1970년 초 가격은 연속입니다.

주봉은 일봉을 금요일 기준으로 묶습니다. 봉의 날짜는 그 주의 마지막 거래일입니다. 시가는 첫 세션, 고가·저가는 극값, 종가는 마지막 세션, 거래량은 합입니다.

상대강도(RS)는 종가 ÷ 같은 날 또는 그 이전의 S&P 500 종가입니다. 차트 왼쪽 눈금은 시계열 시작을 100으로 둔 값입니다. 주봉은 52주, 일봉은 252일 신고점에 점을 찍습니다. 이것은 IBD 순위(RS Rating)가 아닙니다.

## 검증

`reports/validation.md`와 `reports/validation.json`이 결과입니다. 배지는 차트 목록에도 나옵니다.

이번 데이터 기준 구간 48개(핵심 26 + 보충 22) 중 **통과 45, 주의 2 (NFLX, APP), 불일치 1 (REGN)** 입니다. 핵심 목록에서 날짜가 채워진 26개는 모두 통과했습니다. 리미티드와 코스트코는 미확인이라 구간을 그리지 않습니다. Nasdaq 비교는 구간 안에서 겹치는 날이 충분한 49개가 통과, BBWI는 중앙 차이는 작지만 3%를 넘는 봉 비중이 높아 불일치, 8개는 그 상승 구간보다 Nasdaq 일봉이 늦게 시작해 구간 안 겹침이 없고, 승계 4개는 건너뛰었습니다.

구간 월이 있는 행만 다음을 계산합니다.

1. 시작 월·고점 월 안의 주봉을 짝지어, 목록 상승률과 주수에 가장 가까운 저점→고점을 고릅니다.
2. 상승률 = 고점 주의 고가 / 시작 주의 저가 − 1. 주수 = 두 주봉의 인덱스 차이.
3. 통과: 상승률 차이가 15%포인트 이하 또는 상대 5% 이하, 그리고 주수 차이가 3 이하.
4. 주의: 상승률 40%포인트 또는 상대 12% 이하, 그리고 주수 차이 6 이하.
5. 그 밖은 불일치.

추가로, 승계 티커가 아니면 그 구간에서 Yahoo와 Nasdaq 종가의 중앙 절대 차이를 봅니다(기본 임계 3%). 저점 주 종가가 10주·40주 이평에서 얼마나 떨어져 있는지도 적지만, 이것을 돌파 신호로 쓰지 않습니다.

피벗 돌파와 돌파일 거래량(+40% 규칙)은 **사용자가 피벗과 돌파일을 입력한 경우에만** 브라우저에서 계산합니다. 시드 목록에는 그 필드가 없습니다.

## 스키마

SQLite: `data/schema.sql` describes `data/market.sqlite`. The fetch script builds that file locally. It is not committed, because the database is larger than the host's 100MB file limit. The committed copies are the CSV cache and the viewer JSON.

- `symbols` — 티커, 시장, 통화, Yahoo/Nasdaq 심볼, 겹침 검증 허용 여부
- `price_bars` — `source` (`yahoo` | `nasdaq`), 심볼, 날짜, OHLCV, Yahoo `adj_close`
- `eps` — 회계기말, 제출일, 분기, EPS, 출처. `derived_from_ytd=1`이면 연누적을 차분한 값
- `leaders` — 카탈로그 JSON 원문

CSV 캐시:

- `data/cache/yahoo/{TICKER}.csv` — `date,open,high,low,close,volume,adj_close`
- `data/cache/nasdaq/{TICKER}.csv` — `date,open,high,low,close,volume`
- `data/cache/eps/{TICKER}.json`
- 지수 파일 이름은 `GSPC.csv` (Yahoo 심볼 `^GSPC`)

화면용 JSON은 `web/public/data/`에 있습니다. 리더 목록, 검증 결과, `prices/{TICKER}.json`, `index_gspc.json`.

카탈로그 한 행의 주요 필드:

- `tier` — `core_book_list`, `supplement_post2008`, 또는 `book_chart_extra`
- `ticker_hist`, `ticker_yahoo`, `ticker_hist_verified`
- `data_coverage` — `covers_move` | `covers_move_unverified` | `after_move_only` | `series_only` | `none`
- `data_entity` — `same_company_renamed_or_continuing` | `successor_entity` | `none`
- `move_start_ym`, `move_peak_ym`, `gain_pct`, `duration_weeks`, `gain_basis`, `fit`
- `base_pattern` — 비어 있는 것이 정상
- `notes.ko`, `notes.en`, `confidence`, `sources`

## 종목을 추가하는 방법

시드에 행을 넣을 때:

1. `data/catalog/leaders.json`의 `items`에 객체를 추가합니다. `no`는 고유해야 합니다.
2. `ticker_yahoo`에 Yahoo 심볼을 적습니다. 한국 주식을 나중에 넣을 때는 `005930.KS`처럼 시장 접미사를 씁니다. `market`/`currency`는 SQLite `symbols`에 있고, 기본은 `US`/`USD`입니다. Nasdaq 겹침은 점(`.`)이 없는 미국 심볼에만 시도합니다. KRX는 Yahoo만 두고 비교 시계열은 비웁니다.
3. 패턴을 모르면 `base_pattern`을 빈 문자열로 둡니다.
4. 캐시를 다시 받습니다.

```bash
python3 -m pip install -r requirements.txt
python3 scripts/build_all.py
```

이미 받은 CSV는 유지됩니다. 다시 받으려면 `python3 scripts/fetch_prices.py --refresh`.

화면의 **종목 추가**는 시드 파일을 바꾸지 않습니다. `npm run dev`에서 티커를 입력하면 개발 서버가 `scripts/fetch_one.py`로 Yahoo(와 가능하면 Nasdaq)를 받아 이 브라우저의 localStorage에 넣습니다. 정적 화면에서 API가 없으면 다음을 실행하라고 안내합니다.

```bash
python3 scripts/fetch_one.py AAPL
```

선택 칸(베이스, 피벗, 돌파일)은 비워 둘 수 있습니다. 채우면 우리 분석으로만 차트에 올라갑니다.

공개 페이지는 https://steelrain.github.io/oneil-style-screener/ 입니다. 배포는 `gh-pages` 브랜치입니다. 소스만 바꾼 뒤 페이지를 갱신하려면 `bash scripts/deploy_pages.sh`를 실행합니다. 그 페이지에서는 새 티커 시세를 바로 받을 수 없고, `python3 scripts/fetch_one.py TICKER`로 받아 다시 배포해야 합니다. 브라우저에 저장된 주석은 지워지지 않습니다.

GitHub Actions로 배포하려면 `workflow` 권한이 있는 토큰이 필요합니다. 예시는 `docs/deploy/pages.yml.example`입니다. 그 파일을 `.github/workflows/pages.yml`로 넣고 `main`에 올린 다음, Pages 소스를 GitHub Actions로 바꾸면 됩니다. 지금 토큰에는 그 권한이 없어 워크플로 파일은 저장소에 올리지 않습니다.

매주 월요일 08:00(서울, UTC 일요일 23:00) 시세 갱신 예시는 `docs/deploy/weekly-update.yml`입니다. 같은 권한으로 `.github/workflows/weekly-update.yml`에 복사해 올리면 됩니다. 저장소 설정 Actions → General → Workflow permissions가 **Read and write**여야 합니다. 지금은 기본값이 read라서, 워크플로의 `contents: write`만으로는 `main`과 `gh-pages`에 push되지 않습니다.

## 실행

```bash
python3 -m pip install -r requirements.txt
python3 scripts/self_check.py
python3 scripts/build_all.py
cd web
npm install
npm run dev
```

브라우저에서 `http://127.0.0.1:5173`. 빌드만 확인하려면 `npm run build && npm run preview`.

화면:

- 주봉이 기본입니다. HLC(고가-저가와 종가 눈금), 상승 빨강·하락 파랑, 거래량, 10주·40주 이평, S&P 대비 RS.
- 일봉은 캔들 또는 HLC, 10·21·50·200일 이평, 거래량과 50일 평균 거래량.
- 휠·드래그로 확대/이동. 1년·2년·5년·상승 구간·전체, 날짜 직접 입력.
- 좌우 화살표로 한 봉씩(Shift는 네 봉) 이동합니다. 판독 칸에 OHLC, 거래량 대비, 10주·40주 이격, RS, 그 날짜 이전에 제출된 EPS, Yahoo/Nasdaq 차이를 보여 줍니다.
- 비교 시계열 불투명도, 구간 음영 불투명도, 차이 임계값.
- 내 이미지: 이 컴퓨터에서 고른 그림만 차트 위에 겹칩니다. 불투명도, 가로·세로 배율, 위치 맞추기(드래그)가 있습니다. 파일은 브라우저 안에서만 읽고, 서버나 저장소에 올리지 않습니다. 예제 이미지는 넣지 않습니다.
- 통계 탭은 목록 수치와 재계산, 2차 출처 상태를 모읍니다.

## 한계

- 무료 일봉은 대략 1962년 이후입니다. 그 전 주도주는 이름과 목록 수치만 있습니다.
- 분할·배당·법인 변경 때문에 Yahoo와 Nasdaq이 어긋날 수 있습니다. 임계값을 넘으면 표시할 뿐, 어느 쪽이 맞다고 단정하지 않습니다.
- EPS는 SEC XBRL에 분기 기간 사실이 있을 때만 채웁니다. 없으면 연누적(YTD)을 차분하고 `derived_from_ytd`로 표시합니다. 그것도 없으면 빈칸입니다.
- 보충 종목의 구간은 작성자가 Yahoo 주봉에서 고른 큰 상승입니다. 책의 매수점이 아닙니다.
