import Guestbook from "@/components/Guestbook";
import Hero from "@/components/Hero";
import LegacyAnchorRedirect from "@/components/LegacyAnchorRedirect";
import { SHOWCASES } from "@/lib/sections";

const PROJECT_IDS = SHOWCASES.map(({ id }) => id);

export default function Home() {
  return (
    <>
      <LegacyAnchorRedirect projectIds={PROJECT_IDS} />
      <main id="main-content" tabIndex={-1}>
        <Hero />
        <Guestbook />
      </main>
    </>
  );
}
