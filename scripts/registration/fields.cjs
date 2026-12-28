// Executed in the separate registration page. No field values leave this function.
function identify() {
  const rules = {
    姓名: [
      "name",
      "fullname",
      "yourname",
      "yourfullname",
      "realname",
      "姓名",
      "真实姓名",
      "您的姓名",
      "请填写真实姓名",
    ],
    邮箱: [
      "email",
      "emailaddress",
      "youremail",
      "youremailaddress",
      "contactemail",
      "邮箱",
      "电子邮箱",
      "电子邮件",
      "常用邮箱",
      "联系邮箱",
    ],
    手机号: [
      "tel",
      "mobile",
      "phone",
      "phonenumber",
      "mobilenumber",
      "mobilephone",
      "contactnumber",
      "手机号",
      "手机号码",
      "手机",
      "联系电话",
      "联系电话号码",
    ],
    微信号: ["wechat", "wechatid", "微信", "微信号"],
    "常驻城市／区县": ["city", "currentcity", "addresslevel2", "城市", "所在城市", "常驻城市"],
    "常驻省份／地区": ["province", "addresslevel1", "省份", "常驻省份地区"],
    "链接／主页（选填）": [
      "portfolio",
      "portfoliourl",
      "portfoliolink",
      "personalwebsite",
      "personalwebsiteurl",
      "个人主页",
      "作品链接",
      "个人网站",
    ],
    介绍自己: [
      "bio",
      "shortbio",
      "aboutyou",
      "aboutme",
      "selfintroduction",
      "个人简介",
      "自我介绍",
      "介绍自己",
      "一句话介绍",
    ],
    "公司／工作室名称": ["organization", "company", "companyname", "公司", "公司名称", "公司工作室名称"],
    "具体岗位／职业方向": ["jobtitle", "organizationtitle", "岗位", "职位", "具体岗位职业方向"],
    技能标签: ["skills", "技能", "技能标签"],
    最高学历: ["highestdegree", "最高学历"],
  };
  const visible = (el) =>
    el.getClientRects().length > 0 &&
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    !el.closest("[inert],[aria-hidden=true],[hidden]") &&
    el.getBoundingClientRect().width > 12 &&
    el.getBoundingClientRect().height > 8;
  const inputs = Array.from(document.querySelectorAll("input,textarea")).filter(visible);
  if (inputs.some((el) => el.type === "password")) return [];
  const candidates = [];
  for (const el of inputs) {
    if (
      !["text", "email", "tel", "url", "textarea"].includes(el.type) ||
      el.disabled ||
      el.readOnly ||
      el.matches(":disabled") ||
      el.autocomplete === "one-time-code"
    )
      continue;
    const label =
      el.labels?.[0]?.innerText ||
      el.getAttribute("aria-label") ||
      document.getElementById(el.getAttribute("aria-labelledby") || "")?.innerText ||
      (el.previousElementSibling?.matches("label") && el.previousElementSibling.innerText) ||
      "";
    const hints = [label, el.placeholder, el.name, el.id, el.autocomplete].join(" ");
    if (
      /队友|队长|导师|老师|监护|家长|父母|紧急|推荐人|邀请码|验证码|密码|确认邮箱|订阅|学校邮箱|emergency|teammate|team.member|mentor|parent|guardian|confirm|password|captcha|one.time|verification|invite|referral|newsletter|subscribe|student.email|school.email/i.test(
        hints,
      )
    )
      continue;
    const normalize = (s) =>
      s
        .toLowerCase()
        .split(/[*＊·（(：:\n]|选填|必填/)[0]
        .replace(/[\s_\-/／]+/g, "");
    const key = Object.keys(rules).find((k) =>
      rules[k].includes(normalize(label || el.placeholder || el.name || el.autocomplete || "")),
    );
    if (
      !key ||
      (el.type === "email" && key !== "邮箱") ||
      (el.type === "tel" && key !== "手机号") ||
      (el.type === "url" && key !== "链接／主页（选填）")
    )
      continue;
    candidates.push({ el, key, label: normalize(label || el.placeholder || el.name || el.autocomplete || "") });
  }
  // Distinct fields in a single form, never another team member or an isolated sign-in prompt.
  if (new Set(candidates.map((x) => x.el.form)).size !== 1 || new Set(candidates.map((x) => x.key)).size < 2)
    return [];
  return candidates.filter((x) => !x.el.value && candidates.filter((y) => y.key === x.key).length === 1);
}
async function inspect(page) {
  const href = page.url();
  if (!href.startsWith("https://")) return null;
  const handles = await page.evaluateHandle(identify);
  const fields = await handles.evaluate((items) => items.map(({ key }) => key));
  if (href !== page.url()) {
    await handles.dispose();
    return null;
  }
  return { handles, fields, href, host: new URL(href).hostname };
}
async function apply(page, snapshot, values) {
  if (page.url() !== snapshot.href) return [];
  const now = await page.evaluateHandle(identify);
  try {
    const changed = await snapshot.handles.evaluate(
      (prior, { now, values, href }) => {
        const wrote = [];
        for (const { key, el, label } of prior) {
          if (
            location.href !== href ||
            !el.isConnected ||
            el.value ||
            !Object.hasOwn(values, key) ||
            !now.some((x) => x.key === key && x.el === el && x.label === label)
          )
            continue;
          const value = values[key];
          if (!value || (el.maxLength >= 0 && el.maxLength < value.length)) continue;
          const proto =
            el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          wrote.push(key);
        }
        return wrote;
      },
      { now, values, href: snapshot.href },
    );
    await page.waitForTimeout(350);
    if (page.url() !== snapshot.href) return [];
    return await snapshot.handles.evaluate(
      (prior, { changed, values }) =>
        prior
          .filter(
            ({ key, el }) =>
              changed.includes(key) && el.isConnected && el.value === values[key] && el.validity.valid,
          )
          .map(({ key }) => key),
      { changed, values },
    );
  } finally {
    await now.dispose();
  }
}
module.exports = { identify, inspect, apply };
