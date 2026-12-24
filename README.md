# agentusage · 用量手账

[简体中文](README.zh-CN.md) · English

A local dashboard powered by [ccusage](https://github.com/ccusage/ccusage). Track input and output tokens, cache reads and writes, cache hit rates, and estimated USD costs across every agent supported by the installed ccusage version.

## UI preview

![Agent Usage dashboard with synthetic data](docs/images/dashboard-en.png)

Screenshot uses synthetic demonstration data. It contains no real user usage, accounts, or credentials.

## Quick start

On a Mac, use the installer below. For manual setup, use **Node.js 22.12+ and npm** or **Bun** (verified with Bun **1.4.3**). No API key, database, or hosted account is required.

### Install or update on macOS

[Download the source ZIP](https://github.com/jhosonjames11/agentusage/archive/refs/heads/main.zip), unzip it and double-click **`安装或更新.command`** (Install or Update). The script fetches the latest version from this repository's `main` branch, installs dependencies, builds the app and opens the [local dashboard](http://127.0.0.1:4320/).

You can also use **the same Terminal command for a new installation or an upgrade**, including installations made with the original script. Review the [installer](scripts/install-macos.sh) and [update logic](scripts/install-app.mjs) before running them.

```sh
bash -c 'installer=$(curl -fsSL https://raw.githubusercontent.com/jhosonjames11/agentusage/main/scripts/install-macos.sh) && bash -c "$installer"'
```

In Finder, press **⌘⇧G** and enter `~/Library/Application Support/AgentUsage/app`. Double-click `启动看板.command` to start, `停止看板.command` to stop, or `安装或更新.command` to update. Updates run only when requested.

- **Requirements** — Apple Silicon or Intel Mac with internet access during setup and updates. The script uses an existing Node.js 22.12+ and npm if available. Otherwise it downloads and verifies a private runtime that requires macOS 13.5 or later. No administrator access is needed.
- **Updates and backups** — Builds run in a temporary directory. The installer preserves local snapshots, `.env` files, customized pricing and the installation port. If startup fails, it restores the prior version. The sibling `previous` directory holds one backup including local data, replaced on the next successful update. Keep both directories private.
- **Scope** — Only installations created by the script are upgraded. Update Git checkouts with Git. If another service occupies port 4320, stop it first or prefix the first install command with `USAGE_DASHBOARD_PORT=4322 ` to use a different port.

### With Node.js and npm

Clone the repository and start the dashboard:

```sh
git clone https://github.com/jhosonjames11/agentusage.git
cd agentusage
npm ci
npm run build
npm run open
```

Open **http://127.0.0.1:4320/**. `npm run open` starts a background service and opens your browser; it reuses an existing dashboard service. Use `npm run open -- --no-open` to start without opening a browser, `npm run status` to check it, and `npm run stop` to stop it. On macOS, you can also double-click `启动看板.command` / `停止看板.command` after installation and building.

### With Bun

Install [Bun](https://bun.sh/docs/installation), then run:

```sh
git clone https://github.com/jhosonjames11/agentusage.git
cd agentusage
bun install --frozen-lockfile
bun --bun run build
bun --bun run open
```

Open **http://127.0.0.1:4320/**. Bun imports the committed `package-lock.json` on the first install and generates a local `bun.lock`.

Use `--bun` to run the existing scripts with the Bun runtime, including the background service and ccusage subprocess. Without this flag, the `node` commands in the package scripts still use Node.js.

```sh
bun --bun run open --no-open  # start without opening a browser
bun --bun run status         # check the background service
bun --bun run stop           # stop the background service
```

For a foreground service, use `bun --bun run start`. For frontend development, run `bun --bun run dev` in another terminal. Set a custom port with `USAGE_DASHBOARD_PORT=4322 bun --bun run open`; use the same port for `status` and `stop`.

The macOS double-click launchers and the `npm test` suite use Node.js; use the Bun commands above to run the dashboard with Bun alone.

The service collects on startup and every **20 minutes**, including while the browser is closed. Manual refresh restarts the 20-minute deadline. Start it again after restarting your computer.

## Features

- **Appearance** — Use the sun or moon in the header to change themes. The dashboard starts in dark mode and remembers your choice on this device.
- **Chinese / English:** select **English** or **中文** in the header. Your choice is remembered; switching preserves the current filters and chart view. CSV headers follow the selected language.
- **All agents:** select an individual agent or all agents. The selector separates agents with local history from those without it. Charts show agents recorded in the selected period.
- **Date ranges:** today, this week, this month, last 30 days, all retained history, or custom dates. Navigate earlier days, weeks, and months with the arrows.
- **Daily / weekly / monthly grouping:** metrics, charts, model breakdowns, and tables use the same filtered records.
- **Trends** — Switch between stacked bars and individual lines for tokens or estimated costs. The four summary charts follow the same grouping.
- **Breakdowns** — Explore agent shares and cache composition in the ring charts. Expand the model table to see every model in the selection.
- **CSV export:** export the selected dates, agent, and grouping, with a UTF-8 BOM for spreadsheet applications.

The initial interface is Chinese. Dates use **Asia/Hong_Kong** and weeks start on Monday. Edge weeks and months include only the selected dates. Relative ranges roll forward at midnight; historical and custom ranges stay fixed.

## Supported agents

The pinned **ccusage 20.1.4** release currently exposes these 20 source namespaces:

| Namespace | Agent | Namespace | Agent |
| --- | --- | --- | --- |
| `claude` | Claude Code | `codex` | Codex |
| `opencode` | OpenCode | `amp` | Amp |
| `droid` | Droid | `codebuff` | Codebuff |
| `hermes` | Hermes | `pi` | pi-agent |
| `goose` | Goose | `kilo` | Kilo |
| `copilot` | GitHub Copilot CLI | `gemini` | Gemini CLI |
| `antigravity` | Antigravity | `kimi` | Kimi |
| `qwen` | Qwen | `openclaw` | OpenClaw |
| `grok` | Grok Build CLI | `zcode` | ZCode |
| `cline` | Cline | `dsh` | DeepSeek Harness |

Supported namespaces are discovered from `ccusage --help`. New namespaces appear automatically after upgrading ccusage if its unified report schema remains compatible. Agents with no local logs show an empty state. An agent mentioned in upstream documentation but absent from the installed CLI is not advertised as supported.

One unified report is collected per refresh:

```sh
npx --no-install ccusage daily --by-agent --json --offline --timezone Asia/Hong_Kong --config .ccusage/ccusage.json
```

Log detection and environment variables such as `CODEX_HOME` and `HERMES_HOME` are handled by ccusage. Set any custom locations before starting the service. Restart the service after changing its environment.

### DeepSeek Harness

Select **DeepSeek Harness** in the Agent filter. Its tokens, cache hit rate, estimated costs, model breakdowns, and CSV export use the same day/week/month filters and 20-minute collection schedule.

ccusage reads `${DSH_HOME:-~/.dsh}/sessions/<project>/<session-id>/session.jsonl` and versioned `session.v<N>.jsonl` files, including `.zstd` logs. It uses the newest generation and deduplicates repeated roots and inherited fork history. For a custom Harness home, stop the running dashboard and restart with the directory that contains `sessions/`:

```sh
npm run stop
DSH_HOME="/path/to/harness-home" npm run open
# Bun: DSH_HOME="/path/to/harness-home" bun --bun run open
```

`DSH_HOME` also accepts comma-separated home directories. Logs remain local; no DeepSeek API key is required. An absent history shows an empty state. Harness parsing is experimental in ccusage while its log format evolves; costs use ccusage's model pricing, including available DeepSeek peak/off-peak rates, and unknown model prices remain marked incomplete.

## How numbers are calculated

```text
Total input = fresh input + cache reads + cache writes
Cache hit rate = cache reads / total input
```

Cache writes are not hits. Reasoning already included in output is not added again. The reported `totalTokens` is preserved when available; otherwise total tokens are the sum of input and output. Some agents record incomplete token categories, so category sums may differ from reported totals. Earlier Codex reports with inclusive `cachedInputTokens` are also supported. No input means no calculable hit rate, displayed as `—`.

USD amounts come directly from ccusage using its bundled model prices and the project's [pricing configuration](.ccusage/ccusage.json). **These are API price estimates, not subscription bills or provider invoices.** Missing prices remain unavailable or are labelled as a known portion. Model aliases, pricing tiers, custom providers, and retained log coverage affect accuracy.

Model prices were checked on **2026-12-24**.

- **Codex** uses the bundled Standard rates and applies a **2×** Fast multiplier for GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Terra, and GPT-6 Luna. When a request exceeds **272,000 input tokens**, the published long-context rates apply to the entire request where per-request usage is available. Estimates can be low for 12-hour cache writes and GPT-6.2 Astra or Sol Ultrafast requests. [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- **Claude Opus 5.6** and **Claude Sonnet 5.6** use their published Standard input, output, cache read, and 5-minute and 1-hour cache write rates. Claude Fable 5.2 and Haiku 5.5 use the bundled rates. [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- **Gemini 4** and **DeepSeek Flash / V4 Pro** use the bundled rates. Antigravity's Hydrogen tiered-high and tiered-xhigh IDs use Hydrogen's base rate as an estimate. [ccusage 20.1.4 release notes](https://github.com/ccusage/ccusage/releases/tag/v20.1.4)

The service explicitly loads this project configuration. After changing it, restart the service and refresh to recalculate retained history.

## Refresh, storage, and privacy

- The local service owns the timer. The visible browser reads the cached snapshot every 15 seconds without running ccusage again.
- ccusage subprocesses run with `CCUSAGE_TELEMETRY_DISABLED=1` and offline pricing, so the dashboard does not send ccusage telemetry.
- Concurrent refresh requests share one collection. A failed unified collection retains previous successful data and marks it stale. If ccusage emits warnings and a recorded source disappears, its prior data is retained until a clean report confirms the empty history.
- `.data/usage.json` stores aggregate usage and model names, not conversation content. `.data/server.log` stores service logs. Both are ignored by Git.
- The server binds to `127.0.0.1`, validates Host and Origin, and serves only built frontend files and aggregate API responses. It does not expose raw session files or credentials.
- Only retained logs on this computer are included. Remote, unsynced, and deleted histories are not reconstructed.

## Development

```sh
npm start            # foreground data service, port 4320
npm run dev          # in another terminal: Vite, port 4321
npm test
npm run build
```

The development server proxies `/api` to the local data service. Rebuild after frontend edits; stop and restart after server edits. To use a different production port:

```sh
USAGE_DASHBOARD_PORT=4322 npm run open
USAGE_DASHBOARD_PORT=4322 npm run stop
```

Tests cover per-agent unified normalization, double-count prevention, missing prices, source discovery, language persistence and CSV translation, date boundaries, filtering, empty data, failure recovery, concurrency, and the 20-minute scheduler. Harness integration tests run the installed ccusage against synthetic JSONL logs to verify generation/fork deduplication, timezone boundaries, cache categories, costs, and day/week/month filters. Architecture and validation details are in [docs/design.md](docs/design.md).

## License

The dashboard's original code is licensed under [MIT](LICENSE).

This independently maintained project is powered by [ccusage](https://github.com/ccusage/ccusage), created by [ryoppippi](https://github.com/ryoppippi). ccusage is MIT-licensed, with `Copyright (c) 2025 ryoppippi`. Its complete license is preserved in [licenses/ccusage-MIT.txt](licenses/ccusage-MIT.txt); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution and distribution notes.

ccusage and other dependencies retain their own licenses. This dashboard is not an official ccusage product.
