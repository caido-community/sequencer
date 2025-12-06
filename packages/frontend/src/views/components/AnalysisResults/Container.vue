<script setup lang="ts">
import Button from "primevue/button";
import ProgressBar from "primevue/progressbar";
import { computed, ref } from "vue";

import { useSDK } from "@/plugins/sdk";
import type { Session, TestResult, TestStatus } from "@/types";

const props = defineProps<{
  session: Session | undefined;
}>();

const emit = defineEmits<{
  update: [session: Session];
}>();

const sdk = useSDK();

const loading = ref(false);

const analysis = computed(() => props.session?.analysis);
const canAnalyze = computed(() => (props.session?.tokens.length ?? 0) >= 10);

const runAnalysis = async () => {
  if (props.session === undefined) return;

  loading.value = true;
  const result = await sdk.backend.runAnalysis(props.session.id);
  loading.value = false;

  if (result.kind === "Ok") {
    const sessionResult = await sdk.backend.getSession(props.session.id);
    if (sessionResult.kind === "Ok") {
      emit("update", sessionResult.value);
    }
    sdk.window.showToast("Analyse terminée", { variant: "success" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const getStatusConfig = (status: TestStatus) => {
  const configs = {
    pass: {
      label: "PASS",
      description: "Token suffisamment aléatoire",
      bgClass: "bg-green-900/50",
      borderClass: "border-green-500",
      textClass: "text-green-400",
      iconClass: "fas fa-check-circle",
    },
    weak: {
      label: "WEAK",
      description: "Faiblesses détectées, prudence",
      bgClass: "bg-yellow-900/50",
      borderClass: "border-yellow-500",
      textClass: "text-yellow-400",
      iconClass: "fas fa-exclamation-triangle",
    },
    fail: {
      label: "FAIL",
      description: "Patterns prévisibles, vulnérable",
      bgClass: "bg-red-900/50",
      borderClass: "border-red-500",
      textClass: "text-red-400",
      iconClass: "fas fa-times-circle",
    },
  };
  return configs[status];
};

const getTestStatusColor = (status: TestStatus) => {
  if (status === "pass") return "text-green-400";
  if (status === "weak") return "text-yellow-400";
  return "text-red-400";
};

const getTestStatusIcon = (status: TestStatus) => {
  if (status === "pass") return "fas fa-check";
  if (status === "weak") return "fas fa-minus";
  return "fas fa-times";
};

const getProgressValue = (test: TestResult) => {
  if (test.name === "Shannon Entropy") {
    return Math.min((test.value / 5) * 100, 100);
  }
  if (test.name === "Character Distribution") {
    return Math.max(0, (1 - test.value) * 100);
  }
  return Math.min(test.value * 100, 100);
};

const getProgressColor = (status: TestStatus) => {
  if (status === "pass") return "bg-green-500";
  if (status === "weak") return "bg-yellow-500";
  return "bg-red-500";
};
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-sm font-semibold text-surface-200">Résultats</h2>
      <Button
        v-if="session !== undefined"
        label="Analyser"
        icon="fas fa-flask"
        size="small"
        :loading="loading"
        :disabled="!canAnalyze"
        @click="runAnalysis"
      />
    </div>

    <div
      v-if="session === undefined"
      class="flex-1 flex items-center justify-center"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-chart-bar text-2xl mb-2"></i>
        <p class="text-sm">Aucune session sélectionnée</p>
      </div>
    </div>

    <div
      v-else-if="analysis === undefined"
      class="flex-1 flex items-center justify-center"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-flask text-2xl mb-2"></i>
        <p class="text-sm">Aucune analyse effectuée</p>
        <p class="text-xs mt-1">
          <span v-if="canAnalyze">Cliquez sur "Analyser" pour démarrer</span>
          <span v-else
            >Minimum 10 tokens requis ({{ session.tokens.length }}/10)</span
          >
        </p>
      </div>
    </div>

    <div v-else class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-4">
      <div
        :class="[
          getStatusConfig(analysis.overallStatus).bgClass,
          getStatusConfig(analysis.overallStatus).borderClass,
        ]"
        class="p-4 rounded-lg border-2"
      >
        <div class="flex items-center gap-3">
          <i
            :class="[
              getStatusConfig(analysis.overallStatus).iconClass,
              getStatusConfig(analysis.overallStatus).textClass,
            ]"
            class="text-3xl"
          ></i>
          <div>
            <div
              :class="getStatusConfig(analysis.overallStatus).textClass"
              class="text-2xl font-bold"
            >
              {{ getStatusConfig(analysis.overallStatus).label }}
            </div>
            <div class="text-surface-300 text-sm">
              {{ getStatusConfig(analysis.overallStatus).description }}
            </div>
          </div>
        </div>

        <div class="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div class="bg-surface-800/50 p-2 rounded">
            <div class="text-surface-500 text-xs">Entropie totale</div>
            <div class="text-surface-200 font-mono">
              {{ analysis.entropy.toFixed(2) }} bits
            </div>
          </div>
          <div class="bg-surface-800/50 p-2 rounded">
            <div class="text-surface-500 text-xs">Entropie/char</div>
            <div class="text-surface-200 font-mono">
              {{ analysis.entropyPerChar.toFixed(4) }} bits
            </div>
          </div>
        </div>
      </div>

      <div class="space-y-3">
        <h3 class="text-sm font-semibold text-surface-300">
          Tests statistiques
        </h3>

        <div
          v-for="test in analysis.tests"
          :key="test.name"
          class="bg-surface-800 p-3 rounded-lg"
        >
          <div class="flex items-center justify-between mb-2">
            <div class="flex items-center gap-2">
              <i
                :class="[
                  getTestStatusIcon(test.status),
                  getTestStatusColor(test.status),
                ]"
                class="text-sm"
              ></i>
              <span class="text-surface-200 text-sm font-medium">{{
                test.name
              }}</span>
            </div>
            <span
              :class="getTestStatusColor(test.status)"
              class="text-xs font-bold uppercase"
            >
              {{ test.status }}
            </span>
          </div>

          <p class="text-surface-500 text-xs mb-2">{{ test.description }}</p>

          <ProgressBar
            :value="getProgressValue(test)"
            :show-value="false"
            style="height: 6px"
            :pt="{
              value: { class: getProgressColor(test.status) },
            }"
          />

          <p class="text-surface-400 text-xs mt-2 font-mono">
            {{ test.details }}
          </p>
        </div>
      </div>

      <div class="text-xs text-surface-500 text-center pb-2">
        Analysé le {{ new Date(analysis.analyzedAt).toLocaleString() }} •
        {{ analysis.tokenCount }} tokens
      </div>
    </div>
  </div>
</template>

