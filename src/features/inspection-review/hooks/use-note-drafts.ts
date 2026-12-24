import { useState } from 'react';
import { privateDraftKey } from '@/lib/session-drafts';
import { noteDraftsSchema } from '../inspection-review.schemas';
import type { NoteDrafts } from '../inspection-review.types';

function storageKey(adminId: string, inspectionId: string) {
  return privateDraftKey(`inspection-review-notes:${adminId}:${inspectionId}`);
}

function readDrafts(key: string): NoteDrafts {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? '{}');
    const parsed = noteDraftsSchema.safeParse(stored);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function writeDrafts(key: string, drafts: NoteDrafts) {
  try {
    if (Object.keys(drafts).length === 0) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(drafts));
    }
  } catch {
    return;
  }
}

export function useNoteDrafts(adminId: string, inspectionId: string) {
  const draftsKey = storageKey(adminId, inspectionId);
  const [drafts, setDrafts] = useState(() => readDrafts(draftsKey));

  const update = (next: NoteDrafts) => {
    setDrafts(next);
    writeDrafts(draftsKey, next);
  };

  return {
    drafts,
    setDraft: (key: string, text: string) => {
      update({ ...drafts, [key]: text });
    },
    removeDraft: (key: string) => {
      update(Object.fromEntries(Object.entries(drafts).filter(([item]) => item !== key)));
    },
    restoreDraft: (key: string, text: string) => {
      const current = readDrafts(draftsKey);
      if (!current[key]?.trim()) {
        update({ ...current, [key]: text });
      }
    },
    clearDrafts: () => {
      update({});
    },
  };
}
