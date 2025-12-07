<script setup lang="ts">
import Button from "primevue/button";
import { onMounted, ref } from "vue";

import { useSDK } from "@/plugins/sdk";
import type { Session, SessionSummary } from "@/types";

const props = defineProps<{
  currentSession: Session | undefined;
}>();

const emit = defineEmits<{
  select: [session: Session | undefined];
}>();

const sdk = useSDK();

const sessions = ref<SessionSummary[]>([]);
const editingSessionId = ref<string | null>(null);
const editingName = ref("");

const loadSessions = async () => {
  console.log("[SessionList] Loading sessions...");
  const result = await sdk.backend.getSessions();
  console.log("[SessionList] getSessions result:", result);
  if (result.kind === "Ok") {
    sessions.value = result.value;
    console.log("[SessionList] Sessions loaded:", sessions.value.length);
  } else {
    console.error("[SessionList] Failed to load sessions:", result.error);
  }
};

// Expose loadSessions so parent can call it
defineExpose({ loadSessions });

const selectSession = async (summary: SessionSummary) => {
  const result = await sdk.backend.getSession(summary.id);
  if (result.kind === "Ok") {
    emit("select", result.value);
  }
};

const deleteSession = async (id: string, event: Event) => {
  event.stopPropagation();
  const result = await sdk.backend.deleteSession(id);
  if (result.kind === "Ok") {
    await loadSessions();
    if (props.currentSession?.id === id) {
      emit("select", undefined);
    }
  }
};

const startRename = (session: SessionSummary, event: Event) => {
  event.stopPropagation();
  editingSessionId.value = session.id;
  editingName.value = session.name;
};

const cancelRename = () => {
  editingSessionId.value = null;
  editingName.value = "";
};

const saveRename = async (id: string, event: Event) => {
  event.stopPropagation();
  if (!editingName.value.trim()) {
    cancelRename();
    return;
  }

  const result = await sdk.backend.renameSession(id, editingName.value.trim());
  if (result.kind === "Ok") {
    await loadSessions();
    // If this is the current session, update it
    if (props.currentSession?.id === id) {
      const sessionResult = await sdk.backend.getSession(id);
      if (sessionResult.kind === "Ok") {
        emit("select", sessionResult.value);
      }
    }
  }
  cancelRename();
};

const getStatusColor = (status: string | undefined) => {
  if (status === "pass") return "text-green-400";
  if (status === "weak") return "text-yellow-400";
  if (status === "fail") return "text-red-400";
  return "text-surface-500";
};

const getStatusIcon = (status: string | undefined) => {
  if (status === "pass") return "fas fa-check-circle";
  if (status === "weak") return "fas fa-exclamation-triangle";
  if (status === "fail") return "fas fa-times-circle";
  return "fas fa-circle";
};

onMounted(loadSessions);
</script>

<template>
  <div class="flex flex-col h-full">
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-sm font-semibold text-surface-200">Sessions</h2>
    </div>

    <div class="flex-1 overflow-y-auto space-y-1">
      <div
        v-for="session in sessions"
        :key="session.id"
        class="p-2 rounded cursor-pointer transition-colors group"
        :class="
          currentSession?.id === session.id
            ? 'bg-primary-900/30 border border-primary-700'
            : 'hover:bg-surface-700 border border-transparent'
        "
        @click="editingSessionId !== session.id && selectSession(session)"
      >
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <i
              :class="[
                getStatusIcon(session.overallStatus),
                getStatusColor(session.overallStatus),
              ]"
              class="text-xs"
            ></i>
            <input
              v-if="editingSessionId === session.id"
              v-model="editingName"
              type="text"
              class="flex-1 text-sm bg-surface-600 text-surface-200 px-2 py-1 rounded border border-primary-700 focus:outline-none focus:border-primary-500"
              @click.stop
              @keyup.enter="saveRename(session.id, $event)"
              @keyup.esc="cancelRename"
              autofocus
            />
            <span v-else class="text-sm text-surface-200 truncate">{{
              session.name
            }}</span>
          </div>
          <div class="flex items-center gap-1">
            <template v-if="editingSessionId === session.id">
              <Button
                icon="fas fa-check"
                size="small"
                severity="success"
                text
                @click="saveRename(session.id, $event)"
              />
              <Button
                icon="fas fa-times"
                size="small"
                severity="secondary"
                text
                @click.stop="cancelRename"
              />
            </template>
            <template v-else>
              <Button
                icon="fas fa-edit"
                size="small"
                severity="secondary"
                text
                class="opacity-0 group-hover:opacity-100 transition-opacity"
                @click="startRename(session, $event)"
              />
              <Button
                icon="fas fa-trash"
                size="small"
                severity="danger"
                text
                class="opacity-0 group-hover:opacity-100 transition-opacity"
                @click="deleteSession(session.id, $event)"
              />
            </template>
          </div>
        </div>
        <div class="flex items-center gap-2 mt-1 text-xs text-surface-500">
          <span>{{ session.tokenCount }} tokens</span>
          <span v-if="session.hasRequest" class="text-blue-400">
            <i class="fas fa-paper-plane text-[8px]"></i>
          </span>
          <span v-if="session.isReplaying" class="text-green-400">
            <i class="fas fa-circle text-[8px] animate-pulse"></i> Running
          </span>
        </div>
      </div>

      <div
        v-if="sessions.length === 0"
        class="text-center text-surface-500 text-sm py-8"
      >
        <i class="fas fa-inbox text-2xl mb-2"></i>
        <p>No sessions</p>
        <p class="text-xs mt-1">
          Use "Send to Sequencer" from a request
        </p>
      </div>
    </div>
  </div>
</template>
