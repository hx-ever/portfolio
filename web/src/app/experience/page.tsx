import Experience from "@/components/Experience";
import { pageMetadata } from "@/lib/identity";

export const metadata = pageMetadata("experience", "/experience");

export default function ExperiencePage() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Experience />
    </main>
  );
}
