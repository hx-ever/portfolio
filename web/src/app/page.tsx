import Hero from "@/components/Hero";
import LegacyAnchorRedirect from "@/components/LegacyAnchorRedirect";
import TraceBoard from "@/components/TraceBoard";
import { SHOWCASES } from "@/lib/sections";

const PROJECT_IDS = SHOWCASES.map(({ id }) => id);

export default function Home() {
  return (
    <>
      <LegacyAnchorRedirect projectIds={PROJECT_IDS} />
      <main id="main-content" tabIndex={-1}>
        <Hero />
        <TraceBoard />
      </main>
    </>
  );
}
