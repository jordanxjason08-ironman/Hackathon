import type { Metadata } from "next";
import { MyEventsPage } from "@/components/tracking/MyEventsPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "My events | Hackathon Calendar",
  description: "Track your hackathon registrations and check-in dates on this browser.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default MyEventsPage;
