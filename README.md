# 智能头盔管理平台

一个纯前端的实时看板：从 **Cloudflare D1**（经自建 Worker 中转）读取智能头盔上报的数据，实时展示原始记录，
并用**天地图静态图**显示头盔位置。数据由设备 / 服务端自动写入 D1，页面只读、不参与写库。

## 功能

- 实时显示 `raw_data` 表里的最新记录（按 id 增量追加、去重，保留最近 100 条，自动滚动）
- 每 10 秒读取最新记录，刷新「头盔状态 / 骑行状态 / 经纬度 / 地图」
- 超过 30 分钟没有新数据时自动显示为「离线 / 未知」，地图回到默认位置
- 「原始数据」卡片显示 D1 读取状态（正常 / 无数据 / 读取失败），缺配置时页面顶部给出提示
- 三套可切换界面风格：**科幻风**（默认）、**政务风**（红顶栏、蓝标题的政务门户风格）、**简约风**；选择保存在 `localStorage`，刷新后保持

## 目录结构

```
index.html            页面结构
css/style.css         主题变量与页面样式（含窄屏适配、减少动态效果）
js/config.js          运行时配置加载与默认值
js/main.js            入口：读配置、启动轮询、驱动视图
js/update.js          视图渲染（状态灯、经纬度、地图 URL）
js/d1.js               Cloudflare D1（Worker 中转）访问封装
js/time.js            数据库时间字符串解析（main.js 使用）
js/theme.js           界面风格切换（科幻 / 政务 / 简约，localStorage 记忆）
config.example.json   配置模板（复制成 config.json 后填写）
file/title.jpg        页面标题图
```

## 快速开始

1. 复制配置模板并填写：

   ```powershell
   Copy-Item config.example.json config.json
   ```

   然后编辑 `config.json`，填入 D1 令牌和天地图密钥。

2. 用本地静态服务器打开页面（**不能直接双击 index.html**，ES Module 和 `fetch` 在 `file://` 下会被浏览器拦截）：

   ```powershell
   npm start          # 等价于 python -m http.server 8000
   ```

   浏览器访问 <http://localhost:8000>。

## 配置说明（config.json）

| 键 | 说明 |
| --- | --- |
| `logLines` | 「原始数据」框最多保留多少条记录，同时也是每次轮询的拉取窗口（默认 100） |
| `d1.base` | D1 中转 Worker 的地址 |
| `d1.token` | Worker 里配置的 `API_TOKEN` |
| `map.tiandituToken` | 天地图密钥（`tk` 参数） |
| `map.zoom` / `width` / `height` / `layers` | 静态地图参数 |
| `pollIntervalMs` | 轮询最新数据的间隔（毫秒） |
| `staleAfterMs` | 多久没有新数据就判定为离线（毫秒） |
| `dbTimeZone` | `created_at` 的时区，SQLite `CURRENT_TIMESTAMP` 存的是 `utc` |

> 所有键都可省略，省略时使用 `js/config.js` 里的默认值。
>
> 页面不再连接 MQTT：所有展示数据都来自 D1 轮询，`raw_data` 表由设备 / 服务端自动写入。

## 安全须知（重要）

`config.json` 含有 D1 令牌和天地图密钥，**不要提交到仓库**。如果该文件已经被 Git 跟踪，请执行 `git rm --cached config.json`（本地文件会保留）并提交，同时确认 `.gitignore` 中的 `config.json` 规则已生效。

之前版本把以下凭据写死在源码里，并已随 git 历史公开，请务必到对应控制台**重置**：

1. **D1 令牌** —— 该令牌拥有数据库读写权限，若为 admin 令牌还可执行任意 SQL；页面现在只读，建议改配**只读令牌**；
2. **天地图密钥** —— 请在天地图控制台设置**域名白名单**，避免配额被他人耗尽。

更彻底的做法（推荐）：不要让前端持有写权限令牌，给页面配一个**只读**的 D1 令牌。
当前 `config.json` 方案适合本地/校内演示，
**不适合直接以静态页面公开发布**（公开部署会把令牌暴露给所有访问者）。

## 数据库自检

`js/d1.js` 自带连通性自检，会依次检查健康状态、表结构、最新数据（加 `--write` 还会做增删改探针）：

```powershell
npm run selftest          # 只读
npm run selftest:write    # 含写入探针（会插入并删除一条测试数据）
```

Node 下会优先读取项目根目录的 `config.json`，也可以用环境变量覆盖：

```powershell
$env:D1_BASE = "https://d1.api.shenxv.dpdns.org"
$env:D1_TOKEN = "你的令牌"
npm run selftest
```

## 数据约定

表 `raw_data`：

| 字段 | 说明 |
| --- | --- |
| `id` | 主键，数据库自动生成 |
| `status` | 头盔状态，如 `alive`；`dangerous` 为危险状态，直接入库 |
| `longitude` / `latitude` | 经纬度，必须成对出现且在校验范围内 |
| `created_at` | 数据库自动生成，**UTC** 时间 |

## 已知限制

- 前端持有 D1 令牌（见上文「安全须知」），公开部署会泄露；页面已改为只读，但令牌本身仍应保密。
- 页面不再写库：`raw_data` 的写入依赖设备 / 服务端通道，通道停了页面只会显示离线。
- 轮询全量最新记录依赖 `/data` 接口按 `-id` 排序，数据量很大时建议改为按时间区间增量拉取。
- 地图使用天地图静态图接口，缩放/图层等改动需同步修改 `config.json`。
