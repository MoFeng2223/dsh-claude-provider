# DSH Claude Provider

[English](./README.md) | 简体中文

DSH Claude Provider 为 DeepSeek Harness 提供专用的 Claude 配置界面。你可以添加多个 Claude 提供方，为每个模型选择推理档位，并自动获取模型列表、填写常用 Claude 模型的容量和推理预设，无需手动编辑配置文件。

相比官方的通用自定义提供方配置，插件增加了独立的 Claude 入口、按模型设置的自适应思考开关，以及按已知 Claude 模型自动填写参数的功能。保存后的推理配置由 DeepSeek Harness 原生处理。

## 插件功能

1. **增加独立的 Claude 提供方类型**

   在「设置 → 模型 → 添加模型提供商」中选择「Claude 提供方」，即可打开专用的 Anthropic Messages 配置表单。

<p align="center">
  <img src="./docs/images/claude-provider-tabs.png" alt="Claude 提供方选项与配置表单" width="580">
</p>

2. **增加按模型设置的自适应思考开关**

   在 DSH 原有的推理等级设置中，为每个模型增加“自适应思考”开关。推理档位及对应的 API 参数值仍可自定义。

   适用于支持自适应思考的 Anthropic 兼容模型。开启后，模型根据任务难度和你选择的推理等级自动调整思考量；关闭后，改用该等级对应的思考 token 数量上限。

   插件会在保存时将模型的推理档位和自适应思考设置写入 DeepSeek Harness 原生配置。

<p align="center">
  <img src="./docs/images/model-options.png" alt="Claude 模型容量预填与思考模式设置" width="580">
</p>

3. **支持 Anthropic 模型列表分页获取**

   插件通过 Anthropic 兼容的 `GET /v1/models` 接口获取模型列表，并根据接口返回的游标继续读取后续页面、合并重复模型。

4. **探测后自动填写常用 Claude 模型参数**

   探测到的模型 ID 如果与插件已经记录的 Claude 模型匹配，插件会自动填写上下文窗口、最大输出长度和推理模式。用户手动添加的模型仍然可以自由编辑，不会被这项自动匹配覆盖。

5. **不影响其他提供方**

   模型探测、参数预填和推理档位配置只对明确创建为“Claude 提供方”的 Provider ID 生效。DeepSeek Harness 的内置提供方和普通自定义提供方会保持原有行为，即使它们同样使用 `anthropic-messages` 协议，或者包含 `claude-*` 模型 ID，也不会被插件修改。

## 安装

### 安装已发布的版本

请根据 DeepSeek Harness（DSH）的版本选择对应的插件版本。近期发行版本对应关系如下：

| DeepSeek Harness | DSH Claude Provider |
| --- | --- |
| `0.4.0-rc.1` / `0.4.0-alpha.3` | [`0.7.11`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.11) |
| `0.4.0-rc.2` | [`0.7.12`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.12) |
| `0.4.1-alpha.1` | [`0.7.13`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.13) |
| `0.4.1-alpha.2` | [`0.7.14`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v0.7.14) |

较早的 DSH 版本请参阅对应的[发行说明](https://github.com/MoFeng2223/dsh-claude-provider/releases)。表格列出各插件版本的适配目标，其他组合的兼容性尚未确认。

浏览器界面使用 Web Profile。以下以 DSH `0.4.0-rc.1` 和插件 `0.7.11` 为例：

```sh
npx @deepseek-ai/dsh@0.4.0-rc.1 plugin --profile web add --save-exact @mofeng2223/dsh-claude-provider@0.7.11
npx @deepseek-ai/dsh@0.4.0-rc.1 web
```

安装或更新插件前，请关闭对应的 DeepSeek Harness 进程，安装后使用匹配的 DSH 版本重新启动。若使用表中的其他组合，请相应替换 DSH 和插件版本，安装与启动命令应使用同一 DSH 版本。运行时与插件的 npm 标签各自独立更新，不指定版本可能会安装到不匹配的组合。

### 从源码安装

先克隆、构建并打包项目：

```sh
git clone https://github.com/MoFeng2223/dsh-claude-provider.git
cd dsh-claude-provider
npm install
npm run build
mkdir -p dist
npm pack --pack-destination dist
```

使用当前源码适配的 DSH 版本，将生成的包安装到 Web Profile。当前源码适配 `0.4.1-alpha.2`：

```sh
npx @deepseek-ai/dsh@0.4.1-alpha.2 plugin --profile web add ./dist/mofeng2223-dsh-claude-provider-*.tgz
```

如果从较早的标签构建，请使用其发行说明中的对应 DSH 版本。

## 卸载

请使用安装插件时对应的 DSH 版本，例如：

```sh
npx @deepseek-ai/dsh@0.4.0-rc.1 plugin --profile web remove @mofeng2223/dsh-claude-provider
```

卸载插件不会删除官方模型配置或已经保存的凭据。已有的 Claude 提供方会继续作为普通的 `anthropic-messages` 自定义提供方保留，已保存的推理档位和自适应思考配置仍然有效。卸载后将不再提供 Claude 专用的添加／编辑界面、分页模型探测和参数预填；官方的模型探测功能仍然可用。

## 历史说明：DSH 0.1.7 升级与配置迁移

以下说明适用于曾经适配 DSH 0.1.7-alpha.2 的插件版本。当前版本请参阅上方的版本对应表。

### 1. 尚未安装新版 DSH

先关闭 DSH，升级 DSH 和 Claude 插件，再启动 DSH。新版 DSH 首次启动时，会尝试将旧 `settings.yaml` 迁移到当前 Profile。

### 2. 已安装新版 DSH，但尚未运行

此时尚未触发配置迁移。先更新 Claude 插件及其他需要适配的插件，再启动 DSH。新版 DSH 首次启动时，会尝试迁移旧 Settings 配置。

### 3. 已安装并运行过新版 DSH

此时 Settings 已经由 DSH 执行过自动迁移，部分配置可能存在迁移问题。

对本插件而言，可能的影响只有 Claude 提供方类型标记丢失，**模型配置和运行不受影响**。

## 许可证

[MIT](./LICENSE)
