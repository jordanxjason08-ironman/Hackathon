import { MemberAccess } from "./MemberAccess";
import { RegistrationProvider } from "./registration/Support";
import { VisitTracker } from "./VisitTracker";
import { SiteHeader } from "./SiteHeader";
import { LocaleProvider } from "./Locale";
import "@/app/globals.css";

export function SiteLayout({ en, children }: { en: boolean; children: React.ReactNode }) {
  return (
    <html lang={en ? "en" : "zh-CN"}>
      <body>
        <a className="skip-link" href="#main-content">
          {en ? "Skip to content" : "跳到主要内容"}
        </a>
        <LocaleProvider en={en}>
          <VisitTracker />
          <MemberAccess>
            <SiteHeader />
            <RegistrationProvider>{children}</RegistrationProvider>
          </MemberAccess>
        </LocaleProvider>
      </body>
    </html>
  );
}
