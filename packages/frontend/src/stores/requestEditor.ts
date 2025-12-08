import { ref } from "vue";

import type { Session } from "@/types";

// A very lightweight bridge to the SDK HTTP request editor's internal view
// We only rely on the minimal shape we already use elsewhere (dispatch + state.doc.length)
type EditorTransaction = {
  changes?: { from: number; to: number; insert: string };
  selection?: { anchor: number; head: number };
  scrollIntoView?: boolean;
};

type EditorViewLike = {
  state: { doc: { length: number; toString: () => string } };
  dispatch: (tr: EditorTransaction) => void;
};

const editorViewRef = ref<EditorViewLike | undefined>(undefined);
const requestEditorRef = ref<HTMLElement | undefined>(undefined);
const responseEditorViewRef = ref<EditorViewLike | undefined>(undefined);

// Readiness + pending buffer to avoid races
const lastSessionReadyRef = ref<boolean>(false);
const pendingRawRequestRef = ref<string | undefined>(undefined);

// Event bus similar to quickssrf plugin to reliably refresh editors on page enter/restore
const eventBus = new EventTarget();
const refreshEvent = new CustomEvent("refreshEditors");

export function useRequestEditorStore() {
  const setEditorView = (view: EditorViewLike | undefined) => {
    editorViewRef.value = view;
    // If a pending buffer exists, flush it now that we have a view
    try {
      if (view && pendingRawRequestRef.value !== undefined) {
        view.dispatch({
          changes: {
            from: 0,
            to: view.state.doc.length,
            insert: pendingRawRequestRef.value,
          },
        });
        pendingRawRequestRef.value = undefined;
      }
    } catch {
      // Fail silently - editor may not be ready yet
    }
  };

  const getEditorView = () => editorViewRef.value;

  const setSelection = (from: number, to: number, scrollIntoView = true) => {
    const view = editorViewRef.value;
    if (!view) return;
    try {
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView });
    } catch (e) {
      // Fail silently — selection API shape can differ between editor versions
      // We intentionally avoid hard dependencies on CodeMirror classes here.
      console.warn("[Sequencer] Failed to set selection on request editor:", e);
    }
  };

  const clearSelection = () => {
    const view = editorViewRef.value;
    if (!view) return;
    try {
      // Collapse selection at current head by setting an empty range at 0
      view.dispatch({
        selection: { anchor: 0, head: 0 },
        scrollIntoView: false,
      });
    } catch (e) {
      // ignore
    }
  };

  // Response editor methods
  const setResponseEditorView = (view: EditorViewLike | undefined) => {
    responseEditorViewRef.value = view;
  };

  const getResponseEditorView = () => responseEditorViewRef.value;

  const setResponseSelection = (
    from: number,
    to: number,
    scrollIntoView = true,
  ) => {
    const view = responseEditorViewRef.value;
    if (!view) return;
    try {
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView });
    } catch (e) {
      console.warn(
        "[Sequencer] Failed to set selection on response editor:",
        e,
      );
    }
  };

  const clearResponseSelection = () => {
    const view = responseEditorViewRef.value;
    if (!view) return;
    try {
      view.dispatch({
        selection: { anchor: 0, head: 0 },
        scrollIntoView: false,
      });
    } catch (e) {
      // ignore
    }
  };

  const setRequestEditorRef = (el: HTMLElement | undefined) => {
    requestEditorRef.value = el;
  };

  const updateEditorContent = (raw: string) => {
    try {
      const view = editorViewRef.value;
      if (!view) {
        // Buffer until view exists
        pendingRawRequestRef.value = raw ?? "";
        return;
      }
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: raw ?? "" },
      });
    } catch (e) {
      // ignore
    }
  };

  const clearEditor = () => {
    try {
      const view = editorViewRef.value;
      if (!view) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: "" },
      });
    } catch (e) {
      // ignore
    }
  };

  const setLastSessionReady = (ready: boolean) => {
    lastSessionReadyRef.value = ready;
  };
  const getLastSessionReady = () => lastSessionReadyRef.value;

  const pushRequestFromSession = (session?: Session) => {
    const raw = session?.storedRequest?.rawRequest;
    if (raw === undefined || raw === "") {
      clearEditor();
      return;
    }
    updateEditorContent(raw);
  };

  const refreshEditors = () => {
    try {
      eventBus.dispatchEvent(refreshEvent);
    } catch {
      // Fail silently - event bus may not be ready
    }
  };

  return {
    // core (request editor)
    setEditorView,
    getEditorView,
    setSelection,
    clearSelection,
    // response editor
    setResponseEditorView,
    getResponseEditorView,
    setResponseSelection,
    clearResponseSelection,
    // editor element/content helpers
    setRequestEditorRef,
    updateEditorContent,
    clearEditor,
    // readiness + pending buffer
    setLastSessionReady,
    getLastSessionReady,
    pushRequestFromSession,
    // event bus
    eventBus,
    refreshEditors,
  };
}
