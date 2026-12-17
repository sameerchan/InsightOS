import { session } from "./store";
import Workspace from "./workspace";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ auth?: string }>;
}) {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, APP_URL } = process.env;
  return (
    <Workspace
      initial={await session()}
      google={!!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && APP_URL)}
      failed={(await searchParams).auth === "error"}
    />
  );
}
