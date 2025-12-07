<script setup lang="ts">
import Button from "primevue/button";
import ProgressBar from "primevue/progressbar";
import { computed, ref } from "vue";

import { useSDK } from "@/plugins/sdk";
import type { Session, TestResult, TestStatus, KeyFinding } from "@/types";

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
    sdk.window.showToast("Analysis completed", { variant: "success" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const getSecurityRatingConfig = (rating: string) => {
  const configs: Record<string, {
    label: string;
    description: string;
    bgClass: string;
    borderClass: string;
    textClass: string;
    iconClass: string;
  }> = {
    secure: {
      label: "SECURE",
      description: "Token generation is cryptographically strong",
      bgClass: "bg-green-900/50",
      borderClass: "border-green-500",
      textClass: "text-green-400",
      iconClass: "fas fa-shield-alt",
    },
    moderate: {
      label: "MODERATE",
      description: "Some weaknesses detected, review recommended",
      bgClass: "bg-yellow-900/50",
      borderClass: "border-yellow-500",
      textClass: "text-yellow-400",
      iconClass: "fas fa-exclamation-triangle",
    },
    weak: {
      label: "WEAK",
      description: "Significant vulnerabilities found",
      bgClass: "bg-orange-900/50",
      borderClass: "border-orange-500",
      textClass: "text-orange-400",
      iconClass: "fas fa-exclamation-circle",
    },
    critical: {
      label: "CRITICAL",
      description: "Token is predictable - immediate action required",
      bgClass: "bg-red-900/50",
      borderClass: "border-red-500",
      textClass: "text-red-400",
      iconClass: "fas fa-times-circle",
    },
  };
  return configs[rating] ?? configs.moderate;
};

const getStatusConfig = (status: TestStatus) => {
  const configs = {
    pass: {
      label: "PASS",
      bgClass: "bg-green-900/50",
      borderClass: "border-green-500",
      textClass: "text-green-400",
      iconClass: "fas fa-check-circle",
    },
    weak: {
      label: "WEAK",
      bgClass: "bg-yellow-900/50",
      borderClass: "border-yellow-500",
      textClass: "text-yellow-400",
      iconClass: "fas fa-exclamation-triangle",
    },
    fail: {
      label: "FAIL",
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

const getImpactColor = (impact: string) => {
  if (impact === "critical") return "text-red-400";
  if (impact === "high") return "text-orange-400";
  if (impact === "medium") return "text-yellow-400";
  return "text-green-400";
};

const getImpactBadge = (impact: string) => {
  if (impact === "critical") return "bg-red-900/50 text-red-400 border-red-500";
  if (impact === "high") return "bg-orange-900/50 text-orange-400 border-orange-500";
  if (impact === "medium") return "bg-yellow-900/50 text-yellow-400 border-yellow-500";
  return "bg-green-900/50 text-green-400 border-green-500";
};

const getProgressValue = (test: TestResult) => {
  if (test.name === "Shannon Entropy") {
    return Math.min((test.value / 6) * 100, 100);
  }
  if (test.name === "Character Distribution") {
    return Math.max(0, (1 - test.value) * 100);
  }
  if (test.name === "Uniqueness") {
    return test.value * 100;
  }
  if (test.name === "Sequential Pattern") {
    return (1 - test.value) * 100;
  }
  if (test.name === "Length Consistency") {
    return Math.min((test.value / 32) * 100, 100);
  }
  if (test.name === "Character Set") {
    return Math.min((test.value / 64) * 100, 100);
  }
  if (test.name === "Time Correlation") {
    return (1 - test.value) * 100;
  }
  return Math.min(test.value * 100, 100);
};

const getProgressColor = (status: TestStatus) => {
  if (status === "pass") return "bg-green-500";
  if (status === "weak") return "bg-yellow-500";
  return "bg-red-500";
};

const getPredictabilityColor = (score: number) => {
  if (score <= 10) return "text-green-400";
  if (score <= 30) return "text-yellow-400";
  if (score <= 60) return "text-orange-400";
  return "text-red-400";
};

const getPredictabilityBg = (score: number) => {
  if (score <= 10) return "bg-green-500";
  if (score <= 30) return "bg-yellow-500";
  if (score <= 60) return "bg-orange-500";
  return "bg-red-500";
};

// Group tests by category for better organization
const groupedTests = computed(() => {
  if (!analysis.value) return {};

  const groups: Record<string, TestResult[]> = {
    "Critical Tests": [],
    "Entropy Analysis": [],
    "Statistical Tests": [],
  };

  for (const test of analysis.value.tests) {
    if (["Uniqueness", "Sequential Pattern", "Time Correlation"].includes(test.name)) {
      groups["Critical Tests"].push(test);
    } else if (["Shannon Entropy", "Character Set", "Length Consistency"].includes(test.name)) {
      groups["Entropy Analysis"].push(test);
    } else {
      groups["Statistical Tests"].push(test);
    }
  }

  return groups;
});
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-sm font-semibold text-surface-200">Analysis Results</h2>
      <Button
        v-if="session !== undefined"
        label="Analyze"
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
        <p class="text-sm">No session selected</p>
      </div>
    </div>

    <div
      v-else-if="analysis === undefined"
      class="flex-1 flex items-center justify-center"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-flask text-2xl mb-2"></i>
        <p class="text-sm">No analysis performed</p>
        <p class="text-xs mt-1">
          <span v-if="canAnalyze">Click "Analyze" to start</span>
          <span v-else>Minimum 10 tokens required ({{ session.tokens.length }}/10)</span>
        </p>
      </div>
    </div>

    <div v-else class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-4">
      <!-- Main Security Rating Card -->
      <div
        :class="[
          getSecurityRatingConfig(analysis.securityRating).bgClass,
          getSecurityRatingConfig(analysis.securityRating).borderClass,
        ]"
        class="p-4 rounded-lg border-2"
      >
        <div class="flex items-center gap-3">
          <i
            :class="[
              getSecurityRatingConfig(analysis.securityRating).iconClass,
              getSecurityRatingConfig(analysis.securityRating).textClass,
            ]"
            class="text-3xl"
          ></i>
          <div class="flex-1">
            <div
              :class="getSecurityRatingConfig(analysis.securityRating).textClass"
              class="text-2xl font-bold"
            >
              {{ getSecurityRatingConfig(analysis.securityRating).label }}
            </div>
            <div class="text-surface-300 text-sm">
              {{ getSecurityRatingConfig(analysis.securityRating).description }}
            </div>
          </div>
        </div>

        <!-- Predictability Score Bar -->
        <div class="mt-4">
          <div class="flex justify-between items-center mb-1">
            <span class="text-surface-400 text-xs">Predictability Score</span>
            <span :class="getPredictabilityColor(analysis.predictabilityScore)" class="text-sm font-bold">
              {{ analysis.predictabilityScore }}%
            </span>
          </div>
          <div class="h-3 bg-surface-700 rounded-full overflow-hidden">
            <div
              :class="getPredictabilityBg(analysis.predictabilityScore)"
              class="h-full transition-all duration-500"
              :style="{ width: `${analysis.predictabilityScore}%` }"
            ></div>
          </div>
          <div class="flex justify-between text-xs text-surface-500 mt-1">
            <span>Secure</span>
            <span>Predictable</span>
          </div>
        </div>

        <!-- Quick Stats -->
        <div class="mt-4 grid grid-cols-3 gap-2 text-sm">
          <div class="bg-surface-800/50 p-2 rounded text-center">
            <div class="text-surface-500 text-xs">Tokens</div>
            <div class="text-surface-200 font-mono">{{ analysis.tokenCount }}</div>
          </div>
          <div class="bg-surface-800/50 p-2 rounded text-center">
            <div class="text-surface-500 text-xs">Entropy</div>
            <div class="text-surface-200 font-mono">{{ analysis.effectiveEntropy.toFixed(1) }} bits</div>
          </div>
          <div class="bg-surface-800/50 p-2 rounded text-center">
            <div class="text-surface-500 text-xs">Charset</div>
            <div class="text-surface-200 font-mono text-xs">{{ analysis.characterSetInfo.charset }}</div>
          </div>
        </div>
      </div>

      <!-- Key Findings -->
      <div v-if="analysis.keyFindings.length > 0" class="space-y-2">
        <h3 class="text-sm font-semibold text-surface-300">Key Findings</h3>
        <div
          v-for="(finding, idx) in analysis.keyFindings"
          :key="idx"
          class="flex items-start gap-2 p-2 bg-surface-800 rounded-lg"
        >
          <i
            :class="[
              finding.status === 'pass' ? 'fas fa-check-circle text-green-400' :
              finding.status === 'weak' ? 'fas fa-exclamation-triangle text-yellow-400' :
              'fas fa-times-circle text-red-400',
            ]"
            class="mt-0.5"
          ></i>
          <div class="flex-1">
            <p class="text-surface-200 text-sm">{{ finding.message }}</p>
          </div>
          <span
            :class="getImpactBadge(finding.impact)"
            class="text-xs px-2 py-0.5 rounded border uppercase font-medium"
          >
            {{ finding.impact }}
          </span>
        </div>
      </div>

      <!-- Recommendation -->
      <div class="bg-surface-800 p-3 rounded-lg border border-surface-700">
        <h3 class="text-sm font-semibold text-surface-300 mb-2 flex items-center gap-2">
          <i class="fas fa-lightbulb text-yellow-400"></i>
          Recommendation
        </h3>
        <p class="text-surface-300 text-sm">{{ analysis.recommendation }}</p>
      </div>

      <!-- Grouped Tests -->
      <div v-for="(tests, groupName) in groupedTests" :key="groupName" class="space-y-2">
        <h3 class="text-sm font-semibold text-surface-300">{{ groupName }}</h3>

        <div
          v-for="test in tests"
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
              <span class="text-surface-200 text-sm font-medium">{{ test.name }}</span>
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

          <p class="text-surface-400 text-xs mt-2 font-mono">{{ test.details }}</p>

          <p v-if="test.recommendation && test.status !== 'pass'" class="text-surface-300 text-xs mt-1 italic">
            {{ test.recommendation }}
          </p>
        </div>
      </div>

      <div class="text-xs text-surface-500 text-center pb-2">
        Analyzed {{ new Date(analysis.analyzedAt).toLocaleString() }} |
        {{ analysis.tokenCount }} tokens
      </div>
    </div>
  </div>
</template>
