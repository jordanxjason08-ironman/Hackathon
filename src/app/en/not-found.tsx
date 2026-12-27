import { BackLink } from "@/components/BackLink";

export default function NotFound() {
  return <main className="detail" id="main-content">
    <BackLink /><h1>Listing unavailable</h1>
    <p className="lede">This event or topic may have expired. Browse the calendar for current events.</p>
  </main>;
}
