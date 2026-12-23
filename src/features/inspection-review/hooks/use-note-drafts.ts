import { useState } from 'react';
import { noteDraftsSchema } from '../inspection-review.schemas';
import type { NoteDrafts } from '../inspection-review.types';

function storageKey(inspectionId: string) {
  return `inspection-review-notes:${inspectionId}`;
}

function readDrafts(inspectionId: string): NoteDrafts {
  try {
    const stored: unknown = JSON.parse(
      window.sessionStorage.getItem(storageKey(inspectionId)) ?? '{}',
    );
    const parsed = noteDraftsSchema.safeParse(stored);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function writeDrafts(inspectionId: string, drafts: NoteDrafts) {
  try {
    if (Object.keys(drafts).length === 0) {
      window.sessionStorage.removeItem(storageKey(inspectionId));
    } else {
      window.sessionStorage.setItem(storageKey(inspectionId), JSON.stringify(drafts));
    }
  } catch {
    return;
  }
}

export function useNoteDrafts(inspectionId: string) {
  const [drafts, setDrafts] = useState(() => readDrafts(inspectionId));

  const update = (next: NoteDrafts) => {
    setDrafts(next);
    writeDrafts(inspectionId, next);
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
      const current = readDrafts(inspectionId);
      if (!current[key]?.trim()) {
        update({ ...current, [key]: text });
      }
    },
    clearDrafts: () => {
      update({});
    },
  };
}
