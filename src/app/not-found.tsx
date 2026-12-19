import { BackLink } from "@/components/BackLink";

export default function NotFound() {
  return (
    <main className="detail" id="main-content">
      <BackLink />
      <h1>没有这场比赛</h1>
      <p className="lede">这场比赛不在当前清单里，可能已结束或尚未收录。返回日历可以继续查找其他赛事。</p>
    </main>
  );
}
