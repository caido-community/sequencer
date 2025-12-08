<script setup lang="ts">
import Button from "primevue/button";
import TabPanel from "primevue/tabpanel";
import TabView from "primevue/tabview";
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";

import { useSDK } from "@/plugins/sdk";
import { useRequestEditorStore } from "@/stores/requestEditor";
import type { Session } from "@/types";

type EditorTransaction = {
  changes?: { from: number; to: number; insert: string };
  selection?: { anchor: number; head: number };
  scrollIntoView?: boolean;
};

type EditorViewLike = {
  state: { doc: { length: number; toString: () => string } };
  dispatch: (tr: EditorTransaction) => void;
};

type EditorElement = HTMLElement & {
  getEditorView?: () => EditorViewLike | undefined;
};

const props = defineProps<{
  session: Session | undefined;
}>();

defineEmits<{
  update: [session: Session];
}>();

const sdk = useSDK();

const activeTab = ref(0); // Default to response tab (index 0, now first)

const requestContainerEl = ref<HTMLElement | undefined>(undefined);
const editorElement = ref<HTMLElement | undefined>(undefined);
const responseContainerEl = ref<HTMLElement | undefined>(undefined);
const responseEditorElement = ref<HTMLElement | undefined>(undefined);
const visibilityObserver = ref<IntersectionObserver | undefined>(undefined);
const sizeObserver = ref<ResizeObserver | undefined>(undefined);
const {
  setEditorView,
  setRequestEditorRef,
  pushRequestFromSession,
  eventBus,
  clearEditor,
  setResponseEditorView,
} = useRequestEditorStore();

const openResponseSearch = async () => {
  if (responseEditorElement.value === undefined) return;

  try {
    const editorView = (
      responseEditorElement.value as EditorElement
    ).getEditorView?.();

    if (editorView !== undefined) {
      // Try to dynamically import and open search panel
      try {
        const { openSearchPanel } = await import("@codemirror/search");
        openSearchPanel(editorView as Parameters<typeof openSearchPanel>[0]);
      } catch (error) {
        console.warn("[Sequencer] Search panel not available:", error);
        sdk.window.showToast(
          "Search functionality not available in this editor",
          {
            variant: "warning",
          },
        );
      }
    }
  } catch (e) {
    console.error("[Sequencer] Failed to open response search:", e);
  }
};

const handleActivation = () => {
  // Called when the page becomes visible/focused or container resizes
  ensureEditorMounted();
  ensureResponseEditorMounted();
};

const handleRefreshEditors = () => {
  // Mirror quickssrf: when refresh event fires, ensure mounted then push content deterministically
  ensureEditorMounted();
  ensureResponseEditorMounted();
  try {
    pushRequestFromSession(props.session);
  } catch {
    // Fail silently - session may not be loaded yet
  }
};

const initializeEditor = () => {
  if (requestContainerEl.value === undefined) return;

  // Ensure any previous editor view reference is cleared before re-creating
  try {
    setEditorView(undefined);
  } catch {
    // Fail silently - view may already be undefined
  }

  const requestEditor = sdk.ui.httpRequestEditor();
  const element = requestEditor.getElement();

  requestContainerEl.value.innerHTML = "";
  requestContainerEl.value.appendChild(element);

  editorElement.value = element;
  // Publish element ref to the store (mirrors quickssrf approach)
  try {
    setRequestEditorRef(element);
  } catch {
    // Fail silently - store may not be ready
  }

  nextTick(() => {
    // Deterministic content push happens via refresh bus/pushRequestFromSession
    // Here we focus on acquiring the internal editor view with a short retry window.

    const tryAttachView = (attempt = 0) => {
      try {
        const view = (element as EditorElement).getEditorView?.();
        if (view !== undefined) {
          setEditorView(view);
          // After view is set, push current session content (store will buffer/flush if needed)
          try {
            pushRequestFromSession(props.session);
          } catch {
            // Fail silently - session may not be loaded yet
          }
          return;
        }
      } catch {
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
    const editorView = (editorElement.value as EditorElement).getEditorView?.();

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
  if (props.session?.storedRequest === undefined) return;
  const needsReinit =
    editorElement.value === undefined ||
    !editorElement.value.isConnected ||
    requestContainerEl.value === undefined ||
    !requestContainerEl.value.contains(editorElement.value);

  if (needsReinit) {
    initializeEditor();
  } else {
    // If editor is mounted but empty while we have data, push content again
    try {
      updateEditorContent();
    } catch {
      // If anything goes wrong, fallback to re-init
      initializeEditor();
    }
  }
};

const initializeResponseEditor = () => {
  if (responseContainerEl.value === undefined) return;

  try {
    // Clear any previous editor view reference
    setResponseEditorView(undefined);

    // Check if SDK has httpResponseEditor method
    type SdkUiWithResponseEditor = typeof sdk.ui & {
      httpResponseEditor?: () => { getElement: () => HTMLElement };
    };
    const responseEditor = (
      sdk.ui as SdkUiWithResponseEditor
    ).httpResponseEditor?.();
    if (responseEditor === undefined) {
      console.warn("[Sequencer] Response editor not available in SDK");
      return;
    }

    const element = responseEditor.getElement();
    responseContainerEl.value.innerHTML = "";
    responseContainerEl.value.appendChild(element);
    responseEditorElement.value = element;

    nextTick(() => {
      // Try to attach the response editor view to the store
      const tryAttachResponseView = (attempt = 0) => {
        try {
          const view = (element as EditorElement).getEditorView?.();
          if (view !== undefined) {
            setResponseEditorView(view);
            updateResponseEditorContent();
            return;
          }
        } catch {
          // ignore and retry
        }
        if (attempt < 8) {
          setTimeout(() => tryAttachResponseView(attempt + 1), 24);
        } else {
          console.warn(
            "[Sequencer] Response editor view not available after retries",
          );
          // Still try to update content even if we couldn't attach the view
          updateResponseEditorContent();
        }
      };

      tryAttachResponseView(0);
    });
  } catch (e) {
    console.warn("[Sequencer] Failed to initialize response editor:", e);
  }
};

const updateResponseEditorContent = () => {
  if (responseEditorElement.value === undefined) return;

  // Use actual response if available, otherwise show placeholder
  const responseText =
    props.session?.storedResponse?.rawResponse ??
    "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\n\r\nNo response captured yet. Use 'Send to Sequencer' on a request with a response.";

  try {
    const editorView = (
      responseEditorElement.value as EditorElement
    ).getEditorView?.();

    if (editorView !== undefined) {
      editorView.dispatch({
        changes: {
          from: 0,
          to: editorView.state.doc.length,
          insert: responseText,
        },
      });
    }
  } catch (e) {
    console.error("[Sequencer] Error updating response editor:", e);
  }
};

const ensureResponseEditorMounted = () => {
  if (props.session?.storedRequest === undefined) return;

  const needsReinit =
    responseEditorElement.value === undefined ||
    !responseEditorElement.value.isConnected ||
    responseContainerEl.value === undefined ||
    !responseContainerEl.value.contains(responseEditorElement.value);

  if (needsReinit) {
    initializeResponseEditor();
  } else {
    updateResponseEditorContent();
  }
};

onMounted(() => {
  if (props.session?.storedRequest !== undefined) {
    initializeEditor();
    initializeResponseEditor();
  }

  // Subscribe to store refresh bus (quickssrf pattern)
  try {
    eventBus.addEventListener(
      "refreshEditors",
      handleRefreshEditors as EventListener,
    );
  } catch {
    // Fail silently - event bus may not be available
  }

  // Global activation listeners (fallbacks)
  try {
    document.addEventListener("visibilitychange", handleActivation);
    window.addEventListener("focus", handleActivation);
    // Fired from index.ts on sdk.navigation.addPage onEnter
    window.addEventListener("sequencer:page-enter", handleActivation);
    // Legacy window refresh event (kept for backward compatibility)
    window.addEventListener("sequencer:refresh-editors", handleActivation);
  } catch {
    // Fail silently - event listeners are optional
  }

  // Observe visibility/attachment to detect when the plugin page is activated via button
  nextTick(() => {
    if (requestContainerEl.value === undefined) return;

    if (visibilityObserver.value === undefined) {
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
      } catch {
        // Fail silently - observer may fail on some browsers
      }
    }

    // Observe size changes; some hosts render with 0x0 then expand later
    if (sizeObserver.value === undefined) {
      sizeObserver.value = new ResizeObserver(() => {
        handleActivation();
      });
      try {
        sizeObserver.value.observe(requestContainerEl.value);
      } catch {
        // Fail silently - observer may fail on some browsers
      }
    }
  });
});

onUnmounted(() => {
  // Clear the shared reference when the component is destroyed
  try {
    setEditorView(undefined);
  } catch {
    // Fail silently - cleanup is best-effort
  }
  try {
    setResponseEditorView(undefined);
  } catch {
    // Fail silently - cleanup is best-effort
  }
  try {
    setRequestEditorRef(undefined);
  } catch {
    // Fail silently - cleanup is best-effort
  }
  try {
    clearEditor();
  } catch {
    // Fail silently - cleanup is best-effort
  }

  try {
    visibilityObserver.value?.disconnect();
    visibilityObserver.value = undefined;
  } catch {
    // Fail silently - cleanup is best-effort
  }

  try {
    sizeObserver.value?.disconnect?.();
    sizeObserver.value = undefined;
  } catch {
    // Fail silently - cleanup is best-effort
  }

  try {
    document.removeEventListener("visibilitychange", handleActivation);
    window.removeEventListener("focus", handleActivation);
    window.removeEventListener("sequencer:page-enter", handleActivation);
    window.removeEventListener("sequencer:refresh-editors", handleActivation);
  } catch {
    // Fail silently - cleanup is best-effort
  }

  // Unsubscribe from store event bus
  try {
    eventBus.removeEventListener(
      "refreshEditors",
      handleRefreshEditors as EventListener,
    );
  } catch {
    // Fail silently - cleanup is best-effort
  }
});

watch(
  () => props.session?.storedRequest,
  (newRequest) => {
    // When request is removed (e.g., navigate away or session without request),
    // clear editor references so that a fresh init happens next time
    if (newRequest === undefined) {
      try {
        setEditorView(undefined);
      } catch {
        // Fail silently - cleanup is best-effort
      }
      try {
        setRequestEditorRef(undefined);
      } catch {
        // Fail silently - cleanup is best-effort
      }
      try {
        clearEditor();
      } catch {
        // Fail silently - cleanup is best-effort
      }
      editorElement.value = undefined;
      if (requestContainerEl.value !== undefined) {
        try {
          requestContainerEl.value.innerHTML = "";
        } catch {
          // Fail silently - cleanup is best-effort
        }
      }
      return;
    }

    // If we have a request to show, ensure the editor is actually mounted inside the container
    const needsReinit =
      editorElement.value === undefined ||
      !editorElement.value.isConnected ||
      requestContainerEl.value === undefined ||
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

// Watch for changes to the response and update the response editor
watch(
  () => props.session?.storedResponse,
  (newResponse) => {
    // Update response editor content whenever response changes
    nextTick(() => {
      if (newResponse !== undefined) {
        const needsReinit =
          responseEditorElement.value === undefined ||
          !responseEditorElement.value.isConnected ||
          !responseContainerEl.value ||
          !responseContainerEl.value.contains(responseEditorElement.value);

        if (needsReinit) {
          initializeResponseEditor();
        } else {
          updateResponseEditorContent();
        }
      } else {
        // If no response, still update to show placeholder
        updateResponseEditorContent();
      }
    });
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
        <i class="fas fa-exchange-alt text-primary-400"></i>
        Response & Request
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
        <p class="text-sm">Select or create a session</p>
      </div>
    </div>

    <div
      v-else-if="session.storedRequest === undefined"
      class="flex-1 flex items-center justify-center min-h-0"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-paper-plane text-2xl mb-2"></i>
        <p class="text-sm">No request</p>
        <p class="text-xs mt-1">
          Right-click on a request → "Send to Sequencer"
        </p>
      </div>
    </div>

    <div v-else class="flex-1 min-h-0">
      <TabView
        v-model:active-index="activeTab"
        orientation="horizontal"
        class="h-full tab-view-container"
        :pt="{
          root: { class: 'h-full flex flex-col' },
          navContainer: { class: 'flex-shrink-0' },
          nav: { class: 'flex flex-row flex-shrink-0' },
          panelContainer: { class: 'flex-1 min-h-0 overflow-hidden' },
        }"
      >
        <TabPanel
          :pt="{
            root: { class: 'h-full' },
            content: { class: 'h-full p-0' },
          }"
        >
          <template #header>
            <div class="flex items-center gap-2">
              <span>Response</span>
              <Button
                v-tooltip.top="'Search (Ctrl+F)'"
                icon="fas fa-search"
                size="small"
                text
                rounded
                severity="secondary"
                class="w-6 h-6"
                @click.stop="openResponseSearch"
              />
            </div>
          </template>
          <div
            ref="responseContainerEl"
            class="h-full overflow-hidden response-editor-container"
          ></div>
        </TabPanel>

        <TabPanel
          header="Request"
          :pt="{
            root: { class: 'h-full' },
            content: { class: 'h-full p-0' },
          }"
        >
          <div
            ref="requestContainerEl"
            class="h-full overflow-hidden request-editor-container"
          ></div>
        </TabPanel>
      </TabView>
    </div>
  </div>
</template>

<style scoped>
/* Ensure TabView takes full height and uses horizontal tabs */
.tab-view-container :deep(.p-tabview-panels) {
  height: 100%;
  min-height: 0;
  flex: 1;
  overflow: hidden;
}

.tab-view-container :deep(.p-tabview-panel) {
  height: 100%;
  padding: 0 !important;
}

.tab-view-container :deep(.p-tabview-nav-container) {
  display: flex;
  flex-direction: column;
}

.tab-view-container :deep(.p-tabview-nav) {
  display: flex !important;
  flex-direction: row !important;
  flex-wrap: nowrap !important;
}

.tab-view-container :deep(.p-tabview-nav-content) {
  display: flex;
  flex-direction: row !important;
}

.request-editor-container,
.response-editor-container {
  position: relative;
  width: 100%;
  height: 100%;
}

.request-editor-container :deep(caido-sdk-editor-http-request),
.response-editor-container :deep(caido-sdk-editor-http-response) {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100% !important;
  height: 100% !important;
  max-height: 100% !important;
  overflow: hidden;
}

.request-editor-container :deep(.cm-editor),
.response-editor-container :deep(.cm-editor) {
  height: 100% !important;
  max-height: 100% !important;
}

.request-editor-container :deep(.cm-scroller),
.response-editor-container :deep(.cm-scroller) {
  overflow: auto !important;
}
</style>
