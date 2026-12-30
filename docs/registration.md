# 报名跟进、智能填表与账号登录

在主办方网站完成报名，回到赛事页点击「我已报名」。在「我的中心」记录预计查收时间和结果，也能下载日历提醒。报名资料、作品主页和跟进记录只在当前浏览器按账号加密保存，不会同步到其他设备。清除网站数据会删除这些内容。浏览赛事和访问主办方链接无需登录。保存资料、添加跟进和查看「我的中心」记录需要先注册或登录。普通登录后可继续刚才的操作。通过 GitHub 授权返回赛事后，请再次点击确认。

首次打开网站时，未登录访客会看到一次注册提示。可以关闭后继续浏览，也可以切换到登录。注册后，在「我的报名资料」里主动保存个人资料，下次可在同一浏览器复用。自动提示展示时只发送一次性的随机展示编号用于计次，不含填写的资料。

New visitors can dismiss the sign-up prompt or switch to sign-in. Save your profile in this browser to reuse it for future applications. The profile does not sync across devices. Automatic prompts are counted with a random ID per display, without form data.

## 个人信息保护

- 登录后，浏览器在打开资料或读取跟进时分别转换该账号旧记录。转换成功前请勿清除浏览器数据。无法确认身份、断网或读取失败时，不会将资料改存为明文。没有账号归属的旧记录不自动读取、转换或删除。
- 共用设备请使用独立的浏览器用户配置，使用后退出登录。浏览器仍在登录时，有权操作该设备的人可能看到已打开的资料。复制、下载和发送给主办方的内容不在本站本地加密保护范围内。飞书预填会将勾选的内容写入目标网址，可能留在浏览历史中。
- 自行部署需配置会员服务并使用 HTTPS 或本机开发地址。持久保存会员密钥和会员数据库，分开备份，不要重建密钥。密钥或账号映射丢失后可能无法再读取旧密文。

## 选择填表方式

- 已验证的飞书报名表可直接勾选字段预填。内容会进入目标网址，可能出现在浏览记录里。初次体验使用虚构示例，请勿提交。
- 其他赛事可以逐项复制。电脑用户还可以选择安装本机工具，按下方步骤尝试识别。是否能填取决于表单，登录、验证码、选项和提交都由你操作。
- 工具仅检查自己新开的 Chrome 窗口，读取当前窗口最后一个标签页的表单结构。它跳过密码页、隐藏控件、重复项和已有值。请核对域名与所选内容，网站可能自动保存你填入的内容。

## 连接正式站

电脑需安装 Chrome、Git 和 Node.js 22 或更高版本。以下命令在自己的电脑上运行，无需 Chrome 扩展。

```sh
git clone https://github.com/jordanxjason08-ironman/Hackathon.git
cd Hackathon
npm ci
npm install --no-save --package-lock=false playwright-core
node --import tsx scripts/registration/local.cjs --site
```

1. 在[日历](https://hackathon.51winwin.com/)打开赛事详情，点「报名助手」里的「连接本机工具」。若浏览器询问本地网络权限，请按需允许。连接仅在当前页面启用。
2. 点「打开填表窗口」，在新的 Chrome 窗口里进入报名表，必要时自行登录。保持报名表为最后打开的标签页。
3. 回日历点「识别表单」。核对网站域名，逐项勾选并确认填入。两分钟后要重新识别。回到目标表单检查结果，确认无误后自行提交。
4. 使用完毕后先保存草稿并关闭独立窗口，在终端按 Ctrl+C 停止。独立窗口不会继承日常浏览器的登录状态。无法连接时仍能复制资料。

工具仅监听本机回环地址。正式站模式使用端口 4409，只接受正式站浏览器来源并向日历核对活动链接。选中内容由本机进程临时处理，只填到确认的网页，不传到日历服务器。开发时不带 --site 则匹配本机 4407 站点和 4408 工具，需单独准备赛事数据。

## 注册与登录

点击右上角「登录」。新用户选择「注册」，填写昵称、手机号或邮箱、密码。昵称可重名，允许 3–24 个文字、数字、下划线或短横线。密码为 8–128 个字符。下次使用手机号或邮箱和密码登录。支持 11 位大陆手机号，其他地区请加国际区号。手机号和邮箱仅作为登录名，不发验证码，也暂不提供密码找回。请核对并妥善保存。

也可选择 GitHub。首次授权自动建立本站账号。已有普通账号请先登录，再从「我的账号」选择「关联 GitHub」，确认本站密码并前往 GitHub 授权。已有独立账号不会自动合并。关联不会开启 Star 同步。登录和退出不删除资料。本站按账号分别读取当前浏览器的资料和跟进，换设备、换浏览器不会同步。升级前没有账号归属的记录仍留在原浏览器，不自动导入。请使用自己的浏览器资料目录，勿与他人共用。

自行部署时，在下节两套应用配置的基础上设置 HACKATHON_MEMBER_DIR，指向网站和源码目录之外的私有持久目录（0700），并在应用配置文件的路径后加 .member-key，单独放置 32 字节随机密钥（0600），不可覆盖。需要带 sqlite3 的 Python 3。保留 SQLite 数据库并将索引密钥分开备份。手机号与邮箱按规范化后的带密钥摘要查找，密码使用加盐 scrypt。请将反向代理的 X-Real-IP 覆盖为可信客户端地址，禁用账号路径访问日志。

## GitHub

点击右上角「GitHub 登录」，可选「登录并开启 Star 同步」或「仅登录，不开启同步」。仅登录使用身份应用，开启同步使用具备 Starring 读写权限的应用。任一授权都不会直接加星。开启后，在邀请框点「愿意，在 GitHub 上点 Star」才会同步到[本项目](https://github.com/jordanxjason08-ironman/Hackathon)。未开启同步时可到 GitHub 手动加星。点击「暂时不用」不影响任何报名功能。可在账号内再选「支持项目」、开启或关闭同步。

每次同步授权最长 90 天，账号菜单显示本地到期日期。只有主动确认加星时才按需刷新 GitHub 凭据。续期不会推迟第 90 天的到期时间。退出、关闭同步、撤销授权或到期后停止同步，不撤销已有 Star。到期后可在账号中重新开启同步。普通注册、密码登录和 GitHub 授权成功后，本站登录可保持 90 天，浏览不会延长。关闭同步或同步提前到期时仍可使用日历账号。主动退出立即结束本次登录。应用授权也可在 GitHub 设置中撤销。不读取或同步个人报名信息。

自行部署未配置账号服务时仍可浏览，不能保存资料或跟进。启用时分别注册登录应用和 Star 应用，回调均为站点根路径加 `/api/account/github/callback`。登录应用无需附加权限，第二个应用需要用户的 Starring 读写权限。将两组凭据保存在项目之外的受限 JSON 文件中，顶层 login 和 star 对象各有 id 和 secret 两个字段。配置 HACKATHON_GITHUB_CONFIG 指向其绝对路径，并配置 HACKATHON_SITE_URL。关闭授权回调的访问日志。正式站跨重启使用加密会话。设置 HACKATHON_GITHUB_SESSION_DIR 指向站外的私有持久目录（权限 0700），在配置文件路径后加 .session-key 放置独立的 32 字节随机密钥文件（权限 0600），使用同一把密钥和 Python 3 文件锁。维护时不要覆盖密钥或将其与会话备份混存。未设置目录时仅使用内存，重启失效。授权回调需指向发起时的实例。

## English

Create an account with a display name, phone or email, and password. Your phone or email is a sign-in ID only. Verification and password recovery are unavailable. First GitHub sign-in creates an account. To link GitHub to a password account, sign in with your password first and select Link GitHub in My account. Sign in to save details or track applications. Each account uses separate storage in this browser. Older unassigned records stay untouched and are not imported automatically.

After applying on the organizer’s site, mark the event as registered and follow its results in My events. Profiles and tracking records are encrypted per account in this browser. Existing records assigned to your account are converted when you next open them. Unassigned legacy data is left untouched. Sign out on shared devices. Fields sent to an external form can appear in your browser history. GitHub login is optional. Choose sign-in alone or enable Star sync at sign-in or later in your account. Only explicitly choosing “Yes” stars this repository. Sync lasts up to 90 days. Access refreshes on demand only when you choose to star. Sign up, sign in with a password or authorize GitHub to start a fixed 90-day calendar session. Browsing does not extend it. If sync expires early, you stay signed in and can enable it again in your account. Signing out or turning off sync does not undo a Star. Registration works without either option.

For assisted entry, install Chrome, Git and Node.js 22+, then run the commands above on your computer. Open Registration helper → Connect helper → Open in Chrome. Navigate to the participant form in that separate window, sign in yourself if necessary and keep the form in the newest tab. Return to the calendar, choose Scan form, review the destination and explicitly select values. The local tool fills matching empty inputs without submitting. Review everything on the external site, which may autosave. Never submit sample data. Save your draft before closing the separate browser and stopping the tool with Ctrl+C. If the form cannot be matched, use individual copy buttons.
