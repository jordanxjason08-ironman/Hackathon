import { Home, homeMeta, type HomeProps } from "@/components/Home";

export const dynamic = "force-dynamic";
const en = false;
export const generateMetadata = (props: HomeProps) => homeMeta(props, en);

export default async function HomePage(props: HomeProps) {
  const meta = await homeMeta(props, en);
  return <Home en={en} showGraph={typeof meta.robots === "object" && !!meta.robots?.index} />;
}
