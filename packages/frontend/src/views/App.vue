<script setup lang="ts">
import Card from "primevue/card";
import Splitter from "primevue/splitter";
import SplitterPanel from "primevue/splitterpanel";
import { onMounted, onUnmounted, ref, watch } from "vue";

import AnalysisResults from "./components/AnalysisResults/Container.vue";
import ReplayConfig from "./components/ReplayConfig/Container.vue";
import RequestViewer from "./components/RequestViewer/Container.vue";
import SessionList from "./components/SessionList/Container.vue";
import TokenTable from "./components/TokenTable/Container.vue";

import { clearPendingRequest, pendingRequestRef } from "@/index";
import { useSDK } from "@/plugins/sdk";
import { useRequestEditorStore } from "@/stores/requestEditor";
import type { Session } from "@/types";

const sdk = useSDK();

const LAST_SESSION_KEY = "sequencer:lastSessionId";

const requestEditorStore = useRequestEditorStore();

const currentSession = ref<Session | undefined>(undefined);
const sessionListKey = ref(0);
const sessionListRef = ref<{ loadSessions: () => Promise<void> } | undefined>(
  undefined,
);

const handleSessionSelect = async (session: Session | undefined) => {
  currentSession.value = session;
  // Ensure we have the freshest data (including storedRequest)
  if (session !== undefined) {
    const result = await sdk.backend.getSession(session.id);
    if (result.kind === "Ok") {
      currentSession.value = result.value;
    }
  }
};

const handleSessionUpdate = (session: Session) => {
  currentSession.value = session;
  // Refresh the session list to update indicators
  sessionListRef.value?.loadSessions();
};

const refreshSession = async () => {
  if (currentSession.value !== undefined) {
    const result = await sdk.backend.getSession(currentSession.value.id);
    if (result.kind === "Ok") {
      currentSession.value = result.value;
    }
  }
  // Also refresh the session list to update token counts
  sessionListRef.value?.loadSessions();
};

const handlePendingRequest = async () => {
  const pending = pendingRequestRef.value;
  if (pending !== undefined) {
    console.log("[App] Handling pending request:", pending);
    const pathPreview =
      pending.request.path.length > 30
        ? pending.request.path.substring(0, 30) + "..."
        : pending.request.path;
    const name = `${pending.request.method} ${pending.request.host}${pathPreview}`;
    console.log("[App] Creating session with name:", name);

    // Only pass response if it exists to avoid serialization issues
    const result =
      pending.response !== undefined
        ? await sdk.backend.createSession(
            name,
            pending.request,
            pending.response,
          )
        : await sdk.backend.createSession(name, pending.request);

    console.log("[App] Create session result:", result);
    if (result.kind === "Ok") {
      currentSession.value = result.value;
      clearPendingRequest();
      sessionListKey.value++;
      console.log(
        "[App] Session created successfully, key incremented to:",
        sessionListKey.value,
      );
    } else {
      console.error("[App] Failed to create session:", result.error);
      sdk.window.showToast(`Failed to create session: ${result.error}`, {
        variant: "error",
      });
    }
  } else {
    console.log("[App] No pending request");
  }
};

// Persist the last selected session id whenever it changes
watch(currentSession, (s) => {
  try {
    if (s?.id !== undefined && s.id !== "") {
      localStorage.setItem(LAST_SESSION_KEY, s.id);
    }
  } catch {
    // Fail silently - localStorage may not be available
  }
});

// Restore the last session when the page is entered or on mount
const restoreLastSessionIfNeeded = async () => {
  try {
    requestEditorStore.setLastSessionReady(false);
    let restored = false;
    // If we already have a session with a request, nothing to do except notifying viewers
    if (currentSession.value?.storedRequest === undefined) {
      const lastId = localStorage.getItem(LAST_SESSION_KEY);
      if (lastId !== null && lastId !== "") {
        const result = await sdk.backend.getSession(lastId);
        if (result.kind === "Ok") {
          currentSession.value = result.value;
          restored = true;
        } else {
          // Session likely deleted: clear stored id
          localStorage.removeItem(LAST_SESSION_KEY);
        }
      }
    }
    // Mark readiness and notify viewers after possible restore
    requestEditorStore.setLastSessionReady(true);
    try {
      // Prefer store-based refresh bus (mirrors quickssrf)
      requestEditorStore.refreshEditors();
    } catch {
      // Fail silently - refresh may not be needed
    }
    return restored;
  } catch {
    // Fail silently - session restore is best-effort
    return false;
  }
};

onMounted(() => {
  handlePendingRequest();
  // Try to restore last session when the Sequencer page is shown
  restoreLastSessionIfNeeded();
  try {
    window.addEventListener("sequencer:page-enter", restoreLastSessionIfNeeded);
  } catch {
    // Fail silently - event listener is optional
  }
});

onUnmounted(() => {
  try {
    window.removeEventListener(
      "sequencer:page-enter",
      restoreLastSessionIfNeeded,
    );
  } catch {
    // Fail silently - cleanup is best-effort
  }
});

watch(pendingRequestRef, () => {
  handlePendingRequest();
});
</script>

<template>
  <div class="h-full w-full flex flex-col bg-surface-900">
    <div class="p-3 border-b border-surface-700">
      <h1 class="text-xl font-bold text-surface-100 flex items-center gap-2">
        <i class="fas fa-random text-primary-400"></i>
        Sequencer
      </h1>
      <p class="text-sm text-surface-400 mt-1">
        Token randomness quality analysis (Session ID, CSRF, Reset Token)
      </p>
    </div>

    <!-- Splitter racine : laisser flex gérer la hauteur -->
    <Splitter class="flex-1 min-h-0">
      <SplitterPanel :size="20" :min-size="15">
        <Card
          class="h-full"
          :pt="{
            root: { class: 'h-full rounded-none border-r border-surface-700' },
            body: { class: 'h-full p-0' },
            content: { class: 'h-full min-h-0 flex flex-col p-3' },
          }"
        >
          <template #content>
            <SessionList
              ref="sessionListRef"
              :key="sessionListKey"
              :current-session="currentSession"
              @select="handleSessionSelect"
            />
          </template>
        </Card>
      </SplitterPanel>

      <SplitterPanel :size="80" :min-size="50">
        <Splitter layout="vertical" class="h-full min-h-0">
          <SplitterPanel :size="35" :min-size="20">
            <Splitter class="h-full min-h-0">
              <SplitterPanel :size="50" :min-size="30">
                <Card
                  class="h-full"
                  :pt="{
                    root: { class: 'h-full rounded-none' },
                    body: { class: 'h-full p-0' },
                    content: { class: 'h-full min-h-0 flex flex-col p-3' },
                  }"
                >
                  <template #content>
                    <RequestViewer
                      :session="currentSession"
                      @update="handleSessionUpdate"
                    />
                  </template>
                </Card>
              </SplitterPanel>

              <SplitterPanel :size="50" :min-size="30">
                <Card
                  class="h-full"
                  :pt="{
                    root: {
                      class: 'h-full rounded-none border-l border-surface-700',
                    },
                    body: { class: 'h-full p-0' },
                    content: { class: 'h-full min-h-0 flex flex-col p-3' },
                  }"
                >
                  <template #content>
                    <ReplayConfig
                      :session="currentSession"
                      @update="handleSessionUpdate"
                      @refresh="refreshSession"
                    />
                  </template>
                </Card>
              </SplitterPanel>
            </Splitter>
          </SplitterPanel>

          <SplitterPanel :size="65" :min-size="30" class="overflow-auto">
            <Splitter class="h-full min-h-0">
              <SplitterPanel :size="50" :min-size="30">
                <Card
                  class="h-full"
                  :pt="{
                    root: {
                      class: 'h-full rounded-none border-t border-surface-700',
                    },
                    body: { class: 'h-full p-0' },
                    content: { class: 'h-full min-h-0 flex flex-col p-3' },
                  }"
                >
                  <template #content>
                    <TokenTable :session="currentSession" />
                  </template>
                </Card>
              </SplitterPanel>

              <SplitterPanel :size="50" :min-size="30">
                <Card
                  class="h-full"
                  :pt="{
                    root: {
                      class:
                        'h-full rounded-none border-t border-l border-surface-700',
                    },
                    body: { class: 'h-full p-0' },
                    content: { class: 'h-full min-h-0 flex flex-col p-3' },
                  }"
                >
                  <template #content>
                    <AnalysisResults
                      :session="currentSession"
                      @update="handleSessionUpdate"
                    />
                  </template>
                </Card>
              </SplitterPanel>
            </Splitter>
          </SplitterPanel>
        </Splitter>
      </SplitterPanel>
    </Splitter>
  </div>
</template>
