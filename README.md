# DSH Claude Provider

English | [简体中文](./README.zh-CN.md)

DSH Claude Provider adds a dedicated Claude configuration interface to DeepSeek Harness. You can add multiple Claude providers, choose reasoning levels for each model, and automatically fetch model lists and fill in capacity settings and reasoning presets for common Claude models, without editing configuration files manually.

Compared with the official generic custom provider form, the plugin adds a dedicated Claude entry, a per-model adaptive thinking toggle, and automatic defaults for known Claude models. DeepSeek Harness handles the saved reasoning configuration natively.

## What this plugin does

1. **Adds a dedicated Claude provider type**

   Open **Settings → Models → Add model provider → Claude provider** to use the dedicated Anthropic Messages form.

<p align="center">
  <img src="./docs/images/claude-provider-tabs.en.png" alt="Claude provider tab and configuration form" width="580">
</p>

2. **Adds a per-model adaptive thinking toggle**

   Adds an Adaptive thinking toggle for each model alongside DSH's existing reasoning-level settings. Reasoning levels and their corresponding API parameter values remain customizable.

   For Anthropic-compatible models that support adaptive thinking. When enabled, the model adjusts its thinking based on task complexity and your selected reasoning level. When disabled, it uses the thinking token limit associated with that level.

   On save, the plugin writes each model's reasoning levels and adaptive thinking settings to DeepSeek Harness's native configuration.

<p align="center">
  <img src="./docs/images/model-options.en.png" alt="Claude model capacity defaults and reasoning modes" width="580">
</p>

3. **Supports paginated Anthropic model discovery**

   The plugin fetches model lists through an Anthropic-compatible `GET /v1/models` endpoint, follows the returned cursors to retrieve subsequent pages, and deduplicates the results.

4. **Fills known Claude model defaults after discovery**

   When a discovered model matches a recorded Claude model ID, the plugin automatically fills its context window, maximum output length, and reasoning-mode set. Models entered manually remain fully editable and are not overwritten by this lookup.

5. **Leaves every other provider unchanged**

   Discovery, defaults, and reasoning controls are limited to Provider IDs explicitly created as **Claude Providers**. DeepSeek Harness's built-in providers and ordinary custom providers keep their original behavior, even when they use `anthropic-messages` or expose a `claude-*` model ID.

## Install

### Published package

Choose the plugin release that matches your DeepSeek Harness (DSH) version. Recent release targets:

| DeepSeek Harness | DSH Claude Provider |
| --- | --- |
| `0.4.0-rc.1` / `0.4.0-alpha.3` | [`0.7.11`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.11) |
| `0.4.0-rc.2` | [`0.7.12`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.12) |
| `0.4.1-alpha.1` | [`0.7.13`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.13) |
| `0.4.1-alpha.2` | [`0.7.14`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.14) |

For older DSH versions, see the corresponding [release notes](https://github.com/MoFeng2223/dsh-claude-provider/releases). The table lists release targets; other combinations are not assumed to be compatible.

For the browser interface, install the plugin into the Web profile. For example, the following commands use DSH `0.4.0-rc.1` and plugin `0.7.11`:

```sh
npx @deepseek-ai/dsh@0.4.0-rc.1 plugin --profile web add --save-exact @mofeng2223/dsh-claude-provider@0.7.11
npx @deepseek-ai/dsh@0.4.0-rc.1 web
```

Stop the corresponding DeepSeek Harness process before installing or updating the plugin, then restart it with the matching DSH version. If you use a different row, replace the DSH and plugin versions accordingly, using the same DSH version in the install and launch commands. The runtime and plugin have independent npm tags, so installing both without version numbers may select an unmatched pair.

### From source

Clone, build, and package the repository first:

```sh
git clone https://github.com/MoFeng2223/dsh-claude-provider.git
cd dsh-claude-provider
npm install
npm run build
mkdir -p dist
npm pack --pack-destination dist
```

Install the generated package into the Web profile using the DSH version targeted by your checkout. For the current source targeting `0.4.1-alpha.2`:

```sh
npx @deepseek-ai/dsh@0.4.1-alpha.2 plugin --profile web add ./dist/mofeng2223-dsh-claude-provider-*.tgz
```

If you build from an older tag, use the matching DSH version from its release notes.

## Uninstall

Use the DSH version with which the plugin was installed. For example:

```sh
npx @deepseek-ai/dsh@0.4.0-rc.1 plugin --profile web remove @mofeng2223/dsh-claude-provider
```

Uninstalling the plugin does not delete official model settings or stored credentials. Existing Claude providers remain ordinary custom `anthropic-messages` providers, and their saved reasoning levels and adaptive thinking settings remain effective. The dedicated Claude add/edit interface, paginated model discovery, and automatic defaults are no longer available; the official model discovery feature remains available.

## Historical notes: DSH 0.1.7 upgrade and configuration migration

The following notes apply to the release that targeted DSH 0.1.7-alpha.2. For current versions, use the version table above.

### 1. The new DSH version is not installed yet

Stop DSH, update DSH and the Claude plugin, then start DSH. On its first launch, the new DSH version attempts to migrate the old `settings.yaml` into the current Profile.

### 2. The new DSH version is installed but has not been run

Migration has not started yet. Update the Claude plugin and any other plugins requiring compatibility updates before starting DSH. DSH attempts to migrate the old Settings configuration on its first launch.

### 3. The new DSH version has already been run

DSH has already attempted automatic Settings migration, and some settings may have migration issues.

For this plugin, the possible impact is limited to missing Claude provider type markers. **Model configuration and operation are unaffected by the missing markers.**

## License

[MIT](./LICENSE)
