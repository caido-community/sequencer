<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";

import { useSDK } from "@/plugins/sdk";
import type { Session } from "@/types";
import { useRequestEditorStore } from "@/stores/requestEditor";

const props = defineProps<{
  session: Session | undefined;
}>();

defineEmits<{
  update: [session: Session];
}>();

const sdk = useSDK();

const requestContainerEl = ref<HTMLElement | undefined>(undefined);
const editorElement = ref<HTMLElement | undefined>(undefined);
const visibilityObserver = ref<IntersectionObserver | undefined>(undefined);
const sizeObserver = ref<ResizeObserver | undefined>(undefined);
const { setEditorView, setRequestEditorRef, pushRequestFromSession, eventBus, clearEditor } = useRequestEditorStore();

const handleActivation = () => {
  // Called when the page becomes visible/focused or container resizes
  ensureEditorMounted();
};

const handleRefreshEditors = () => {
  // Mirror quickssrf: when refresh event fires, ensure mounted then push content deterministically
  ensureEditorMounted();
  try {
    pushRequestFromSession(props.session);
  } catch {}
};

const initializeEditor = () => {
  if (requestContainerEl.value === undefined) return;

  // Ensure any previous editor view reference is cleared before re-creating
  try {
    setEditorView(undefined);
  } catch {}

  const requestEditor = sdk.ui.httpRequestEditor();
  const element = requestEditor.getElement();

  requestContainerEl.value.innerHTML = "";
  requestContainerEl.value.appendChild(element);

  editorElement.value = element;
  // Publish element ref to the store (mirrors quickssrf approach)
  try {
    setRequestEditorRef(element);
  } catch {}

  nextTick(() => {
    // Deterministic content push happens via refresh bus/pushRequestFromSession
    // Here we focus on acquiring the internal editor view with a short retry window.

    const tryAttachView = (attempt = 0) => {
      try {
        const view = (
          element as HTMLElement & {
            getEditorView?: () => {
              state: { doc: { length: number } };
              dispatch: (tr: any) => void;
            };
          }
        ).getEditorView?.();
        if (view) {
          setEditorView(view as any);
          // After view is set, push current session content (store will buffer/flush if needed)
          try {
            pushRequestFromSession(props.session);
          } catch {}
          return;
        }
      } catch (e) {
        // ignore and retry
      }
      if (attempt < 8) {
        setTimeout(() => tryAttachView(attempt + 1), 24);
      } else {
        console.warn("[Sequencer] Editor view not available after retries");
      }
    };

    tryAttachView(0);
  });
};

const updateEditorContent = () => {
  if (editorElement.value === undefined) return;

  const raw = props.session?.storedRequest?.rawRequest ?? "";

  try {
    const editorView = (
      editorElement.value as HTMLElement & {
        getEditorView?: () => {
          state: { doc: { length: number } };
          dispatch: (transaction: {
            changes: { from: number; to: number; insert: string };
          }) => void;
        };
      }
    ).getEditorView?.();

    if (editorView !== undefined) {
      editorView.dispatch({
        changes: {
          from: 0,
          to: editorView.state.doc.length,
          insert: raw,
        },
      });
    }
  } catch (e) {
    console.error("[Sequencer] Error updating editor:", e);
  }
};

const ensureEditorMounted = () => {
  if (!props.session?.storedRequest) return;
  const needsReinit =
    editorElement.value === undefined ||
    !editorElement.value.isConnected ||
    !requestContainerEl.value ||
    !requestContainerEl.value.contains(editorElement.value);

  if (needsReinit) {
    initializeEditor();
  } else {
    // If editor is mounted but empty while we have data, push content again
    try {
      const raw = props.session?.storedRequest?.rawRequest ?? "";
      const editorView = (
        editorElement.value as HTMLElement & {
          getEditorView?: () => {
            state: { doc: { length: number } };
            dispatch: (tr: any) => void;
          };
        }
      ).getEditorView?.();
      if (editorView && raw && editorView.state.doc.length === 0) {
        updateEditorContent();
      } else {
        updateEditorContent();
      }
    } catch {
      // If anything goes wrong, fallback to re-init
      initializeEditor();
    }
  }
};

onMounted(() => {
  if (props.session?.storedRequest !== undefined) {
    initializeEditor();
  }

  // Subscribe to store refresh bus (quickssrf pattern)
  try {
    eventBus.addEventListener("refreshEditors", handleRefreshEditors as any);
  } catch {}

  // Global activation listeners (fallbacks)
  try {
    document.addEventListener("visibilitychange", handleActivation);
    window.addEventListener("focus", handleActivation);
    // Fired from index.ts on sdk.navigation.addPage onEnter
    window.addEventListener("sequencer:page-enter", handleActivation as any);
    // Legacy window refresh event (kept for backward compatibility)
    window.addEventListener("sequencer:refresh-editors", handleActivation as any);
  } catch {}

  // Observe visibility/attachment to detect when the plugin page is activated via button
  nextTick(() => {
    if (!requestContainerEl.value) return;

    if (!visibilityObserver.value) {
      visibilityObserver.value = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              // When the container becomes visible (plugin activated), ensure editor is mounted
              ensureEditorMounted();
              break;
            }
          }
        },
        { root: null, threshold: 0.01 },
      );
      try {
        visibilityObserver.value.observe(requestContainerEl.value);
      } catch {}
    }

    // Observe size changes; some hosts render with 0x0 then expand later
    if (!sizeObserver.value) {
      sizeObserver.value = new ResizeObserver(() => {
        handleActivation();
      });
      try {
        sizeObserver.value.observe(requestContainerEl.value);
      } catch {}
    }
  });
});

onUnmounted(() => {
  // Clear the shared reference when the component is destroyed
  try {
    setEditorView(undefined);
  } catch {}
  try {
    setRequestEditorRef(undefined);
  } catch {}
  try {
    clearEditor();
  } catch {}

  try {
    visibilityObserver.value?.disconnect();
    visibilityObserver.value = undefined;
  } catch {}

  try {
    sizeObserver.value?.disconnect?.();
    sizeObserver.value = undefined;
  } catch {}

  try {
    document.removeEventListener("visibilitychange", handleActivation);
    window.removeEventListener("focus", handleActivation);
    window.removeEventListener("sequencer:page-enter", handleActivation as any);
    window.removeEventListener("sequencer:refresh-editors", handleActivation as any);
  } catch {}

  // Unsubscribe from store event bus
  try {
    eventBus.removeEventListener("refreshEditors", handleRefreshEditors as any);
  } catch {}
});

watch(
  () => props.session?.storedRequest,
  (newRequest, oldRequest) => {
    // When request is removed (e.g., navigate away or session without request),
    // clear editor references so that a fresh init happens next time
    if (newRequest === undefined) {
      try {
        setEditorView(undefined);
      } catch {}
      try {
        setRequestEditorRef(undefined);
      } catch {}
      try {
        clearEditor();
      } catch {}
      editorElement.value = undefined;
      if (requestContainerEl.value) {
        try {
          requestContainerEl.value.innerHTML = "";
        } catch {}
      }
      return;
    }

    // If we have a request to show, ensure the editor is actually mounted inside the container
    const needsReinit =
      editorElement.value === undefined ||
      !editorElement.value.isConnected ||
      !requestContainerEl.value ||
      !requestContainerEl.value.contains(editorElement.value);

    if (needsReinit) {
      nextTick(() => {
        initializeEditor();
      });
    } else {
      updateEditorContent();
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <div class="flex items-center justify-between mb-3 flex-shrink-0">
      <h2
        class="text-sm font-semibold text-surface-200 flex items-center gap-2"
      >
        <i class="fas fa-paper-plane text-primary-400"></i>
        Requête
      </h2>
      <div v-if="session?.storedRequest" class="flex items-center gap-2">
        <span
          class="text-xs px-2 py-0.5 rounded"
          :class="
            session.storedRequest.tls
              ? 'bg-green-900 text-green-300'
              : 'bg-yellow-900 text-yellow-300'
          "
        >
          {{ session.storedRequest.tls ? "HTTPS" : "HTTP" }}
        </span>
        <span class="text-xs text-surface-400">{{
          session.storedRequest.host
        }}</span>
      </div>
    </div>

    <div
      v-if="session === undefined"
      class="flex-1 flex items-center justify-center min-h-0"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-arrow-left text-2xl mb-2"></i>
        <p class="text-sm">Sélectionnez ou créez une session</p>
      </div>
    </div>

    <div
      v-else-if="session.storedRequest === undefined"
      class="flex-1 flex items-center justify-center min-h-0"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-paper-plane text-2xl mb-2"></i>
        <p class="text-sm">Aucune requête</p>
        <p class="text-xs mt-1">
          Clic droit sur une requête → "Send to Sequencer"
        </p>
      </div>
    </div>

    <div
      v-else
      ref="requestContainerEl"
      class="flex-1 min-h-0 overflow-hidden request-editor-container"
    ></div>
  </div>
</template>

<style scoped>
.request-editor-container {
  position: relative;
}

.request-editor-container :deep(caido-sdk-editor-http-request) {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  height: 100% !important;
  max-height: 100% !important;
  overflow: hidden;
}

.request-editor-container :deep(.cm-editor) {
  height: 100% !important;
  max-height: 100% !important;
}

.request-editor-container :deep(.cm-scroller) {
  overflow: auto !important;
}
</style>
