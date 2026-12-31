"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Failure } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { loadTemplatesAction } from "../actions";
import type { TemplateList } from "../definition";
import { together } from "@/lib/reads/together";

export function useTemplates() {
  const [data, setData] = useState<TemplateList | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  const here = useRef(false);

  const load = useCallback(async () => {
    setFailure(null);
    const result = await reach(together(loadTemplatesAction));
    if (!here.current) return;
    if (result.ok) setData(result.data);
    else { setData(null); setFailure(result); }
  }, []);

  useEffect(() => { here.current = true; void load(); return () => { here.current = false; }; }, [load]);

  return { data, failure, reload: load, update: setData };
}
