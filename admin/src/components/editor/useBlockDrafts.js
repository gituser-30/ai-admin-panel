import { useCallback, useMemo, useRef, useState } from 'react';
import { api } from '@/api/client';
import { contentJson } from './editorUtils';

const MAX_UNDO = 30;
const COALESCE_MS = 1500;

/**
 * Keeps every section's edited text next to the last version known to be saved on the server.
 * "Unsaved" is worked out by comparing the two, so switching sections, undo and failed saves
 * can never silently drop an edit.
 */
export function useBlockDrafts() {
  const [blocks, setBlocksState] = useState([]);
  const [saved, setSavedState] = useState({}); // blockId -> JSON of the content last stored on the server
  const [undoLen, setUndoLen] = useState(0);
  const undoRef = useRef([]);
  const [saving, setSaving] = useState(false);

  const blocksRef = useRef([]);
  const savedRef = useRef({});
  const queueRef = useRef(Promise.resolve());
  const lastEditRef = useRef({ blockId: null, key: null, at: 0 });

  const setBlocks = useCallback((next) => {
    const value = typeof next === 'function' ? next(blocksRef.current) : next;
    blocksRef.current = value;
    setBlocksState(value);
  }, []);

  const setSaved = useCallback((patch) => {
    savedRef.current = { ...savedRef.current, ...patch };
    setSavedState(savedRef.current);
  }, []);

  /** Replace everything with a fresh copy from the server. */
  const load = useCallback(
    (list) => {
      const map = {};
      for (const b of list) map[b._id] = contentJson(b);
      savedRef.current = map;
      setSavedState(map);
      undoRef.current = [];
      setUndoLen(0);
      setBlocks(list);
    },
    [setBlocks]
  );

  /** Make sure blocks that were added or copied are tracked as "saved". */
  const trackNew = useCallback(
    (block) => setSaved({ [block._id]: contentJson(block) }),
    [setSaved]
  );

  const dirtyIds = useMemo(
    () => blocks.filter((b) => saved[b._id] !== undefined && contentJson(b) !== saved[b._id]).map((b) => b._id),
    [blocks, saved]
  );

  /** Run server work one step at a time so saves and edits never overlap. */
  const run = useCallback((fn) => {
    const p = queueRef.current.then(fn);
    queueRef.current = p.catch(() => {});
    return p;
  }, []);

  const editField = useCallback(
    (blockId, key, value) => {
      const current = blocksRef.current.find((b) => b._id === blockId);
      if (!current) return;
      const now = Date.now();
      const last = lastEditRef.current;
      const coalesce = last.blockId === blockId && last.key === key && now - last.at < COALESCE_MS;
      lastEditRef.current = { blockId, key, at: now };
      if (!coalesce) {
        undoRef.current = [...undoRef.current.slice(-(MAX_UNDO - 1)), { blockId, content: current.content }];
        setUndoLen(undoRef.current.length);
      }
      setBlocks((prev) =>
        prev.map((b) => (b._id === blockId ? { ...b, content: { ...b.content, [key]: value } } : b))
      );
    },
    [setBlocks]
  );

  const undo = useCallback(() => {
    const entry = undoRef.current[undoRef.current.length - 1];
    if (!entry) return;
    undoRef.current = undoRef.current.slice(0, -1);
    setUndoLen(undoRef.current.length);
    lastEditRef.current = { blockId: null, key: null, at: 0 };
    setBlocks((list) => list.map((b) => (b._id === entry.blockId ? { ...b, content: entry.content } : b)));
  }, [setBlocks]);

  /** Save the listed sections (default: every unsaved one). Not queued: call inside run() or via saveBlocks. */
  const saveNow = useCallback(
    async (ids) => {
      const targets =
        ids ||
        blocksRef.current
          .filter((b) => savedRef.current[b._id] !== undefined && contentJson(b) !== savedRef.current[b._id])
          .map((b) => b._id);
      const failed = [];
      let savedCount = 0;
      let lastError = null;
      for (const id of targets) {
        const block = blocksRef.current.find((b) => b._id === id);
        if (!block) continue;
        const sent = contentJson(block);
        if (savedRef.current[id] === sent) continue;
        try {
          const { data } = await api.patch(`/blocks/${id}`, { content: block.content });
          savedCount += 1;
          const serverBlock = data?.block;
          const stillSame = contentJson(blocksRef.current.find((b) => b._id === id)) === sent;
          if (serverBlock && stillSame) {
            // Take the server's cleaned-up copy only if nothing was typed meanwhile.
            setBlocks((prev) => prev.map((b) => (b._id === id ? { ...b, ...serverBlock } : b)));
            setSaved({ [id]: contentJson(serverBlock) });
          } else {
            setSaved({ [id]: sent });
          }
        } catch (err) {
          failed.push(id);
          lastError = err;
        }
      }
      return { ok: failed.length === 0, failed, error: lastError, savedCount };
    },
    [setBlocks, setSaved]
  );

  const saveBlocks = useCallback(
    (ids) =>
      run(async () => {
        setSaving(true);
        try {
          return await saveNow(ids);
        } finally {
          setSaving(false);
        }
      }),
    [run, saveNow]
  );

  /** Use the server's copy of a section (after a visual edit) and forget undo steps for it. */
  const applyServerBlock = useCallback(
    (serverBlock) => {
      setBlocks((prev) => prev.map((b) => (b._id === serverBlock._id ? serverBlock : b)));
      setSaved({ [serverBlock._id]: contentJson(serverBlock) });
      undoRef.current = undoRef.current.filter((u) => u.blockId !== serverBlock._id);
      setUndoLen(undoRef.current.length);
    },
    [setBlocks, setSaved]
  );

  return {
    blocks,
    blocksRef,
    setBlocks,
    load,
    trackNew,
    dirtyIds,
    saving,
    canUndo: undoLen > 0,
    editField,
    undo,
    run,
    saveNow,
    saveBlocks,
    applyServerBlock
  };
}
