// /direction — the direction chain page (Vision → Objective → KeyResult →
// Project → Milestone → Task → Evidence). The session guard runs at the
// dashboard layout (and at the middleware edge); the tree renders on the
// client from /api/visions. Protected prefix: /direction (middleware list).

import { PageHeader } from "@/components/shared/page-header";
import { DirectionClient } from "./direction-client";

export default function DirectionPage() {
  return (
    <>
      <PageHeader
        voiceClip="direction"
        title="چشم‌انداز و جهت"
        description="نقشهٔ بالای همهٔ کارها: چشم‌انداز → هدف → نتیجهٔ کلیدی → پروژه. پیشرفت اینجا یک عدد است، نه یک نظر."
      />
      <DirectionClient />
    </>
  );
}
