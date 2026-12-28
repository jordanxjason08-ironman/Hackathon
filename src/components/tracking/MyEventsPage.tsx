import { catalogEntry } from "@/lib/applications";
import { isHiddenCountry } from "@/lib/calendar";
import { readCache } from "@/lib/store";
import { MyEvents } from "./MyEvents";

export function MyEventsPage() {
  const catalog = readCache()
    .events.filter((event) => !isHiddenCountry(event.country))
    .map(catalogEntry);
  return <MyEvents catalog={catalog} />;
}
