import Merune from "./Merune";

// Keep the chat entry point request-scoped. Session data stays in the browser.
export const dynamic = "force-dynamic";

export default function Home() {
  return <Merune />;
}
