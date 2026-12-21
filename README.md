# dsh-oauth2-provider

给 DeepSeek Harness（DSH）补上通用 OAuth2 登录能力：**通用 OAuth2（授权码 / PKCE）登录 + token 自动续期**。

DSH 自带 `@deepseek-ai/dsh-llm-pi-ai` 已经能调任意 OpenAI 兼容网关（`api: openai-completions`），但手写 provider 路由只能通过 API key（`apiKeyEnv` 凭据引用）认证，没有可配置的 OAuth2 流程；DSH 插件目录里也没有现成的通用 OAuth2 provider（只有官方 DeepSeek 账号登录和 pi-ai 自带 catalog 厂商的登录）。所以这里做一个独立插件，负责登录与 token 生命周期，把 access token 镜像到一个普通 DSH 凭据引用里，模型请求仍由 `llm-pi-ai` 负责。

## 组成

- `index.js`：DSH Host 插件（无 npm 依赖，只用 Node 内置模块）。
  - 注册授权流程 `oauth2-provider/<id>`（`ctx.authorization`），走浏览器授权码流程，回调地址必须是本机 loopback（`http://127.0.0.1:<端口>/<路径>`）。
  - 把 token 存在 DSH 凭据记录（`ctx.credentials` 的 grant record），启动时和到期前自动用 refresh token 续期，并同步写入 `credentialRef` 指向的凭据引用。
  - 注册三个聊天斜杠命令：`/oauth2-login`、`/oauth2-status`、`/oauth2-logout`。
- `cordis.patch.yml`：bundle 的默认行（默认未配置，安装后不会自动发起登录）。
- `locale/`、`icon.svg`、`README.md`：插件管理页展示用。

## 安装

### 通过 DSH 插件索引（推荐）

1. 打开 DSH 的 **Plugins** 页面，在 **实验性插件** 下启用 **自定义插件索引**。
2. 进入 **发现** 标签页，点击 **添加索引源**，填写仓库地址：
   `https://gitee.com/opentj/dsh-oauth2-provider`
3. 在 **OAuth2 网关登录** 卡片中点击安装。DSH 会读取仓库默认分支根目录的 `index.json`，并从其中固定的 Git 提交安装。

也可以跳过索引直接安装：

```sh
dsh plugin --profile web add git+https://gitee.com/opentj/dsh-oauth2-provider.git
```

### 通过 DSH 界面

1. 打开 DSH 的 **Plugins** 页面（本地 Web GUI 左侧栏的 Plugins）。
2. 点击 **Add plugin**（添加插件），选择本项目 clone 后的本地目录。
3. 确认出现 `dsh-oauth2-provider` 行并启用。

### 通过 CLI / plugin_manager

在 DSH 会话里让 agent 调用 `plugin_manager` 的 `install_bundle`，`target` 传绝对路径 `/home/q/space/opentj/dsh-oauth2-provider`。安装后是一行 `oauth2-provider`（bundle 行），默认处于启用状态但门限未配置。

## 配置（`~/.dsh/profiles/web/cordis.patch.yml`）

把模型网关配置成 `llm-pi-ai` 的一个自定义 provider，同时把 `oauth2-provider` 的配置指向同一个 `credentialRef`。以**太极内网**为例：

```yaml
- id: oauth2-provider
  config:
    id: tj
    label: 太极内网
    credentialRef: OAUTH2_ACCESS_TOKEN
    authUrl: https://auth.taiji.com.cn/realms/taiji/protocol/openid-connect/auth
    tokenUrl: https://auth.taiji.com.cn/realms/taiji/protocol/openid-connect/token
    clientId: qcode
    mode: pkce
    scope: openid profile email
    redirectUri: http://127.0.0.1:43782/oauth2/callback

- id: llm-pi-ai
  config:
    providers:
      tj:
        displayName: 太极内网
        apiKeyEnv: OAUTH2_ACCESS_TOKEN
        api: openai-completions
        baseURL: http://192.168.69.126:6573/v1
        models:
          - id: deepseek-v4.1-flash
            name: deepseek-v4.1-flash
            contextWindow: 262144
            # DSH 把 maxTokens 当作每次请求预留的输出额度，
            # 必须小于 contextWindow 才给消息留出预算。
            maxTokens: 131072
```

注意：

- 第二个条目是**覆盖** `llm-pi-ai` 的完整 `config`；如果你原来已经配了别的 provider，要把自己的 provider 一起写进 `providers` 下，别丢掉它们。
- 网关的 `maxTokens` 要 ≤ 网关的 `max_model_len`（太极是 262144）；否则网关会返回 `max_tokens=... cannot be greater than max_model_len=...` 的 400。
- 如果使用 `authorization_code` 模式（confidential client），加 `clientSecretRef: OAUTH2_CLIENT_SECRET`，并通过 DSH 凭据存这个引用（不在配置里写明文）；PKCE 模式不需要。
- `redirectUri` 必须是 `http://127.0.0.1:<端口>/...` 或 `localhost`，端口要和认证平台登记的 redirect URI 一致（太极登记的是 `43782`）。

## 使用

1. 在任意会话的聊天输入框输入 `/oauth2-login`，浏览器会打开网关的登录页（没装 `xdg-open` 时登录 URL 会打印在 DSH Host 终端里，手动打开即可）。
2. 登录完成后回到 DSH，`/oauth2-status` 应显示已登录和过期时间。
3. 模型选择器里选 `tj / deepseek-v4.1-flash` 即可对话。token 到期前插件会自动 refresh；如果 refresh token 也过期，重新执行 `/oauth2-login`。
4. `/oauth2-logout` 删除本地 grant 并清除 `OAUTH2_ACCESS_TOKEN` 凭据引用；它不会在服务端吊销 token。

## 限制

- 只支持本地 loopback 回调，Host 和浏览器需要在同一台机器上；远程 DSH 部署需要改成 device flow 或手动粘贴授权码。
- 并发请求时刷新在 `modifyRecord` 的写锁里完成，多个进程不会重复用同一个 refresh token。
- 这是 Host-only 插件，没有新增设置页 UI；配置在 `cordis.patch.yml`，登录用聊天斜杠命令触发。DSH 的 Models 页面只识别 `deepseek` / `pi-ai` 两个适配器家族的编辑表单，所以不会给这个插件渲染专门的编辑卡片。
- 客户端 secret 只能通过 `clientSecretRef` 凭据引用提供，配置里不存明文。

## 测试

```sh
cd /home/q/space/opentj/dsh-oauth2-provider
node --test tests/*.test.mjs
```

测试用本地 HTTP 假 OAuth2 服务验证：PKCE 授权 URL / code_verifier、client_secret 模式、刷新 token 与凭据引用同步、配置校验。
