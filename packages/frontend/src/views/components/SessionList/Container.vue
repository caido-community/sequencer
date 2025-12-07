<script setup lang="ts">
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import InputText from "primevue/inputtext";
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
const showNewDialog = ref(false);
const newSessionName = ref("");
const loading = ref(false);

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

const createSession = async () => {
  if (newSessionName.value.trim().length === 0) return;

  loading.value = true;
  const result = await sdk.backend.createSession(newSessionName.value.trim());
  loading.value = false;

  if (result.kind === "Ok") {
    showNewDialog.value = false;
    newSessionName.value = "";
    await loadSessions();
    emit("select", result.value);
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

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
      <Button
        icon="fas fa-plus"
        size="small"
        severity="secondary"
        @click="showNewDialog = true"
      />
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
        @click="selectSession(session)"
      >
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 min-w-0">
            <i
              :class="[
                getStatusIcon(session.overallStatus),
                getStatusColor(session.overallStatus),
              ]"
              class="text-xs"
            ></i>
            <span class="text-sm text-surface-200 truncate">{{
              session.name
            }}</span>
          </div>
          <Button
            icon="fas fa-trash"
            size="small"
            severity="danger"
            text
            class="opacity-0 group-hover:opacity-100 transition-opacity"
            @click="deleteSession(session.id, $event)"
          />
        </div>
        <div class="flex items-center gap-2 mt-1 text-xs text-surface-500">
          <span>{{ session.tokenCount }} tokens</span>
          <span v-if="session.hasRequest" class="text-blue-400">
            <i class="fas fa-paper-plane text-[8px]"></i>
          </span>
          <span v-if="session.isReplaying" class="text-green-400">
            <i class="fas fa-circle text-[8px] animate-pulse"></i> Replay
          </span>
        </div>
      </div>

      <div
        v-if="sessions.length === 0"
        class="text-center text-surface-500 text-sm py-8"
      >
        <i class="fas fa-inbox text-2xl mb-2"></i>
        <p>Aucune session</p>
        <p class="text-xs mt-1">
          Utilisez "Send to Sequencer" depuis une requête
        </p>
      </div>
    </div>

    <Dialog
      v-model:visible="showNewDialog"
      header="Nouvelle Session"
      :modal="true"
      :style="{ width: '400px' }"
    >
      <div class="flex flex-col gap-3">
        <InputText
          v-model="newSessionName"
          placeholder="Nom de la session"
          class="w-full"
          @keyup.enter="createSession"
        />
      </div>
      <template #footer>
        <Button
          label="Annuler"
          severity="secondary"
          @click="showNewDialog = false"
        />
        <Button label="Créer" :loading="loading" @click="createSession" />
      </template>
    </Dialog>
  </div>
</template>
