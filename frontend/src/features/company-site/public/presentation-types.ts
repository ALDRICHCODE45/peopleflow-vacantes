import type { PublicJobItem } from "@/features/jobs/types";
import type { PublicSite, PublicSiteV2 } from "./schema";

/** Serializable across the server/client boundary (React supports Map). */
export type CompanySitePreviewData = {
  company: PublicSite["company"];
  jobs: PublicJobItem[];
  jobsAvailable?: boolean;
  officeLabels: Map<string, string>;
};
export type CompanySitePresentationProps = CompanySitePreviewData & {
  /** A sections v2 document (the editor's `SiteDraftV2`, the public v2 read); a legacy
   * v1 document still renders, as its v2 read (default style and hero buttons). */
  site: PublicSiteV2["site"] | PublicSite["site"];
  selectedBlockId?: string | null;
  onSelectBlock?: (id: string) => void;
  /** Editor only: «Completar sección» in the preview (select the section and lead to what's missing).
   * Without it the button just selects the section. */
  onCompleteBlock?: (id: string) => void;
  /** Editor only: «Ingresar áreas manualmente» in an empty «Áreas de trabajo» that takes its
   * areas from the vacancies. Without it the empty state only informs. */
  onUseManualAreas?: (id: string) => void;
  /** Editor only: «Agregar área» in an empty manual «Áreas de trabajo» (add an area and open it).
   * Without it the button leads to the section like «Completar sección». */
  onAddArea?: (id: string) => void;
};
