import { useEffect, useRef, useState } from 'react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

const NOTE_SAVE_DELAY_MS = 800;

type SavedNote = {
  note: string;
  version: number;
};

type AutosavedNoteOptions = {
  saved: SavedNote;
  unsavedNote: string | undefined;
  save: (note: string, baseVersion: number) => void;
};

export function useAutosavedNote({ saved, unsavedNote, save }: AutosavedNoteOptions) {
  const [note, setNote] = useState(unsavedNote ?? saved.note);
  const [base, setBase] = useState({ note, version: saved.version });
  const [sentNote, setSentNote] = useState(note);
  if (unsavedNote !== undefined && unsavedNote !== sentNote) {
    setSentNote(unsavedNote);
  }
  const debounced = useDebouncedValue(note, NOTE_SAVE_DELAY_MS);
  const lastSaved = useRef(note);
  const latest = useRef(note);
  const saveRef = useRef((value: string) => {
    save(value, base.version);
  });

  const takeSaved = () => {
    setBase({ note: saved.note, version: saved.version });
    setNote(saved.note);
    setSentNote(saved.note);
  };

  const isUntouched = unsavedNote === undefined && (note === sentNote || note === saved.note);
  if (isUntouched && saved.version > base.version) {
    takeSaved();
  }

  useEffect(() => {
    lastSaved.current = base.note;
  }, [base]);

  useEffect(() => {
    latest.current = note;
    saveRef.current = (value) => {
      save(value, base.version);
    };
  });

  useEffect(() => {
    if (debounced !== lastSaved.current) {
      lastSaved.current = debounced;
      saveRef.current(debounced);
    }
  }, [debounced]);

  useEffect(
    () => () => {
      if (latest.current !== lastSaved.current) {
        lastSaved.current = latest.current;
        saveRef.current(latest.current);
      }
    },
    [],
  );

  const flush = (isRetry = false) => {
    if (isRetry || note !== lastSaved.current) {
      lastSaved.current = note;
      save(note, base.version);
    }
  };

  return { note, setNote, flush, baseVersion: base.version, takeSaved };
}
