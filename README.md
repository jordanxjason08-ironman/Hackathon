# 黑客松日历 · Hackathon Calendar

用中文或英文查找国内和全球线上黑客松。选感兴趣的方向，点开封面看赛制、时间和主办方，再去官方页面报名。免费使用，无需注册。

[报名跟进、智能填表与手机号、邮箱或 GitHub 登录](docs/registration.md) · 报名资料留在当前浏览器，加星由你决定。

[English site](https://hackathon.51winwin.com/en) · [English guide](README.en.md) · [发现赛事](https://hackathon.51winwin.com/) · [国内黑客松](https://hackathon.51winwin.com/events/china) · [全球线上赛事](https://hackathon.51winwin.com/events/online) · [截止日历](https://hackathon.51winwin.com/?view=calendar)

[![10 秒使用演示，筛选国内赛事、点开雾客松、核对报名截止日、前往官方报名](docs/media/demo.gif)](docs/media/demo.mp4)

[观看 1080p 视频](docs/media/demo.mp4) · [查看静态预览](docs/media/preview.png)

## 怎么找一场适合自己的比赛

1. 在首页选「国内赛事」或「全球线上」，再用 AI、硬件、开源等标签缩小范围。也可以直接搜索赛事、主题或主办方。默认年龄范围为大学、成年人和未标明。要找中小学赛事，请展开更多筛选调整年龄范围，或查看完整目录。
2. 想按时间安排，就打开「截止日历」。默认保留截止待核实的活动。只想看有明确报名日期的比赛，可以打开[报名截止日历](https://hackathon.51winwin.com/events/registration)。
3. 点击封面阅读简介，核对参赛资格和举办时间。需要分享时，打开「完整赛事详情」复制网址。
4. 通过「前往官方报名」或「查看参赛规则」到来源网站完成报名。视频使用赛事快照演示，没有代办报名。
5. 回到赛事详情点「我已报名」，在「我的中心」更新结果、设置查收日期或下载日历提醒。没有官方日期时会标注建议查收时间。记录保存在当前浏览器，清除本站数据会删除记录。

| 页面标记 | 如何理解 |
| --- | --- |
| 报名截止 | 报名的最后日期。当天可能限时，也可能提前满额。 |
| 作品提交截止 | 交作品的最后日期。报名可能已经提前结束。 |
| 截止待核实 | 来源未给出足够信息，请到原文核对。 |
| 本站设计 | 暂无可用海报，或图片加载失败。封面由本站根据赛事名称生成。 |

## 数据和流量

赛事来自 HackerTrip、魔搭、Devpost、MLH、DoraHacks、ETHGlobal 等公开来源。线上站每月 1 日和 16 日北京时间 03:00 自动更新，每天清理过期赛事，页面标注更新时间。部分来源异常时保留仍有效的旧条目。简介、时区、奖项和参赛条件以主办方最新公告为准。

封面优先使用与本场赛事对应的图片，先尝试站内缓存，再尝试来源图片和同一场的历史副本。未找到图片时显示带标记的设计封面。原赛事名称、图片及商标归相应权利人所有。[历史封面来源记录](public/event-covers/provenance.json)可按赛事编号查找。

赛事浏览无需注册。访问统计仅限站点所有者查看，内容包括访客数、浏览量、来源网站、设备类别、热门赛事与最近访问。浏览器本地保存随机标识，看板只展示缩短的匿名编号。清除浏览器数据或换设备可能重复计数。统计接口不保存姓名、完整 IP、完整来源网址、搜索词或原始浏览器标识字符串（User-Agent）。历史记录缺少的字段显示为未知。看板不会识别访客的真实身份。

## 本地运行

使用 Node.js 22、npm 和 Python 3。更新锁依赖 POSIX 的 `fcntl`，可在 macOS、Linux 或 Windows 的 WSL 中运行。

```bash
git clone https://github.com/jordanxjason08-ironman/Hackathon.git
cd Hackathon
npm ci
cp .env.example .env.local
npm run refresh
npm run dev
```

打开 [本地首页](http://localhost:3000)。仓库不含线上数据，首次刷新需要联网。没有 connpass 密钥也可以使用其他来源。若某个来源暂不可用，可在页面底部展开来源列表核对，再重新运行刷新命令。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行数据抓取、筛选、封面、搜索和统计测试 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` 和 `npm start` | 构建和运行生产版本 |
| `npm run refresh` | 立即刷新赛事 |
| `npm run maintain` | 检查半月更新周期、清理过期项，并在启用时通知搜索引擎 |
| `npm run maintain -- --cleanup-only` | 仅清理过期项并处理已启用的索引通知 |

## 自行部署

应用使用 Next.js、React、TypeScript 和 Sharp。数据、封面缓存、访问记录与备份存放在可写的 `data/` 目录，适用于单机持久磁盘部署。请单独备份该目录，无需上传到 Git。

- 在 `.env.local` 中把 `HACKATHON_SITE_URL` 设为自己的公开网址，包含子路径，末尾不加斜线。使用子路径时，构建和启动时的 `NEXT_PUBLIC_BASE_PATH` 要一致。例如站点位于 `https://example.org/Hackathon` 时，子路径填 `/Hackathon`。部署到域名根路径时子路径留空。
- 可选的 `CONNPASS_API_KEY` 仅供服务端使用。定时更新需另配系统调度器。按北京时间每月 1 日和 16 日 03:00 运行 `HACKATHON_AUTO_UPDATES=1 npm run maintain`，每天 03:10 运行同一命令，若本期已经刷新则只清理。调度器应在项目目录执行命令。
- 公开目录和详情页有独立网址、摘要、分享图、规范链接和结构化数据。把站点地图地址添加到域名根目录的 `robots.txt`。部署在子路径时，注意保留域名下其他应用已有的规则。
- 如要启用 IndexNow，在 `data/indexnow-key.txt` 写入自行生成的 32 位随机十六进制验证值。该值会由 `/indexnow.txt` 公开，切勿使用账号密码或其他密钥。未配置时不提交。维护任务按站点分别记录提交结果。迁移后首次通知首页、目录和可索引赛事，以后只提交变化的网址。接收通知不代表已收录。

## 公开数据入口

[赛事目录](https://hackathon.51winwin.com/events) · [赛事数据](https://hackathon.51winwin.com/events.json) · [RSS 订阅](https://hackathon.51winwin.com/feed.xml) · [站点地图](https://hackathon.51winwin.com/sitemap.xml) · [面向检索工具的说明](https://hackathon.51winwin.com/llms.txt)

赛事数据包含标题、摘要、形式、地点、来源、报名入口和日期类型。`deadlineType` 为 `registration`、`submission` 或 `unknown`。有精确时刻时，`deadlineAt` 使用带时区的时间戳。请保留来源链接，勿把未知日期解读为报名开放。
