<script setup lang="ts">
import Column from "primevue/column";
import DataTable from "primevue/datatable";
import { computed } from "vue";

import type { Session, Token } from "@/types";

const props = defineProps<{
  session: Session | undefined;
}>();

const tokens = computed(() => props.session?.tokens ?? []);

const formatDate = (timestamp: number) => {
  return new Date(timestamp).toLocaleTimeString();
};

const getSourceBadge = (source: Token["source"]) => {
  const badges = {
    live: { label: "Live", class: "bg-green-900 text-green-300" },
    replay: { label: "Replay", class: "bg-blue-900 text-blue-300" },
    manual: { label: "Manuel", class: "bg-purple-900 text-purple-300" },
  };
  return badges[source];
};

const truncateToken = (value: string, maxLength = 40) => {
  if (value.length <= maxLength) return value;
  return value.substring(0, maxLength) + "...";
};
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-sm font-semibold text-surface-200">
        Tokens
        <span v-if="tokens.length > 0" class="text-surface-500 font-normal">
          ({{ tokens.length }})
        </span>
      </h2>
    </div>

    <div
      v-if="session === undefined"
      class="flex-1 flex items-center justify-center"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-list text-2xl mb-2"></i>
        <p class="text-sm">Aucune session sélectionnée</p>
      </div>
    </div>

    <div
      v-else-if="tokens.length === 0"
      class="flex-1 flex items-center justify-center"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-inbox text-2xl mb-2"></i>
        <p class="text-sm">Aucun token collecté</p>
        <p class="text-xs mt-1">
          Ajoutez des tokens manuellement ou configurez la capture
        </p>
      </div>
    </div>

    <div v-else class="flex-1 min-h-0 overflow-hidden">
      <DataTable
        :value="tokens"
        striped-rows
        scrollable
        scroll-height="flex"
        class="text-sm"
        :pt="{
          root: { class: 'h-full' },
          tableContainer: { class: 'h-full' },
        }"
      >
        <Column field="value" header="Token" style="min-width: 200px">
          <template #body="{ data }">
            <code class="text-xs bg-surface-800 px-2 py-1 rounded font-mono">
              {{ truncateToken(data.value) }}
            </code>
          </template>
        </Column>
        <Column field="source" header="Source" style="width: 100px">
          <template #body="{ data }">
            <span
              :class="getSourceBadge(data.source).class"
              class="text-xs px-2 py-0.5 rounded"
            >
              {{ getSourceBadge(data.source).label }}
            </span>
          </template>
        </Column>
        <Column field="capturedAt" header="Heure" style="width: 100px">
          <template #body="{ data }">
            <span class="text-surface-400 text-xs">
              {{ formatDate(data.capturedAt) }}
            </span>
          </template>
        </Column>
      </DataTable>
    </div>
  </div>
</template>

