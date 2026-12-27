import { EventPage, metadataFor, type Props } from "@/components/Listing";

export const dynamic = "force-dynamic";
const en = false;
export const generateMetadata = (props: Props) => metadataFor(props, en);
export default function Page(props: Props) {
  return <EventPage params={props.params} en={en} />;
}
