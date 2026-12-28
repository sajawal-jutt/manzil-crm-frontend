"use client";

import { useState } from "react";
import { LeadDetailModal } from "@/components/LeadDetailModal";
import { getLead, type Lead } from "@/lib/api";

/** Opens the full lead popup from a list that only holds a lead's id, such as todos and tasks. */
export function useLeadPopup(onChanged: () => void) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openLead(id: string) {
    if (openingId) return;
    setOpeningId(id);
    setError(null);
    try {
      setLead(await getLead(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open this lead.");
    } finally {
      setOpeningId(null);
    }
  }

  const popup = <LeadDetailModal key={lead?.id} lead={lead} onClose={() => setLead(null)} onChanged={onChanged} />;
  return { openLead, openingId, error, popup };
}
