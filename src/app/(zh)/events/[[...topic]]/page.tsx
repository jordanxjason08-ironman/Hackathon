import { Directory, metadataFor, type Props } from "@/components/Directory";

export const dynamic = "force-dynamic";
const en = false;
export const generateMetadata = (props: Props) => metadataFor(props, en);
export default function Page(props: Props) {
  return <Directory params={props.params} en={en} />;
}
