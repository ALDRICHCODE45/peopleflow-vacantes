import { BenefitsFold } from "./benefits-fold";
import type { publicDetailBenefits } from "./public-detail-content";

/** Benefits: icon tiles on desktop; below `lg` a plain list with hairlines that folds when long (vacancy-phone S3). */
export function BenefitsList({ benefits }: { benefits: ReturnType<typeof publicDetailBenefits> }) {
  return <BenefitsFold benefits={benefits.map(({ label, Icon }) => ({ label, icon: <Icon aria-hidden="true" className="size-5" strokeWidth={1.6} /> }))} />;
}
