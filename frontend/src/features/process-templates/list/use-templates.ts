"use client";

import { useCallback, useEffect, useState } from "react";
import type { Failure } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { loadTemplatesAction } from "../actions";
import type { TemplateList } from "../definition";

export function useTemplates() {
  const [data, setData] = useState<TemplateList | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    const result = await reach(loadTemplatesAction());
    if (result.ok) setData(result.data);
    else { setData(null); setFailure(result); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return { data, failure, reload: load, update: setData };
}
