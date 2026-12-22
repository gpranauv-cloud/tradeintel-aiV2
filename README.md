# TradeIntel AI 8.2.0 · Pearl

Pearl brings the white, teal and navy interface to the existing single-user TradeIntel service. Install one package. The full package contains the complete source. The patch applies to an unmodified 8.1.0 project.

## Upgrade an existing Railway installation

1. Take a consistent backup of your SQLite database and record the deployed revision. Keep the current volume, mount path, environment variables and app password. The Docker default database is `/data/tradeintel.db`.
2. Unzip the patch over the project root, beside `app.py`. Keep the directory structure. For a clean source checkout, use the full ZIP instead. Include the new intraday.py and ui/desk.js and replace every other file in the patch. Do not delete files absent from the patch. Commit and deploy the files together.
3. Use the existing Docker build, persistent database and single web process. The included Dockerfile listens on port 8000. Keep HTTPS enabled for the secure session cookie. No new keys or database migration are required for 8.1.0.
4. Verify that `/version` returns `8.2.0`. Reload the dashboard. If asked, sign in as `trader` using your existing `APP_PASSWORD`. Check the saved watchlist, alert states, tracked holdings and simulator session before starting anything new.
5. In **PS → Resources** check the operating mode, budget and provider status. Open **Alerts** and check monitoring and delivery independently. If you use push or Telegram, use the notification test on your own installation and confirm receipt on the device.

To roll back, deploy your previous 8.1.0 source with its original UI and the same volume. Keep the backup separate from the live volume.

## Intraday desk · US paper signals

**Overview → Open intraday desk** switches an existing saved preference to **Desk 5m**. Fresh installations use Desk 5m for supported US symbols. Select NASDAQ, NYSE or NYSE ARCA explicitly. Other modes remain in Settings and Analysis. Saving a favorite leaves paid scans off.

1. Configure Twelve Data five-minute OHLCV access and either Finnhub or Alpaca streaming for the chosen symbol. In Resources review mode, credits, real-time subscription capacity and provider status. Development mode blocks external requests. Desk 5m makes no language-model requests. Existing optional AI research and provider charges remain separate.
2. During the regular session, use **Analyze 5m** for a single-symbol check. The first evaluation needs four completed bars (20 minutes) plus 24 completed bars in history for the indicators. Desk 5m fetches one historical frame per cache miss. The global stock search and other tabs can make their own requests. Feed health and the strip reuse observations. If data are delayed, missing, or the instrument doesn't match, check Feed health and Resources before changing any thresholds.
3. The desk compares the latest completed close with the previous range, recovery, trend and volume. VWAP is a volume-weighted approximation from complete regular-session candles. Relative volume compares the last bar to the previous 20 bars, including earlier sessions when needed. The 1m and 15m buttons change the historical chart only. Signals always use 5m. A price touch alone cannot confirm a breakout.
4. **Entry eligible** requires a matching USD trade observed at or after the confirmation close and at most 30 seconds old, within the entry band and above or at VWAP. Setups expire at the next bar boundary or regular close. **Watch breakout** can run a one-time recheck in this visible Overview after the next close. Leaving the view, closing the page or switching stocks cancels the recheck. **Arm entry alert** uses existing server monitoring for a confirmed setup until expiry. Enable background monitoring, automatic alerts and Economy or Active first. Confirm subscription in Alerts. A new qualifying tick is required. Test actual notification delivery separately.
5. **Discover → Scan** checks the selected ticker and up to three eligible favorites, subject to quotas. It can open temporary streams while Discover is visible. It ranks by rule state. Leaving Discover releases additional foreground subscriptions. It does not continuously rescan history. The separate prepared opportunities list uses the plan cache.
6. New simulator setups default to shared precision, Desk 5m, Balanced. Existing sessions keep their saved settings. For a comparable test use the same profile and strategies on both sides. Choose Economy or Active, start a new paper session and check its feed. Each five-minute plan is evaluated on fresh trades until expiration. Data failures, fees, slippage, allocation, daily loss limits and duplicate-entry checks can prevent fills even after an eligible signal. The skip chart groups recorded WAIT decisions by primary reason. Missing trades before evaluation appear in session status separately. No minimum trade frequency is enforced.

**Limits.** This is experimental long-only paper analysis. The app does not route orders. Swing highs provide target references. When no higher swing exists, Balanced and Aggressive may show a modeled target based on stop distance. Conservative requires a swing high. Modeled targets do not predict future prices. Check spreads and execution costs independently. The simulator can carry positions overnight and does not force liquidation on session finish. No live-market, profitability or push-delivery validation is implied.

## New installation or local run

Use Python 3.12. Create a virtual environment, install `requirements.txt`, copy `.env.example` to `.env`, set a strong private `APP_PASSWORD` and a writable persistent `DB_PATH`. Keep secrets and database files out of source control. Start with `python -m uvicorn app:app --host 127.0.0.1 --port 8000` and open `http://localhost:8000` in Chromium. Use HTTPS for remote access. The HTML depends on the running FastAPI service.

A new database starts in Development mode with external requests paused. The preview's sample prices and watchlist are confined to browser tests. To use market data, configure your existing Twelve Data key for historical candles and search, then review the mode and budget in Resources. Finnhub and Alpaca remain optional US data routes. OpenAI research, push and Telegram are optional. Existing operating modes and limits remain in the database.

## Finding your tools

- **Overview** has the clock, search, watch card and full watchlist. Select a ticker to load its data or choose an exchange in search. Saving a heart adds a watch without starting scans. To remove a monitored stock, turn off monitoring first.
- **Analyze** loads the selected stock. The workspace below the watchlist switches between Analysis, Price action and Paper trade. A qualifying US setup can be prepared on an explicit Analyze request. Auto-renew is off by default to limit extra data requests. Non-US research is available in the expandable market context panel.
- **Charts** includes timeframe controls, OHLC candles, price levels and the indicator and provider menu. Watchlist sparklines use cached daily closes. A dash means the app lacks the corresponding observation. Watchlist refresh does not make additional vendor requests.
- **News, Alerts, Portfolio, Discover and Simulator** keep the prior research, delivery log, holdings, scanner, strategy comparisons, prediction validation and journal. The manual paper account and simulator remain separate. The application submits no brokerage orders.
- **Set alert** opens a form for review. Level alerts can match the first eligible quote. Crossing alerts need a prior observed price on the other side. These evaluate observed quotes, separate from candle-close analysis. Hold the remove button for 0.85 seconds to delete a price alert.
- **PS** opens Settings and Resources. On a phone, **More** also opens the additional views. Settings offers Lagoon teal or Iris blue, spacing, corners, mini charts and motion. Reduced motion on the device takes priority.

## Checks

From the source directory, run `python -m unittest discover` and `node test_pro_chart.js`. Optional browser checks require Playwright with Chromium. Set `CHROMIUM_PATH` to a browser executable if needed. Run `python browser_pearl_smoke.py` for a local server, temporary database, login, watchlist, alert creation and removal, responsive navigation and logout. Run `python browser_desk_smoke.py` for the new visual states. The other browser scripts use simulated feeds and local fixtures. They do not confirm provider entitlements or device delivery.

---

<details>
<summary>Archived documentation through 8.0.1. Use the upgrade steps above for Pearl.</summary>

# TradeIntel AI 8.0.0 — Signature Edition

## Upgrade from V7.8.6
Graphite & Sage is the default workspace. Nine navigation tabs, retained professional charts, compact Overview with decision/chart/ticket and lower news/watchlist/session sections, responsive mobile, editorial cached news with original links and local bookmarks. All twelve legacy palettes remain available, plus four professional palettes. Backtest remains internal. Existing application components are integrated rather than replaced with the synthetic design prototype.

### Deployment
Back up the persistent SQLite database before deployment. Copy every patch file to the repository root and commit together (especially Dockerfile and the new Python modules). Alternatively use the full source package. Keep existing Railway variables and /data volume. No new API subscriptions or environment variables required. New tables are created on initialization. Do not delete the existing database.

### Experimental Exploration simulator
Finish the previous session and create a new one with Exploration enabled. Default setup uses five-minute evaluation, 2% virtual risk, 30% allocation cap, 3% daily loss limit; begin with one or two US symbols to limit data usage. This mode uses completed five-minute candles, broader momentum/recovery setups, a 1.0 minimum net reward/risk, and volatility-based targets. It requires fresh observed trades, valid volume and risk/cash checks. When historical requests fail, it may use at least 24 contiguous completed observed five-minute bars from the current session, clearly identified as partial coverage. Trailing and time-based exits are experimental. Arena and multi-horizon validation are disabled for Exploration sessions; existing records are preserved. Paper only; no guarantee of trades, profit or accurate predictions. Existing precision-mode sessions use more frequent plan renewal, subject to quotas. Selected workspace auto-renew runs only while visible after setup analysis; errors back off.

### Manual paper ticket and news
The manual virtual account is separate from both autonomous simulation and tracked real holdings. Starts at $1,000, whole-share long-only, regular market hours, fresh USD observed quote, $0.05 fee and 10 bps slippage. Market and immediately executable limit simulations only; no resting orders. No brokerage execution. Valuation uses last simulated fills, not live equity. News uses provider-cached articles or explicit refresh; publisher images only if supplied, no fabricated sentiment. Upcoming event feed is not connected. Setup quality is rule completion, not win probability. Existing precision rules are not a trained forecast model.

### Validation and limitations
160 Python unit tests and 11 chart-core JavaScript tests passed locally. Browser smoke passed with synthetic fixtures for all nine tabs, four simulator views, a BUY NOW setup, news bookmark/filter and mobile overflow. Browser screenshots use synthetic data and native chart fallback. Live provider coverage, live trade frequency, profitability, Railway Docker deployment and production device testing are unverified. Existing SQLite connection resource warnings may occur. Run `python -m unittest discover -q`, `node test_pro_chart.js`, and `python browser_signature_smoke.py` (Playwright and Chromium required for the last command).

---

# TradeIntel AI V7.8.5 — Intelligence Validation & Strategy Arena

**Upgrade baseline: V7.8.4.** Paper trading only; no real brokerage orders, additional provider subscription or OpenAI calls.

## Deployment
Back up the Railway SQLite volume first. Upload all eight patch files together: replace `app.py`, `index.html`, `simulator.py`, `Dockerfile`, `README.md`, and `browser_simulator_smoke.py`; add `validation.py` and `test_validation_arena.py` (eight files total). **Replace Dockerfile**; it explicitly copies `validation.py`, `strategies.py`, `realtime.py` and all existing runtime modules. The full package is an alternative if earlier modules are missing. Keep existing environment variables, requirements and persistent volume. `/version` must return `7.8.5`. The startup migration adds nullable `parent_id` to `sim_sessions`, two additive tables (`sim_forecasts`, `sim_arena_benchmark`) and supporting indexes. Existing records are preserved. Back up before any schema upgrade or rollback.

## Activate
Finish any existing simulator session (positions are marked, not liquidated). Create a new live session; select one to five eligible US stocks, profile, capital, risk and costs. Check **Enable independent strategy competition** (off by default), select the strategies, and optionally include the equal-weight benchmark. Prospective validation is on by default for new sessions and can be unchecked. The main account plus one separate account per selected strategy receive identical initial capital and profile/risk settings. For four strategies plus adaptive main account, $1,000 each is $5,000 virtual capital, not real capital. The main account is labelled Fixed strategy selection when adaptive selection is disabled. Start explicitly authorizes the session. Pause/finish affect all participants; no separate account controls. Regular US sessions only; Economy/Active and existing provider entitlements apply. Keep background capacity sufficient for the selected universe. Check the Monitoring Centre for fresh data; no fallback to delayed REST prices for live execution.

## Independent competition
The existing strategy engine evaluates the selected universe once per scheduled observation; all participants reuse the same completed-candle data and fresh quote, with strategy-specific eligibility, independent cash, positions, risk, fee/slippage, daily entry guard, stop/target exits and recorded journals. A scheduled shared observation or eligible live event is applied in one SQLite transaction across affected accounts. A failed transaction rolls back the group; events missed during outages or overload cannot be replayed reliably. Individual account returns, closed trades, win rate, realised P&L, sampled drawdown, average win/loss, average hold duration and return/drawdown ratio are available. Entry-trend results group closed trades by the trend recorded at entry. Review notes flag limited samples and frequent recorded WAIT reasons; they do not automatically tune or rewrite strategies. The optional gross equal-weight buy-and-hold curve uses first observed reference prices and subsequent snapshots only when all symbols have observations within 30 seconds. It excludes fees; starting marks can be asynchronous. Rankings are based on observed marks and are not a statistically controlled backtest. Stale marks are flagged; do not interpret them as executable prices. Equity history is sampled, not tick-complete.

## Prospective prediction validation
New sessions can record directional bias (Bullish/Bearish/Neutral) from completed-candle roadmap evidence. Each new eligible completed bar records up to four intraday horizons (5m, 15m, 30m, 1H) when sufficient regular-session time remains. The next-session forecast is the first eligible assessment per symbol/session, evaluated at the next regular opening, not closing price. Only create it when the next opening is before the configured deadline. Forecasts share one directional signal across horizons; they are not separate calibrated probability models. The original evidence, provider, issue time, reference price, direction, due time and version are saved before resolution and unique keys prevent duplicates. Resolve on the first eligible same-provider trade at/after the due timestamp within a 60-second observation window; receipt freshness is at most 30 seconds. A provider mismatch or absent observation results in Missed, not a guessed price. A ±0.15% neutral band is used; a directional forecast with neutral observed movement is Inconclusive. Directional accuracy = correct directional forecasts / (correct + incorrect directional forecasts), excluding neutral forecasts, inconclusive, missed and pending. These exclusions and sample sizes must be considered when interpreting results. Pause and finish mark remaining prospective forecasts Missed. Existing legacy one-hour prediction history is retained separately. New forecasts are not created retroactively. Forecast expiry is processed by the scheduled worker when allowed, so pending counts may lag during pauses/outages. No provider API requests are added for forecast resolution.

## UI and exports
Simulator contains the new strategy competition setup, independent account cards, comparison curve, performance table, rejection and entry-trend review notes, prediction summary, horizon/stock accuracy and recent prediction journal. Existing ten tabs, themes, desktop sidebar, mobile navigation, professional chart and Bull & Bear animation remain. The existing full-session JSON export includes full original forecasts and individual arena journals. The normal UI report caps recent forecast rows and downsamples curves; totals use the saved records. No PDF or CSV reporting introduced in this version.

## Verification and limits
129 Python tests (116 baseline + 13 new) and 11 chart-core JavaScript tests passed. Authenticated FastAPI smoke passed (version, unauthenticated access rejection, login, arena creation, report/export, development-mode start rejection and finish). Desktop and mobile Chromium smoke passed with synthetic fixtures. Python compilation and inline JavaScript syntax checked. Existing SQLite resource warnings were observed in baseline-related tests. Production Railway Docker build, live Finnhub/Alpaca coverage, actual strategy outcomes, physical iPhone and resource usage remain unverified. The arena adds local SQLite and CPU work; keep it opt-in and start with small sessions. Automatic strategy rewriting and statistical out-of-sample testing remain future work; this is forward paper-trading validation, not a profit guarantee.

---

# Historical release notes (previous versions)

# TradeIntel AI V7.8.3 — Autonomous Simulator 2.0

**Upgrade baseline: V7.8.2.1.** Virtual execution only; no broker orders or OpenAI requests are introduced.

## Deployment
Back up the Railway SQLite volume before upgrading. Replace `app.py`, `index.html`, `simulator.py`, `realtime.py`, and `README.md`; add `test_simulator_live.py` and `browser_simulator_smoke.py`. Commit together. Existing Dockerfile and requirements remain unchanged and already copy the modified runtime modules. No new environment variables or services. `sim_day_risk` and an equity-history index are created automatically; existing records are preserved. Verify `/version` reports `7.8.3`.

## Using the simulator
1. Set Resources to Economy or Active; ensure Twelve Data historical access and an eligible enabled Finnhub or Alpaca stream. Configure sufficient shared background capacity under Resources (default five, maximum ten). New live simulation sessions authorize their own background subscriptions even if general background monitoring is off. Held simulator stocks are prioritized, then alert stocks, remaining simulator stocks, portfolio and discovery. Capacity or provider constraints may leave some symbols unmonitored; inspect Resources and the simulator feed status.
2. Finish any existing legacy session if you want a new live session (finishing does not liquidate remaining virtual positions). Existing sessions retain the original scheduled strategy and execution mode. Create a new session with one to five distinct supported US symbols, virtual capital, duration, entry analysis interval, risk, allocation, fees and slippage. Default capital $1,000, five sessions, 15-minute analysis, 1% risk, 20% allocation, 3% daily loss limit. Start explicitly authorizes paper trading. Pause suspends both entries and exits; finish freezes the session. Resume restores monitoring, not any missed fills. Active sessions and positions persist through restarts.
3. Entry analysis continues to use completed Twelve Data hourly candles and the established local breakout strategy. It is scheduled (5–60 minutes), not run for every tick. New entries require a fresh shared live USD observation (maximum 30 seconds), a new completed analysis bar, existing signal confirmation, current price range and stop/target validation, available cash, no stale held marks, and estimated net 2:1 reward/risk after configured costs. If no initial live data arrives, the worker retries the feed check in about 15 seconds without fetching history. No REST quote fallback for new live sessions.
4. Protective stops and targets are checked against each eligible accepted event for held stocks in the regular US session. Ordinary held marks are throttled to two seconds, with equity history sampled no more often than about 30 seconds for ordinary marks (scheduled analyses and orders also record equity). Estimated fills use observed prices adjusted for slippage and fees; a gap can cause a worse fill than the configured stop. The daily entry-loss guard uses observed marked equity and a baseline at the first eligible observation of the US trading day, persists the halt for that day, and does not block protective exits. It is not a guaranteed maximum loss. Drawdown is sampled, not tick-complete.
5. The Simulator tab has the approved workspace arrangement: configuration and controls, four account cards, equity curve, stock monitoring, per-stock last-evaluation checklist, risk panel, positions, scrollable journal, and four performance cards. Prediction validation and prior benchmark statistics remain under additional statistics. Export preserves original evidence. The UI polls local report data every five seconds while visible. Live feed price and last technical decision are separate timestamps; entry checklist is the most recent scheduled evaluation, not a tick-by-tick technical analysis.

## Verification
- 108 Python unit tests (94 baseline + 14 new live simulator tests); 11 existing JavaScript chart-core tests passed locally.
- Authenticated API smoke: unauthorized access blocked, login, mode configuration, create/start/report/pause/finish and shared monitoring demand with mocked market availability; no upstream connections.
- Offline Chromium desktop and 390px mobile UI smoke with synthetic API fixtures; no browser errors. Screenshots are illustrative test sessions, not real trading performance. Physical iPhone, Railway build/resource measurements, Finnhub/Alpaca production events and notification delivery are not verified.

## Limitations
Live streaming is restricted to regular US sessions; extended hours remain advisory. Feed coverage, provider switches, connection gaps and bounded event queues may miss trades; live fills are estimates and not exchange execution. In-memory event caches rebuild from persisted positions at startup. No automatic historical gap repair, chart trade markers, multiple strategies, or advanced prediction-validation engine in this release. Existing TradingView runtime validation remains pending. Existing providers, appearance themes, sidebar, navigation and other tabs are retained. The next planned release is V7.8.4 Multi-Strategy Intelligence. Historical release notes follow below.

---

# V7.7 — Personalised Workspace Edition

Upgrade from V7.6.1: replace `index.html`, `app.py`, and `README.md` in one commit. Existing SQLite database, simulator and provider settings remain unchanged. Verify `/version` returns `7.7.0`. No new dependencies or Railway variables. Back up the persistent volume first.

Settings > Appearance includes twelve palettes, instant preview, Comfortable/Cozy/Compact density, Glass/Solid card styles, 6–28 px rounded corners, optional mini charts and animation preferences. Apply saves to browser localStorage; reset restores Aurora Dark, Comfortable, Glass, 16 px and enabled mini charts/animations. Preferences are device-local, not synchronized. Header Theme opens Appearance instead of the old light/dark switch; palettes use a dark base. Trading colours stay semantic. Appearance preview uses explicitly marked examples, while Overview summaries use saved database records and already retrieved daily candles. No additional external provider calls are needed for these summaries. Existing settings groups remain, including AI mode and daily cap; monitoring intervals still use Railway environment variables. Simulator strategy version stays 7.6.0.

Testing: 37 existing automated backend tests; offline Chromium document rendering and interaction tests with mock API responses and simulated localStorage. Normal browser URL navigation was blocked in this environment, so real browser reload persistence, live data, deployment and physical mobile devices need verification.

# V7.6.1 — Full-width workspace patch

Desktop content now starts immediately after the fixed 190px navigation and fills the remaining viewport. Responsive multi-column layouts preserve existing controls, data, and simulator logic. Mobile retains the V7.6 layout. Replace index.html and app.py from this package; no database migration or variable changes are needed. Simulator strategy version remains 7.6.0 intentionally.

# TradeIntel AI V7.2

Replace app.py, index.html, requirements.txt and README.md together in the existing Railway-connected repository. Back up the volume first. No new secrets. /version returns 7.2.0.

New: provider symbol search (450ms debounce, one-hour server cache), local price levels and current-price assessments, horizon selector (15min/hourly/daily/weekly), prefilled custom alerts, scheduled regular-session countdown in IST. NASDAQ/NYSE use exchange-calendars, NSE uses pandas-market-calendars; unknown calendar states are explicit. Calendar schedules are not live halt or extended-hours feeds. Search and extra candle requests use Twelve Data credits; availability depends on plan. No OpenAI calls for these features. The nearby assessment is technical only, not a personalized holding recommendation. Major breakout remains separate. The new rules are not included in the existing backtester or automated smart signals. Browser push registration issue remains unresolved.

Local checks: Python/JS syntax, synthetic near-level rules, NASDAQ calendar and crypto/unknown states; Chromium with mocked fetch at widths 320/390/1280, all eight tabs, search selection and no horizontal document overflow. Live provider, NSE calendar dependency and real iPhone tests pending.

## Previous documentation
# V7.1 UI parity update

Replace app.py, index.html and README.md together if V7 is already installed; the complete eight-file release is also included. No new variables or database migrations. `/version` returns `7.1.0`. Back up the Railway volume first. Mobile navigation is fixed at the bottom and scrolls horizontally to Discover, Backtest and Settings. News cards require structured research; older reports remain available in an expandable section. Existing research may be cached until the configured interval expires. The news prompt clarifies unspecified exchange and requests plain field labels. Browser tests used mocked API responses at 320, 390 and 1280 pixels; native Safari, real API calls and push delivery are not verified. This update does not repair push registration or change trade rules.

# TradeIntel AI V7 — Personal market terminal

Release `7.0.0`. Private single-user research application. No brokerage connection or automated orders. Financial data and signals can be late, incorrect or unavailable.

## Upgrade Railway from V6.1
1. Back up the attached SQLite volume before upgrading. Keep the same service and `/data` mount.
2. Upload all eight files in this package to the root of the repository actually connected to Railway, in one commit if possible. Do not upload the ZIP, `.env`, database, or credentials. `.env.example` contains placeholders only.
3. Keep `APP_PASSWORD`, `DB_PATH=/data/tradeintel.db`, `TWELVE_DATA_API_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `SCAN_SECONDS`, `NEWS_SECONDS`, `NEWS_DAILY_LIMIT` and existing optional push/Telegram configuration. Port 8000. No mandatory new variables. Optional `PRICE_ALERT_SECONDS=120` (minimum 60 seconds); it is a delay between cycles, not a guaranteed quote frequency. Keep exactly one replica.
4. Confirm the latest deployment is successful. Open `/version`: expected `{"version":"7.0.0","authentication":"session-cookie"}`. Then open `/login`, username `trader`, existing APP_PASSWORD. Refresh the browser or reinstall the iPhone PWA if needed. Do not disable authentication.
5. In Settings select Free, Hybrid or Full. Hybrid is the default for this release: background AI research only on qualifying technical signals; manual research is permitted. Full checks enabled watchlist stocks on scheduled scans, subject to caching and daily request cap. Free makes no OpenAI calls; previous saved research remains viewable. Choose a daily cap of 3 or less initially; the effective cap cannot exceed NEWS_DAILY_LIMIT. Counts include attempted requests and are not dollar limits. Opening a news tab reads cached results only. Check actual charges on the OpenAI usage dashboard.
6. Search a symbol and optionally exchange. Overview loads latest available quote and daily technical analysis, then the multi-timeframe radar; tabs share the committed selection. Chart analysis supports daily, weekly, monthly and complete calendar-year candles. Older versions of cached news appear as full research rather than structured cards until refreshed. News cards use AI-formatted fields and original retrieved source links; verify the source, dates and relevance yourself.
7. Enable watchlist monitoring in Overview. Alerts tab supports independently monitored custom price thresholds (above/below, once/recurring). The first provider quote establishes a baseline and does not fire. A subsequent distinct, ordered provider quote must cross the threshold. Already-crossed conditions are not immediate alerts. Polling may miss intracycle crossings and delayed/stale quotes. The alert history is saved before push/Telegram delivery. Enable push on each supported device and use Test alert to verify delivery. iPhone requires compatible iOS Home Screen web app and permissions. Push is best effort, not a substitute for brokerage stop orders.
8. Discover scans a preset universe of 19 symbols, one per background cycle, each at most once per day. It ranks technical candidates and filters by market and local currency price. It is not a market-wide or news-ranked scanner. Add a candidate to the watchlist for automatic research. Portfolio holdings are manual; refresh valuations explicitly. Currency totals remain separate, incomplete quotes are marked.
9. Backtest: select ~3, ~6 or ~9 months (subject to available 250 daily candles and 60 warmup candles), strategy, capital, stop, target, max holding sessions and per-side fees/slippage. Long-only fractional positions use next-open fills for close-based signals. Stop and target orders are simulated using daily high/low and open; gaps use open, stop wins ambiguous same-bar touches. No historical news, dividends or guaranteed execution; no independent validation. Buy-and-hold comparison is gross. Use adjusted data where appropriate; provider corporate-action conventions vary. Max drawdown uses end-of-day equity.

## Run locally
Python 3.12 recommended. `pip install -r requirements.txt`. Set environment variables from `.env.example` without committing secrets. `uvicorn app:app --host 0.0.0.0 --port 8000`. Use HTTPS for session cookies and PWA push. Railway Dockerfile provides production startup.

## What is retained
Existing database tables, password sessions, holdings, watchlist, news cache, scanner, push keys and subscription records. Migration adds `price_alerts` and uses existing config table. New trade plans use the larger of latest completed close or resistance plus a volatility buffer, a support/ATR-derived invalidation, and a hypothetical 2R target; no plan without sufficient history. A 2R target is a construction, not proof of achievable upside. Confirm against latest quote and news.

## Validation and limitations
Local FastAPI tests with synthetic market data passed for login/logout, unauthorized access, cross-origin rejection, watchlist, trade-plan ordering, one-time/recurring price-crossing logic, settings, portfolio and backtest. Python and JS syntax checks passed. Browser rendering and real iOS/push delivery, live OpenAI/Twelve Data requests, actual Railway deployment, and provider rate limits have not been validated in this environment. The configured price cycle can take longer with multiple symbols; automatic and manual requests share API quotas. News model formatting and citations may vary. Alert preferences for news/technical alerts remain the existing combined watchlist toggle, not separate per-event filters. No paper-trading order simulator or full-market discovery is included in this release.

## V7.3 — API Resource Manager

Upgrade by backing up the existing `/data/tradeintel.db` volume, then replacing all release files together. `arm.py` is NEW and the Dockerfile must copy it. No new credentials or environment variables required. Single Uvicorn worker and one Railway replica only. Existing application tables are preserved; four ARM tables are created automatically.

**First boot defaults to Development (0 credits)**. In Resources, choose Manual (up to 100/day), Economy (up to 250/day), or Active (up to 750/day), set the budget and save. Independently enable automatic monitoring and alert polling if needed. Existing watchlist/alert/discovery switches also apply. Manual mode does not poll or automatically fetch on initial page load; explicitly select a ticker or refresh to request data. Development blocks new Twelve Data and OpenAI research calls, but does not stop Railway or unrelated notification tests. Previously cached data may be displayed; no synthetic prices are presented as live. In-flight requests may complete.

- Shared SQLite cache stores provider responses by normalized endpoint, symbol, exchange, interval and other query parameters. Quotes TTL 5 minutes (2 in Active), search 24 hours; candle TTL 15 minutes / 1 hour / 6 hours / 24 hours by timeframe. These are TTLs, not exact exchange candle-boundary refreshes. Closed-market cached quotes can be displayed as stale; expired quotes are not used for alerts or nearby trade plans. No guarantee of live or real-time provider data.
- Requests are serialized within a single process, duplicate concurrent requests reuse cache, and durable reservations are committed before outbound I/O. Local counters assume one credit for each single-symbol quote, time series or search request, including failures; no multi-symbol batching. Rolling 60-second ceiling 7, UTC daily ceiling 750, lower per-mode ceiling. Provider 429 conservatively pauses until midnight UTC (05:30 IST); zero credits-left header pauses for 60 seconds. No automatic retries. No queue; requests denied by budget must be retried manually later. Account-wide credit consumption from other apps is not reflected in these counters.
- Economy background alerts at least 15 minutes apart, Active at least 2 minutes, technical scan default 60 minutes (existing SCAN_SECONDS override still applies). Closed/unknown exchange schedules skip background calls when market-hours protection is on. Specify the exchange for watchlist stocks. Crypto BTC/USD and ETH/USD with blank exchange are recognized. Alert checks may miss short crossings. No auto front-end quote refresh or auto all-timeframe loading. Use Analyze all timeframes explicitly.
- API usage audit records feature, endpoint, symbol, timestamp and result without keys. Persistent data and logs are currently not automatically pruned. Review provider caching/retention rights before production use. Search cache reused across filters; no full local instrument directory or fixture simulator in this release. Provider daily reconciliation, priority queue, final session refresh, incremental candle updates and live integration tests remain future work.

Tests: `python -m unittest -v test_arm` (mocked external responses; no real API key required). `python -m py_compile app.py arm.py`.

Background discovery/technical scans are blocked when the final 20% of the local daily allowance remains, reserving it for alerts and foreground operations. This is a coarse budget reservation, not a priority queue. Browser layout checks use actual HTML with mocked fetch responses (320, 390, 1280 px); live Railway deployment and physical iPhone verification remain pending.

## V7.4 — Multi-provider edition

Upgrade all files together, including the new `finnhub_provider.py` and Dockerfile. Back up `/data/tradeintel.db` first; existing records and ARM settings are retained. Four additive `finn_*` tables persist provider settings, cache, audit and cooldown. Existing V7.3 modes are retained on upgrade (not reset); switch to Development before upgrading if no outbound traffic is desired. A new database defaults to Development.

Set `FINNHUB_API_KEY` as a secret Railway variable (never commit a real key). Keep `TWELVE_DATA_API_KEY` and existing variables. In Resources, enable Finnhub and save its independent budget. An explicit NASDAQ, NYSE, NYSE ARCA, AMEX or NYSE AMERICAN selection routes eligible plain US tickers' quotes to Finnhub when enabled and keyed. Blank exchange, unsupported instruments and non-US quotes use Twelve Data. Some exchange calendars are not supported by the existing scheduler; those automatic checks remain paused. Finnhub quote results do not contain the full company name; ticker is displayed. Charts, symbol search, scans' historical analysis and backtests remain Twelve Data. Provider errors do not trigger automatic cross-provider fallback. To intentionally use Twelve Data quotes, disable Finnhub in Resources. Provider change resets the next alert observation baseline to avoid a false crossing. Quotes older than 15 minutes during a scheduled open US session are flagged stale for Finnhub and rejected by price alert/nearby analysis logic.

The News tab contains a separate Finnhub headline feed. Opening it reads cache only; Fetch headlines requests the last seven days (cached for four hours). No sentiment is assigned and no OpenAI request is made by this operation. Existing AI Research news remains separate. The Finnhub API may return delayed data or deny datasets according to account entitlements. Verify actual quote and news access with one symbol in Manual mode before enabling automatic monitoring. Provider source and timestamp appear in the quote header.

Finnhub local caps default to 300/day and 30/rolling minute; effective daily limits are additionally clamped to 0/100/300/3000 for Development/Manual/Economy/Active. User-configurable ceiling is 3000/day and 50/minute. These are application safety budgets, not provider subscription limits. Twelve Data counters remain independent. Failed attempts are conservatively counted, cache hits do not consume calls, HTTP 429 triggers a 60-second cooldown. No automatic retry. All counters are local to this deployment and cannot account for other API consumers. Emergency Development mode applies to both providers and AI; in-flight calls may finish. Manual mode prevents cold startup calls but selection/explicit interactions may make live requests.

Validation: `python -m unittest test_arm test_finnhub -v` (20 tests with mocked responses); Python/JS syntax; Chromium HTML rendering of Resources and News at 320, 390 and 1280 px using injected mock fetch. Live endpoints, Railway deployment and real iPhone Safari are not tested. No WebSocket, Finnhub fundamentals, earnings calendar, automatic failover or Finnhub search integration in this release. Caching remains subject to provider terms. Keep deployment single-instance; existing V7.3 limitations remain.

## V7.5 — Visual Trading Intelligence
Replace app.py, index.html, Dockerfile, README.md and add visual.py and test_visual.py (or upload the entire release). Existing database, provider keys and resource settings are unchanged. Back up the SQLite volume first. `/version` should report 7.5.0.
The existing nearby-plan endpoint now includes a roadmap calculated from the same quote and completed candles; no additional upstream request is introduced. Confirmed local pivots and recent extremes are clustered by ATR and relative price, up to three zones per side. A directional bias requires at least two aligned technical checks and no opposing check; otherwise neutral. Scenario paths are conditional observed levels, not calibrated predictions or a time forecast. Missing levels are not fabricated. Both Overview and Charts show the roadmap, scenarios and alert shortcuts. Tests: `python -m unittest test_arm test_finnhub test_visual`. Provider data freshness, plan permissions and live deployment still require verification.

# V7.6 — Premium Dashboard & Autonomous Simulator

Cumulative upgrade from V7.5. Keep the existing Railway service, environment variables, `/data` volume and SQLite database. Back up the volume before upgrading. Upload every release file in a single Git commit; do not deploy an intermediate commit with missing Python modules. Docker copies `simulator.py` as well as the existing application modules. For the V7.7 release, verify `/version` returns `7.7.0`.

## Simulator

1. In Resources, enable Finnhub and set Economy mode (or Active). Save each configuration. The simulator is independently activated by its own Start control; ordinary automatic scan, discovery and price alert switches are not required. Both `FINNHUB_API_KEY` and `TWELVE_DATA_API_KEY` are required for new/resumed runs.
2. Select Simulator (last tab), choose 1–5 distinct US tickers with explicit NASDAQ/NYSE/NYSE ARCA exchange, virtual starting capital, testing period (1–30 scheduled trading sessions), observation interval (5–60 minutes), allocation/risk caps, fee and slippage. Create the session, then Start. No broker or real order interface exists.
3. Paper entry uses the same V7.5 `nearby_plan` / `timeframe_analysis` / `roadmap` functions on completed hourly candle data. Entries require BUY WATCH, observed stop/target, at least 2:1 reward/risk after assumed slippage, available cash, and a new completed bar. The target is the existing current-price upside reference (`buy` in the nearby plan), not the longer-distance breakout target. Fractional long-only quantities are rounded down. A session can legitimately make zero trades. Exits use observed protective stop, target or technical REASSESS. A protective exit may still be simulated using a fresh quote and stored stop/target when candle analysis is unavailable.
4. Actual quote observations use Finnhub, with no fallback to Twelve Data for simulator quotes. Observations must be USD, during regular market hours, nonduplicate and no older than three minutes. Delayed data may prevent execution. Candles use Twelve Data through the shared gateway. No new OpenAI analysis is required. The existing rate limits, cache, cooldown, mode checks and final 20% background reserve apply. Example: 5 stocks, 15-minute observations, 390-minute regular session = up to roughly 130 quote requests, plus candle requests, before sharing cache or budgets. A 5-minute cycle would need up to ~390 quote requests, so Economy's 300-call maximum is insufficient for an entire such session; choose Active and adjust the Finnhub budget deliberately. No actual provider usage was measured in testing.
5. A background worker persists paper state on the Railway volume; a stopped service or closed market cannot observe missed prices. Pausing retains positions, and the selected end date is not extended. Finishing (including scheduled expiry) marks remaining positions at last observed prices instead of creating fictitious liquidations. Paper P/L is mark-to-market and may use stale marks when no fresh quotes arrive. Fill estimates use the observed price with configured slippage/fees, not actual order-book executions. Risk caps do not prevent larger losses on gaps.
6. Journal shows trades, positions, decisions, predictions and original evidence. Every virtual buy/sell is written transactionally with quantity, quote, estimated fill, fee, reason, server decision timestamp, original quote timestamp inside evidence, technical snapshot, and strategy version. Sell records include prior position and realized P/L. Export full session JSON to retrieve all records; standard view is capped for performance. Prediction tracking records directional bias for each new completed bar when a one-hour horizon fits inside the session; outcomes use the first observed quote at or up to 15 minutes after the due time, ±0.15% inconclusive band. Missed/inconclusive/pending observations are excluded from decisive accuracy; end-of-session unresolved predictions are marked Missed. This is not a calibrated probability. The gross hold comparison uses equal weights and first/last observed prices per symbol, which may not share identical timestamps. It is approximate and excludes fees.

## UI

Original nine tabs remain in order; Simulator appended. Responsive desktop sidebar and horizontally scrollable bottom navigation. Alert history has filters and expandable evidence. Discover shows compact scrolling cards, relative-volume graphics, and mini closing-price charts for newly scanned datasets. Backtest uses a guided four-step wizard around the existing historical engine; selected stock remains the global stock. Existing supported strategies and periods retained (no invented strategy logic or arbitrary custom dates). Win-rate ring and equity curve use computed results. Charts retain actual OHLCV, support/resistance, EMA overlay, zoom and candle inspection, plus existing price roadmap and market direction diagrams. Settings separates appearance, monitoring, notifications, AI and system; monitoring intervals remain Railway variables, notifications are managed in Alerts. Resources groups provider cards, configuration, and request audit; OpenAI counters are local request counts, not dollars. No independent AI technical-analysis feature was added.

## Validation and limitations

Run `python -m unittest test_arm test_finnhub test_visual test_simulator -v`. Tests use temporary databases and mocked/synthetic observations; no provider keys or live credits required. Live provider entitlements, actual price freshness, Railway Docker deployment and real iPhone Safari need verification. Only one Railway replica is supported for automatic workers. This is a development-grade paper trading simulator, not a broker, proven investment strategy, production order-management system, or full historical simulation of its paper-trading rules. Provider data storage must comply with applicable subscription terms. All tables are created on startup without replacing existing application tables.

## V7.8.0 — Live Market Edition, phase 1

Upgrade together: app.py, index.html, live_stream.py, requirements.txt, Dockerfile, README.md, test_live_stream.py. Existing SQLite data is unchanged. One Railway replica/worker only. Existing FINNHUB_API_KEY remains server-side. Select a supported US exchange explicitly (e.g. LAES / NASDAQ), enable Finnhub and choose Manual, Economy or Active mode. The live price panel opens an authenticated SSE connection to the app, which shares one upstream Finnhub WebSocket. Development mode, provider disable and provider cooldown block streaming. No per-tick REST calls; initial historical/quote requests still use their existing budgets. The stream is foreground-only, pauses when the page is hidden, and may receive delayed or sparse trades depending on entitlement. The separate historical quote and analysis are unchanged. Price status is receiving, awaiting, stale (>30 seconds), reconnecting, or disabled; a stale trade is not a live price. No new strategy, simulator execution, portfolio valuation, alerts or candle aggregation is connected to the stream in phase 1. No claims of consolidated exchange coverage or exact TradingView parity. Test actual market feed on deployment; no API key required for offline tests. Do not share API keys in chat. Run python -m unittest discover -q. Roll back all changed files together if necessary; no migration needed.

## V7.8.1 — Live candlesticks (Phase 2A)

Upgrade from V7.8.0: replace app.py, index.html, live_stream.py, Dockerfile,
requirements.txt and README.md; add live_candles.py and test_live_candles.py.
The requirements include the FastAPI/Starlette dependency hotfix.

Select a US ticker with explicit exchange, then open Charts. The new live panel
uses the existing selected-stock SSE connection, showing observed Finnhub OHLC
and feed-specific volume in 1m, 5m, 15m, 30m and 1h buckets. All ticks accepted
by the upstream engine are aggregated server-side, not sampled from browser
updates. Switching live intervals uses the same received series. Up to 120
buckets per interval are held in memory; no new REST calls or migrations.
Missing buckets are not fabricated. Initial/reconnected buckets can be partial;
observed trade condition filtering and consolidated volume are not guaranteed.
Series reset on disconnect, last subscription release or disabling the stream;
no historical backfill. Historical analysis and existing chart remain separate.
The browser must remain visible and streaming enabled. No changes to alerts,
portfolio, Discover or simulator execution in this subrelease. Live entitlement
and deployment must be verified with a real account during market hours.

## V7.8.1.1 — Streaming Reliability Edition

Upgrade from V7.8.1 in one commit: replace `app.py`, `index.html`,
`live_stream.py`, `live_candles.py`, `README.md`, `test_live_stream.py` and
`test_live_candles.py`; add `test_stream_reliability.py`. No new dependencies,
Railway variables, database migrations, providers or OpenAI calls. Retain the
V7.8.1 pinned FastAPI/Starlette requirements and existing Dockerfile. Single
Railway replica/worker only. Keep the old release as rollback; replace these
files with their V7.8.1 counterparts and remove the new test to roll back.

Observed trade candles are now retained in memory across subscription release,
policy pauses and upstream disconnects. Cache is bounded to 32 symbols, 120
buckets per symbol per interval, with candles older than 24 hours hidden.
Process restarts clear this cache. Delayed valid trades up to 24 hours old may
update observed candles; event-time ordering preserves open/close and prevents
older events from overwriting the latest quote. A cached price does not become
live again until a new eligible event arrives after resubscription/reconnection;
30 seconds remains the displayed freshness threshold. Invalid volume is counted
and replaced with zero. No complete exchange-volume or deduplication guarantee:
Finnhub messages do not provide a universally unique trade ID in this adapter.
Historical analysis is unchanged; no missing bars are fabricated. Long gaps are
visually compressed in the observed chart. Background subscriptions, unified
historical/live chart and historical backfill are deferred to later releases.

Resources > Live stream shows selected-symbol subscription send status (not an
acknowledgement), raw/accepted/rejected events, rejection reasons, delayed and
out-of-order counts, invalid volume, last trade time/delivery delay, connection
message count, malformed/unmatched events, reconnects, last upstream message,
and last sanitized provider/connection error. Counts are process-local and reset
when a cache record is evicted or the server restarts. No full raw messages or
credentials are stored. `/api/live/status?symbol=LAES` provides a read-only
snapshot without opening a second WebSocket; authentication remains required.

### Acceptance test during regular US trading hours

1. Deploy and confirm `/version` or header reports 7.8.1.1. Keep Finnhub enabled
   and use Manual, Economy or Active mode. Do not open a separate upstream
   WebSocket with the same key.
2. Select NVDA/NASDAQ and observe 1-minute candles and Resources diagnostics for
   several minutes. Verify raw counts increase, accepted trades produce candles,
   and no unexpected rejection reasons appear.
3. Repeat for LAES, SLNH, SOFI and AAPL; compare trade timestamps with another
   source, keeping feed coverage differences in mind. Zero raw trades with a
   sent subscription does not prove an entitlement issue; check provider error,
   last message and active market status. Raw positive/rejected positive points
   to validation. Raw positive/accepted positive with absent chart indicates
   chart pipeline or an old/evicted bucket.
4. Switch back to an earlier stock and check cached candles remain. Pause/resume
   and briefly interrupt network; verify cached candles persist, last known price
   is not presented as live while reconnecting, and new events resume updates.
5. Check Railway logs and resource graphs; verify no unexpected REST credit
   increases. Repeat on iPhone. No live account tests were run for this package.

Offline tests: `python -m unittest discover -v` (57 tests including mocked
reconnection and delayed/out-of-order trades). Also run `python -m py_compile
*.py`; JavaScript syntax can be checked by extracting inline scripts and running
`node --check` on them. These tests do not establish real feed coverage or
production reliability. No live trading, alerts, portfolio or simulator changes.

## V7.8.1.2 — Unified Data Engine & Alpaca Evaluation

This is a staged, backwards-compatible foreground streaming router and evaluation
release. Existing Finnhub REST quotes/news, Twelve Data historical/Indian routing,
alert/portfolio/discovery jobs and simulator rules are deliberately unchanged.
It does not install a broker or submit paper/live orders. Existing database records
are retained; startup adds three tables for configuration, history usage and cache.

### Deploy

Replace `app.py`, `index.html`, `Dockerfile`, `README.md`, `.env.example`; add
`data_engine.py` and `test_data_engine.py`. Use a single commit. Keep existing
requirements and Railway variables. Back up the persistent SQLite volume as usual.
The Dockerfile must be updated to copy the new module. Confirm `/version` is
`7.8.1.2`. Alpaca is off by default and the default foreground stream is Finnhub.

Optional: create an Alpaca paper-only account with Basic market data access. Store
`ALPACA_API_KEY` and `ALPACA_API_SECRET` in Railway Variables (never GitHub or chat).
No funding, paid feed, broker order endpoint or extra OpenAI usage is necessary.
In Resources > Unified data engine, enable Alpaca, save, and use Active mode for a
market-hours comparison. Development mode prohibits outbound Alpaca requests.

### Evaluation

Select an explicit US exchange and symbol, then open Resources. Start comparison
and keep the page visible for 60 seconds. Repeat for NVDA, AAPL, LAES, SLNH and SOFI.
The comparison uses the existing shared Finnhub connection and at most one Alpaca
IEX connection, with one concurrent comparison per server. It measures raw and
accepted trade counts during the window, first observed trade time (sampled at
~1s intervals), last delivery delay and fraction of samples with a fresh trade
received during the run. Sparse trades do not alone establish a provider defect.
Stop closes the test subscription; results are transient and not persisted. A
cached last price may predate the run; raw counts start at the test baseline.

The preferred stream defaults to Finnhub. Select Alpaca to use it directly.
Automatic or controlled fallback subscribes to both allowed feeds and retains the
current feed while it is fresh (30s threshold); it selects a fresh alternative if
needed. Each feed maintains its own bounded cache; candle series and prices are
replaced on provider change, never merged. This is foreground routing only and
not a claim of consolidated prices or complete exchange volume. Alpaca subscription
acknowledgements and unapplied trade corrections/cancels are exposed in diagnostics.
Observed candles are not provider-certified OHLCV. Duplicate/corrected trades can
still affect observed volume. New subscription cap defaults to 10 distinct Alpaca
symbols (existing leases are not forcibly removed when lowering the cap). The
existing 30-client-reference limit per stream remains. No per-tick REST requests.

### Historical sample

Enable separate IEX historical evaluation and choose a supported timeframe.
The sample endpoint retrieves up to 250 split-adjusted bars using explicit IEX
feed, sorts oldest first, validates OHLCV, returns sample analysis, and caches
up to 128 datasets for five minutes. This sample does not replace the existing
technical analysis, backtest, alert or simulator data source. Local default caps
are 100 REST calls per UTC day and 20 per rolling minute, with durable reservations
before network requests and a 60s cooldown on HTTP 429. A failed request consumes
one reservation. No automatic cross-feed historical fallback is enabled. Missing
credentials and Development mode block access. No new network calls occur unless
Alpaca is enabled and explicitly used. Basic feed coverage is IEX only; access to
broader consolidated US real-time data is not included.

### Tests and limits

Run `python -m unittest discover -q` (68 tests in the local release build).
Local mocked provider and API smoke tests, Python compilation and JS syntax checks
passed. No live credentials used; browser, Railway and real-market tests remain.
No live quote routing to background jobs, persistent candle history, gap recovery,
consolidated candles, native minute-bar stream, bid/ask fills, or Indian feed
integration is introduced here. Provider selection is not automatically ranked
from evaluation results. No paid plans or new subscriptions were purchased.

## V7.8.1.3 — Professional Charting Edition

Upgrade from V7.8.1.2. The Charts tab follows the approved professional workspace:
price/source header, OHLC cards, compact timeframe and indicator toolbars, one
continuous chart, manual drawing controls, data health and existing analysis
and price roadmap below. Existing desktop sidebar, mobile bottom navigation,
appearance palettes and Bull & Bear animation are retained.

### Deployment

Replace `app.py`, `arm.py`, `data_engine.py`, `index.html`, `Dockerfile` and
`README.md`. Add `charting.py`, `pro-chart.js`, `native-chart.js`,
`test_charting.py`, `test_pro_chart.js`, and optional `browser_chart_smoke.py`.
Upload all 12 files in one commit. Keep `requirements.txt`, the Railway variables,
SQLite volume and all other modules unchanged. Dockerfile changes are required.
No new database tables or subscriptions are introduced. Verify `/version` reports
`7.8.1.3` after the deploy. Use a previous known-good release/commit for rollback.

### Renderers

The Docker build attempts to install the pinned `lightweight-charts@5.0.8`
package using an isolated Node asset stage; the production Python container
serves its JS, license and NOTICE locally. The authenticated browser does not
load third-party scripts directly. If npm is unreachable or assets cannot be
copied, the build deliberately retains a first-party Canvas renderer (with a
visible native-renderer label). The Canvas implementation supports drag/pinch,
wheel zoom, crosshair, overlays, drawing and responsive expanded view. It is
not TradingView software. If professional rendering fails, legacy charts remain
available. TradingView Lightweight Charts™ is Apache 2.0 licensed;
Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/.

### Chart and market data

- Historical frames: 1m, 5m, 15m, 30m, 1H, 4H, 1D, 1W, 1M and 1Y (provider
  entitlement and adequate data required; Alpaca history does not support 1Y
  in this application). Historical time is canonicalised from exchange/provider
  timezone; unknown naive intraday timestamps are excluded from the new renderer.
- Live observed candlesticks: 1m through 1H. The 4H, daily, weekly, monthly and
  yearly views remain historical; a live price can still appear in the header.
- Historical source defaults to Twelve Data; select Alpaca IEX if enabled in
  Resources and historical evaluation is permitted. Existing technical analysis,
  entry/exit levels, simulator, backtest, alerts and portfolio continue to use
  existing data routes. Indicator values on the professional chart are computed
  independently per displayed source segment; overlays from technical analysis
  are labelled separately. EMA 9/21, optional EMA 50/200, volume, RSI and MACD
  histogram, support/resistance and entry/exit/target overlays are available.
- Select the shared live preference in Charts or Resources. Alpaca remains
  opt-in; settings preserve existing budgets and fallback policy. No brokerage
  orders or new background subscriptions are created. The chart reuses the
  existing SSE feed; incoming changes use incremental series updates unless
  history, source or an older bar changes, when the affected series is replaced.
- Historical bars and live observed candles remain **distinct, non-overlapping
  series** even when displayed together. When an observed bar overlaps a
  potentially forming historical bar at the same timestamp, omit the provisional
  historical bar rather than combining OHLC or volume. Other overlapping
  observations are excluded from display. Price line and source labels expose
  live observed quotes independently. Provider-specific volume is not consolidated
  volume, and incomplete or delayed trade data is possible. Missing intervals
  are not invented; chart logical spacing may compress gaps. Reload history is
  manual and respects existing caches, quotas and provider entitlements; no
  automatic gap repair or permanent live candle persistence is implemented.
- Desktop and mobile drawing levels/trendlines are session-only, reset on
  symbol/timeframe/history-source changes. Expand uses an in-page overlay.
  Candle countdown is shown for a fresh observed forming bar only. VWAP and
  Bollinger Bands are deferred. Native fallback and actual LWC can differ in
  rendering and gestures. Existing background monitoring behavior is unchanged.

### Validation

77 Python unit tests (`python -m unittest discover -q`), including nine new
chart timestamp/validation tests; 11 JavaScript chart-core tests
(`node test_pro_chart.js`); Python compilation and JS syntax passed locally.
Offline Chromium integration smoke (`python browser_chart_smoke.py`, optional
Playwright and `/usr/bin/chromium`) uses synthetic HTTP/SSE fixtures and exercises
the native renderer, chart controls, indicators, source switching, expansion,
mobile viewport and navigation. The library download was blocked in the local
build environment: actual Lightweight Charts runtime and Docker image build
were NOT verified. Validate Railway build logs, chart attribution, real feed
coverage, desktop and physical iPhone, and gap behaviour during active markets.
No credentials, production database or live orders are included.

## V7.8.2 — Full Real-Time Integration (initial release)

Upgrade from V7.8.1.3: replace app.py, index.html, live_stream.py, Dockerfile, README.md; add realtime.py, test_realtime.py, browser_realtime_smoke.py. Commit together. No new dependencies, API credentials, Railway service, or SQL schema migrations. Existing config table stores monitoring preferences. Back up the production SQLite volume before upgrading; these ZIPs contain source only.

### Activation
1. Deploy the complete patch and verify /version reports 7.8.2.
2. Resources → Configuration: choose Economy or Active and enable Automatic price alerts if wanted. Save.
3. Resources → Providers: locate Real-time monitoring centre, enable background monitoring, select USD portfolio and/or Discover monitoring, and save. Default disabled; default cap five, configurable 1–10. Discover also needs its existing automatic-discovery and resource permissions.
4. Test during regular US market hours. Use explicit US exchanges and verify fresh observed trades for each symbol. Alerts require an initial baseline and a subsequent threshold crossing. Do not interpret missing or stale trades as evidence a threshold was never crossed. Test notification delivery separately.
5. Check queue drops, notification drops, monitored symbols, feed source, freshness and Railway CPU/RAM. Disable background monitoring to return to existing periodic REST alert monitoring. Development mode blocks background activity; a policy cache may delay event processing shutdown by up to about one second, reconciliation releases subscriptions on the next cycle (nominally five seconds).

### Scope and constraints
- Shared existing Finnhub/Alpaca upstream subscriptions; no additional REST calls for background live monitoring. A bounded 4096-event in-memory queue receives individually accepted non-out-of-order observations. Reconciliation prioritises alerts, then USD holdings, then cached bullish discovery candidates, within cap and existing provider capacity. Stale or unavailable observations never count as fresh portfolio valuations. Alerts establish a new baseline on provider change, reconnect, extended gap or detected overflow; brief crossings can be missed during outages, queue overflow or provider gaps. No guarantee of exchange-complete tick coverage. Background provider selection is sticky within the monitoring engine; foreground charts may independently select a different valid feed. No broker orders.
- While background monitoring is enabled, eligible US price alerts are exclusively handled by the live engine. Those outside the cap or without live feed coverage do not silently fall back to REST. Non-US/unsupported alerts retain the existing REST path. Regular US session only; unsupported exchange calendars are not monitored. Alerts need existing resource permission. Portfolio groups currencies separately and marks incomplete totals. Existing manual portfolio quote refresh remains available. Discover updates prices of shortlisted candidates only, not their technical signals. Simulator rules/data inputs and historical analysis remain unchanged; integration with simulator execution is deferred to V7.8.3.
- Alert events persist in SQLite; push/Telegram delivery uses a bounded in-memory notification queue (128), not a durable outbox. Delivery can fail or be lost on restart; event history remains. Notifications are not guaranteed. Background subscriptions/observations reset on server restart and are restored from saved preferences/holdings/alerts. Existing native chart remains available; TradingView runtime still requires deployment validation.
- UI reads local monitoring snapshots every three seconds on relevant visible tabs. No new paid API subscriptions or OpenAI calls. Actual hosting load is unmeasured; SQLite writes on threshold transitions and coalesced same-side observations may still be substantial for active alerts. No production or actual market tests performed. Single-process deployment required as before.
- Local tests: 87 Python unit tests (77 previous, 10 new), 11 existing JS chart-core tests, authenticated TestClient smoke, offline Chromium chart and monitoring smoke with synthetic API/stream fixtures. Not a substitute for Railway build, real provider, physical iPhone or push delivery tests.

## V7.8.2.1 — Market session clock update (2026-12-08)

The regular-session calendar is unchanged: Nasdaq/NYSE 09:30–16:00 America/New_York, and Indian equity sessions use their exchange calendars. The Nasdaq clock now includes an advisory for the extended schedule effective 2026-12-06: overnight 21:00–03:55 ET (next trading date), pre-market 04:00–09:30 ET and after-hours 16:00–20:00 ET. The display converts timestamps to Asia/Kolkata and preserves the regular-session countdown. Weekends and holidays use the existing XNAS calendar; special extended-session schedules are not guaranteed and shortened regular sessions are excluded from the advisory. This is a scheduled-hours estimate, not a live exchange status feed or a provider entitlement check.

Background subscriptions, alerts, and simulator policies remain regular-session only. No new API requests, credentials, dependencies, database migrations or paid subscriptions. This patch does not activate or validate extended-hour market data. Nasdaq source: https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-72 .

Upgrade from V7.8.2 by replacing app.py, index.html and README.md; optionally keep test_market_sessions.py for local regression tests. Run `python -m unittest discover` and `node test_pro_chart.js` locally. Production browser and provider testing remain pending.

## V7.8.4 — Adaptive Trading Intelligence Edition

Upgrade from V7.8.3 (including the startup hotfix). Replace app.py, index.html, simulator.py, Dockerfile, README.md and browser_simulator_smoke.py; add strategies.py and test_strategies.py. **Dockerfile replacement is mandatory**: the COPY instruction contains both realtime.py and strategies.py. If in doubt, upload the complete package together in one commit. Preserve the Railway volume and environment variables. Back up SQLite before deploying. No new dependencies or schema migrations.

New simulator sessions have an explicit profile and enabled strategies. Finish the previous session (this preserves records and does not liquidate virtual positions) and create a new one to opt in. Existing sessions without a profile retain legacy entry and exit rules. Conservative uses 1h completed candles / minimum 2R; Balanced 15min / 1.5R; Aggressive 5min / 1.2R. Entry polling interval remains independent. Profile selection suggests risk 0.5/1/2% in the UI; the explicit risk field controls sizing. These are experimental settings, not validated strategies. All four strategies share a single account and historical fetch per evaluation. Adaptive mode ranks qualifying setups by observed gross reward/risk; fixed mode selects the first qualifying strategy in the built-in order. Stops use observed support/swing references (breakout may use an ATR offset); targets require a historical overhead high within 4 ATR meeting the selected R. No target means WAIT. Fee/slippage-adjusted R is checked before a virtual entry. The same completed candle can be rechecked at the configured cadence until an entry occurs; at most one entry per stock per candle. Adaptive positions exit on observed stops/targets rather than the legacy generic technical exit. Existing live quote freshness, risk, daily loss, session, permission and budget gates remain in place. No real orders.

Current-price suggestions in Overview/Charts use the same four setup evaluators with Balanced thresholds and the selected research horizon's existing timeframe (15min/1h/1day/1week). Research uses the existing REST quote path, not a guaranteed streaming quote. Current entry suggestions are blocked when the quote is stale/unknown or the market session is not eligible. Legacy longer-term price roadmap, technical trend and historical backtest signals are retained and are not adaptive strategy backtests. Strategy results are checklist scores, not probabilities of profit. Simulator statistics attribute actual virtual trades to the opening strategy; independent parallel portfolios and advanced validation remain V7.8.5. Rejection statistics count journaled WAIT reasons; missing feed errors before an evaluation remain in session status/monitoring rather than those counts.

Faster timeframe history can consume more Twelve Data credits; existing budgets/cache remain enforced. Five symbols polled every 5 minutes can schedule up to 390 evaluations per normal US trading session, before cache hits/limits; Economy reserves 20% of the 250 daily credits for other features. Use Balanced and 15 minutes initially for evaluation. No additional paid subscription or OpenAI calls. Actual trade coverage, API entitlement, execution frequency, market session advisories, and profitability require independent production validation. Do not treat a lack of trades as proof of a fault or a BUY WATCH as a guaranteed opportunity.

Local validation: 116 Python unit tests, 11 chart-core JS tests, offline Chromium simulator smoke (synthetic fixtures), Python compilation and JS syntax. Full Railway Docker build, real feed and physical iPhone testing not performed. Existing ResourceWarnings about unclosed SQLite connections appeared during unit tests; no test failures. The previous source archive remains unmodified.

## V7.8.6 — Precision Intelligence & Refined Workspace

Nine-tab workspace: Overview, Charts, News, Alerts, Portfolio, Discover, Settings, Resources, Simulator. Backtest is removed from navigation; historical backtest code and data are retained. Existing 12 themes and controls remain. Simulator has Session, Strategy Arena, Predictions and Journal views.

Use Overview > Trading decision > Analyze setup, selecting Scalping, Intraday, Swing or Positional. This explicitly requests historical candles under existing resource quotas. Up to five distinct candle datasets are used; polling only re-evaluates cached plans on fresh streamed USD trades. BUY NOW means configured rule conditions pass, not a guaranteed trade or fill. BUY ON DIP/BREAKOUT are conditional; AVOID means no eligible entry; DATA UNAVAILABLE means missing/stale observations or an expired setup. All levels and scores are experimental; modeled targets are identified separately from observed resistance. Intraday VWAP approximates completed 5-minute OHLCV, requires session coverage, and is not tick VWAP. Bid/ask, market depth, trading halt detection and automated catalyst gating are not implemented. US regular-session USD instruments only. No real orders.

For live signal watches enable background monitoring, automatic price alerts and Economy or Active resource mode, with adequate subscription capacity. Use Analyze setup then arm the entry watch; the short intraday plan expires within 120 seconds (possibly sooner due to candle age or market close). It is not automatically renewed. Analyze again to refresh. Swing/Positional plans last at most one hour and expire by session end. Portfolio exit watches require a saved USD holding and user-entered stop/target, with optional trailing stop. Exit notifications are one-time, not brokerage orders. Discover lists cached prepared opportunities, not a full-market scanner.

Existing simulator sessions retain their original rules. New sessions can enable shared precision entry intelligence; the UI defaults to enabled. For initial paper testing use one or two monitored stocks. The 1-minute interval is precision-only; longer intervals may leave gaps between expired plans and new evaluations. Historical budget limits may prevent frequent setup preparation. Live exits retain existing simulator stop/target logic; the manual Portfolio trailing exit watch does not change simulator exits. Competition accounts share observations and precision plans. No automatic live trading or validated profitability is claimed.

Deploy all patch files together, including Dockerfile and precision.py. Back up the existing SQLite database and keep the persistent volume. A new precision_watches table is created automatically. No required new environment variables, Python dependencies or subscriptions. Production feed entitlement, live signal accuracy, actual Railway resource costs, real iPhone use and Docker deployment remain unverified. Local test fixtures are synthetic; browser smoke exercises all nine tabs and simulator views. Run `python -m unittest discover -q`, `node test_pro_chart.js`, and `python browser_workspace_smoke.py` (requires Playwright and Chromium).


## V8.0.1 alert reliability hotfix
Deploy over V8.0.0. Back up SQLite first; retain the persistent volume. In Alerts, enable live alert monitoring and verify subscriptions. Existing crossing alerts retain their crossing semantics; use At or below/above for immediate level evaluation on eligible fresh observations. Delivery acceptance is not proof of device receipt. No new environment variables or dependencies. Local regression: 173 Python tests and 11 chart-core JS tests passed; production delivery remains unverified.


</details>
