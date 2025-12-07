<script setup lang="ts">
import AutoComplete from "primevue/autocomplete";
import Button from "primevue/button";
import Dropdown from "primevue/dropdown";
import InputNumber from "primevue/inputnumber";
import InputText from "primevue/inputtext";
import ProgressBar from "primevue/progressbar";
import TabPanel from "primevue/tabpanel";
import TabView from "primevue/tabview";
import Textarea from "primevue/textarea";
import { computed, onUnmounted, ref, watch } from "vue";

import { useSDK } from "@/plugins/sdk";
import type { ExtractionMethod, Session } from "@/types";
import { useRequestEditorStore } from "@/stores/requestEditor";

const props = defineProps<{
  session: Session | undefined;
}>();

const emit = defineEmits<{
  update: [session: Session];
  refresh: [];
}>();

const sdk = useSDK();

const extractionMethod = ref<ExtractionMethod>("regex");
const extractionPattern = ref("");
const startPosition = ref(0);
const endPosition = ref(100);
const replayCount = ref(100);
const replayDelay = ref(0);
const manualTokens = ref("");
const loading = ref(false);
const pollInterval = ref<number | undefined>(undefined);

// Bridge to the request editor for regex highlighting
const { getEditorView, setSelection, clearSelection } = useRequestEditorStore();

const extractionMethods = [
  { label: "Expression Régulière", value: "regex" },
  { label: "Cookie", value: "cookie" },
  { label: "Header HTTP", value: "header" },
  { label: "Position (start-end)", value: "position" },
  { label: "JSONPath", value: "jsonpath" },
];

const availableCookies = computed(() => {
  const response = props.session?.storedResponse;
  if (response === undefined) return [];

  const cookies: string[] = [];
  // Look for Set-Cookie headers in the response
  const setCookieHeader = response.headers["Set-Cookie"] ?? response.headers["set-cookie"];

  if (setCookieHeader !== undefined && setCookieHeader.length > 0) {
    for (const cookieString of setCookieHeader) {
      // Set-Cookie format: name=value; attributes...
      const [nameValue] = cookieString.split(";");
      if (nameValue) {
        const [name] = nameValue.trim().split("=");
        if (name !== undefined && name.length > 0 && !cookies.includes(name)) {
          cookies.push(name);
        }
      }
    }
  }

  return cookies;
});

const availableHeaders = computed(() => {
  const response = props.session?.storedResponse;
  if (response === undefined) return [];

  return Object.keys(response.headers).filter(
    (h) => h.toLowerCase() !== "content-length" && h.toLowerCase() !== "transfer-encoding",
  );
});

const commonRegexPatterns = [
  { label: "Session ID (hex 32)", value: "([a-fA-F0-9]{32})" },
  { label: "Session ID (hex 64)", value: "([a-fA-F0-9]{64})" },
  {
    label: "JWT Token",
    value: "(eyJ[a-zA-Z0-9_-]*\\.[a-zA-Z0-9_-]*\\.[a-zA-Z0-9_-]*)",
  },
  {
    label: "UUID",
    value:
      "([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})",
  },
  {
    label: "CSRF Token",
    value: "csrf[_-]?token[\"']?\\s*[:=]\\s*[\"']?([^\"'&\\s]+)",
  },
  {
    label: "Token générique",
    value: "token[\"']?\\s*[:=]\\s*[\"']?([^\"'&\\s]+)",
  },
];

const patternSuggestions = computed(() => {
  if (extractionMethod.value === "cookie") {
    return availableCookies.value;
  }
  if (extractionMethod.value === "header") {
    return availableHeaders.value;
  }
  if (extractionMethod.value === "regex") {
    return commonRegexPatterns.map((p) => p.value);
  }
  return [];
});

const filteredSuggestions = ref<string[]>([]);

const searchSuggestions = (event: { query: string }) => {
  const query = event.query.toLowerCase();
  if (query.length === 0) {
    filteredSuggestions.value = patternSuggestions.value;
  } else {
    filteredSuggestions.value = patternSuggestions.value.filter((s) =>
      s.toLowerCase().includes(query),
    );
  }
};

const patternPlaceholder = computed(() => {
  switch (extractionMethod.value) {
    case "regex":
      return "([a-f0-9]{32})";
    case "cookie":
      return availableCookies.value[0] ?? "session_id";
    case "header":
      return availableHeaders.value[0] ?? "X-CSRF-Token";
    case "position":
      return "";
    case "jsonpath":
      return "$.data.token";
    default:
      return "";
  }
});

const patternHelp = computed(() => {
  switch (extractionMethod.value) {
    case "regex":
      return `Groupe de capture () pour extraire le token de la réponse. ${commonRegexPatterns.length} patterns suggérés.`;
    case "cookie":
      return `${availableCookies.value.length} cookies (Set-Cookie) détectés dans la réponse.`;
    case "header":
      return `${availableHeaders.value.length} headers disponibles dans la réponse.`;
    case "position":
      return "Définissez la position de début et fin dans la réponse";
    case "jsonpath":
      return "Chemin JSONPath pour extraire le token du corps de la réponse (ex: $.data.token)";
    default:
      return "";
  }
});

const isReplaying = computed(
  () => props.session?.replayStatus.isRunning ?? false,
);
const replayProgress = computed(() => {
  const status = props.session?.replayStatus;
  if (status === undefined || status.total === 0) return 0;
  return Math.round((status.completed / status.total) * 100);
});

const canStartReplay = computed(() => {
  return (
    props.session !== undefined &&
    props.session.storedRequest !== undefined &&
    props.session.extractionConfig !== undefined &&
    !isReplaying.value
  );
});

watch(
  () => props.session?.extractionConfig,
  (config) => {
    if (config !== undefined) {
      extractionMethod.value = config.method;
      extractionPattern.value = config.pattern;
      startPosition.value = config.startPosition ?? 0;
      endPosition.value = config.endPosition ?? 100;
    }
  },
  { immediate: true },
);

watch(
  () => props.session?.replayConfig,
  (config) => {
    if (config !== undefined) {
      replayCount.value = config.count;
      replayDelay.value = config.delayMs;
    }
  },
  { immediate: true },
);

const startPolling = () => {
  if (pollInterval.value !== undefined) return;
  pollInterval.value = window.setInterval(() => {
    emit("refresh");
  }, 500);
};

const stopPolling = () => {
  if (pollInterval.value !== undefined) {
    clearInterval(pollInterval.value);
    pollInterval.value = undefined;
  }
};

watch(isReplaying, (running) => {
  if (running) {
    startPolling();
  } else {
    stopPolling();
  }
});

// --- Regex highlight in response editor when method is 'regex' ---
const updateRegexSelection = () => {
  try {
    if (extractionMethod.value !== "regex") {
      clearSelection();
      return;
    }

    const pattern = extractionPattern.value ?? "";
    // Use the response text for regex matching (extraction is done on response)
    const editorView = getEditorView?.();
    const text = editorView?.state?.doc?.toString?.() ?? props.session?.storedResponse?.rawResponse ?? "";
    if (!pattern || !text) {
      clearSelection();
      return;
    }

    // Build regex with best-available flags:
    // - g: find first match with exec
    // - d: get exact indices (hasIndices) when supported to avoid indexOf pitfalls
    let re: RegExp | undefined;
    let usedHasIndices = false;
    try {
      // Try with 'gd' first (supported in modern browsers)
      re = new RegExp(pattern, "gd");
      usedHasIndices = true;
    } catch (_) {
      try {
        // Fallback to 'g' only
        re = new RegExp(pattern, "g");
      } catch (e) {
        // invalid regex, clear selection
        clearSelection();
        return;
      }
    }

    const match: any = re.exec(text);
    if (!match || match.index === undefined) {
      clearSelection();
      return;
    }

    let from = match.index as number;
    let to = (match.index as number) + (match[0] as string).length;

    // Prefer the first capturing group if it truly narrows the selection.
    if (usedHasIndices && match.indices) {
      const fullRange = match.indices[0] as [number, number];
      const groupRange = match.indices[1] as [number, number] | undefined;
      if (
        Array.isArray(groupRange) &&
        typeof groupRange[0] === "number" &&
        typeof groupRange[1] === "number" &&
        groupRange[0] >= fullRange[0] &&
        groupRange[1] <= fullRange[1] &&
        groupRange[1] > groupRange[0]
      ) {
        // Only use the group if it's strictly narrower than the full match
        if (
          groupRange[0] > fullRange[0] ||
          groupRange[1] < fullRange[1]
        ) {
          from = groupRange[0];
          to = groupRange[1];
        }
      }
    } else if (match.length > 1 && typeof match[1] === "string") {
      // Legacy fallback without hasIndices: compute within the matched slice
      const group = match[1] as string;
      const relIndex = (match[0] as string).indexOf(group);
      if (relIndex >= 0) {
        const candidateFrom = (match.index as number) + relIndex;
        const candidateTo = candidateFrom + group.length;
        // Only use the group if it doesn't expand beyond the full match
        if (candidateFrom >= from && candidateTo <= to) {
          // Prefer group only if it narrows selection to avoid odd partials
          if (candidateFrom > from || candidateTo < to) {
            from = candidateFrom;
            to = candidateTo;
          }
        }
      }
    }

    setSelection(from, to, true);
  } catch (e) {
    // be safe — do not break UI
    clearSelection();
  }
};

watch(
  [extractionMethod, extractionPattern, () => props.session?.storedResponse?.rawResponse],
  () => updateRegexSelection(),
  { immediate: true },
);

onUnmounted(() => {
  stopPolling();
});

const saveExtractionConfig = async () => {
  if (props.session === undefined) return;

  loading.value = true;
  const result = await sdk.backend.setExtractionConfig(props.session.id, {
    method: extractionMethod.value,
    pattern: extractionPattern.value,
    startPosition:
      extractionMethod.value === "position" ? startPosition.value : undefined,
    endPosition:
      extractionMethod.value === "position" ? endPosition.value : undefined,
  });
  loading.value = false;

  if (result.kind === "Ok") {
    emit("update", result.value);
    sdk.window.showToast("Configuration sauvegardée", { variant: "success" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const startReplay = async () => {
  if (props.session === undefined) return;

  await sdk.backend.setReplayConfig(props.session.id, {
    count: replayCount.value,
    delayMs: replayDelay.value,
    threads: 1,
  });

  const result = await sdk.backend.startReplay(props.session.id);

  if (result.kind === "Ok") {
    emit("refresh");
    sdk.window.showToast("Replay démarré", { variant: "success" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const stopReplay = async () => {
  if (props.session === undefined) return;

  const result = await sdk.backend.stopReplay(props.session.id);

  if (result.kind === "Ok") {
    emit("refresh");
    sdk.window.showToast("Replay arrêté", { variant: "warning" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const addManualTokens = async () => {
  if (props.session === undefined) return;
  if (manualTokens.value.trim().length === 0) return;

  const tokens = manualTokens.value
    .split("\n")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) return;

  loading.value = true;
  const result = await sdk.backend.addTokensManually(props.session.id, tokens);
  loading.value = false;

  if (result.kind === "Ok") {
    manualTokens.value = "";
    emit("refresh");
    sdk.window.showToast(`${result.value} tokens ajoutés`, {
      variant: "success",
    });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const clearTokens = async () => {
  if (props.session === undefined) return;

  loading.value = true;
  const result = await sdk.backend.clearTokens(props.session.id);
  loading.value = false;

  if (result.kind === "Ok") {
    emit("refresh");
    sdk.window.showToast("Tokens supprimés", { variant: "success" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const selectRegexPattern = (pattern: { label: string; value: string }) => {
  extractionPattern.value = pattern.value;
};
</script>

<template>
  <div class="flex flex-col h-full min-h-0">
    <div class="flex items-center justify-between mb-3 flex-shrink-0">
      <h2
        class="text-sm font-semibold text-surface-200 flex items-center gap-2"
      >
        <i class="fas fa-cog text-primary-400"></i>
        Configuration
      </h2>
    </div>

    <div
      v-if="session === undefined"
      class="flex-1 flex items-center justify-center"
    >
      <div class="text-center text-surface-500">
        <i class="fas fa-cog text-2xl mb-2"></i>
        <p class="text-sm">Sélectionnez une session</p>
      </div>
    </div>

    <div v-else class="flex-1 overflow-y-auto min-h-0">
      <TabView>
        <TabPanel header="Extraction">
          <div class="space-y-3 p-2">
            <div>
              <label class="block text-xs text-surface-400 mb-1">Méthode</label>
              <Dropdown
                v-model="extractionMethod"
                :options="extractionMethods"
                option-label="label"
                option-value="value"
                class="w-full"
              />
            </div>

            <div v-if="extractionMethod === 'regex'">
              <label class="block text-xs text-surface-400 mb-1"
                >Patterns suggérés</label
              >
              <div class="flex flex-wrap gap-1 mb-2">
                <Button
                  v-for="pattern in commonRegexPatterns"
                  :key="pattern.value"
                  :label="pattern.label"
                  size="small"
                  severity="secondary"
                  class="text-xs"
                  @click="selectRegexPattern(pattern)"
                />
              </div>
              <label class="block text-xs text-surface-400 mb-1">Pattern</label>
              <InputText
                v-model="extractionPattern"
                :placeholder="patternPlaceholder"
                class="w-full font-mono text-sm"
              />
            </div>

            <div v-else-if="extractionMethod === 'cookie'">
              <label class="block text-xs text-surface-400 mb-1"
                >Nom du Cookie</label
              >
              <AutoComplete
                v-model="extractionPattern"
                :suggestions="filteredSuggestions"
                :placeholder="patternPlaceholder"
                class="w-full"
                input-class="w-full font-mono text-sm"
                @complete="searchSuggestions"
              />
              <div
                v-if="availableCookies.length > 0"
                class="mt-2 flex flex-wrap gap-1"
              >
                <Button
                  v-for="cookie in availableCookies"
                  :key="cookie"
                  :label="cookie"
                  size="small"
                  severity="secondary"
                  class="text-xs"
                  @click="extractionPattern = cookie"
                />
              </div>
            </div>

            <div v-else-if="extractionMethod === 'header'">
              <label class="block text-xs text-surface-400 mb-1"
                >Nom du Header</label
              >
              <AutoComplete
                v-model="extractionPattern"
                :suggestions="filteredSuggestions"
                :placeholder="patternPlaceholder"
                class="w-full"
                input-class="w-full font-mono text-sm"
                @complete="searchSuggestions"
              />
              <div
                v-if="availableHeaders.length > 0"
                class="mt-2 flex flex-wrap gap-1 max-h-20 overflow-y-auto"
              >
                <Button
                  v-for="header in availableHeaders"
                  :key="header"
                  :label="header"
                  size="small"
                  severity="secondary"
                  class="text-xs"
                  @click="extractionPattern = header"
                />
              </div>
            </div>

            <div v-else-if="extractionMethod === 'position'" class="space-y-2">
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-xs text-surface-400 mb-1"
                    >Début</label
                  >
                  <InputNumber
                    v-model="startPosition"
                    class="w-full"
                    :min="0"
                  />
                </div>
                <div>
                  <label class="block text-xs text-surface-400 mb-1">Fin</label>
                  <InputNumber v-model="endPosition" class="w-full" :min="0" />
                </div>
              </div>
            </div>

            <div v-else-if="extractionMethod === 'jsonpath'">
              <label class="block text-xs text-surface-400 mb-1"
                >JSONPath</label
              >
              <InputText
                v-model="extractionPattern"
                :placeholder="patternPlaceholder"
                class="w-full font-mono text-sm"
              />
            </div>

            <p class="text-xs text-surface-500">{{ patternHelp }}</p>

            <Button
              label="Sauvegarder"
              icon="fas fa-save"
              size="small"
              :loading="loading"
              @click="saveExtractionConfig"
            />
          </div>
        </TabPanel>

        <TabPanel header="Replay">
          <div class="space-y-3 p-2">
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs text-surface-400 mb-1">
                  Nombre de requêtes
                </label>
                <InputNumber
                  v-model="replayCount"
                  class="w-full"
                  :min="10"
                  :max="10000"
                  :disabled="isReplaying"
                />
              </div>
              <div>
                <label class="block text-xs text-surface-400 mb-1">
                  Délai (ms)
                </label>
                <InputNumber
                  v-model="replayDelay"
                  class="w-full"
                  :min="0"
                  :max="5000"
                  :disabled="isReplaying"
                />
              </div>
            </div>

            <div v-if="isReplaying" class="space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="text-surface-400">Progression</span>
                <span class="text-surface-200">
                  {{ session.replayStatus.completed }} /
                  {{ session.replayStatus.total }}
                  <span
                    v-if="session.replayStatus.errors > 0"
                    class="text-red-400 ml-2"
                  >
                    ({{ session.replayStatus.errors }} erreurs)
                  </span>
                </span>
              </div>
              <ProgressBar
                :value="replayProgress"
                :show-value="false"
                style="height: 8px"
              />
            </div>

            <div class="flex gap-2">
              <Button
                v-if="!isReplaying"
                label="Démarrer Replay"
                icon="fas fa-play"
                size="small"
                :disabled="!canStartReplay"
                @click="startReplay"
              />
              <Button
                v-else
                label="Arrêter"
                icon="fas fa-stop"
                size="small"
                severity="danger"
                @click="stopReplay"
              />
              <Button
                label="Vider tokens"
                icon="fas fa-trash"
                size="small"
                severity="secondary"
                :disabled="session.tokens.length === 0 || isReplaying"
                @click="clearTokens"
              />
            </div>

            <div
              v-if="session.storedRequest === undefined"
              class="text-xs text-yellow-400 bg-yellow-900/30 p-2 rounded"
            >
              <i class="fas fa-exclamation-triangle mr-1"></i>
              Aucune requête. Utilisez "Send to Sequencer" depuis une requête.
            </div>
            <div
              v-else-if="session.extractionConfig === undefined"
              class="text-xs text-yellow-400 bg-yellow-900/30 p-2 rounded"
            >
              <i class="fas fa-exclamation-triangle mr-1"></i>
              Configurez l'extraction dans l'onglet "Extraction" d'abord.
            </div>
          </div>
        </TabPanel>

        <TabPanel header="Manuel">
          <div class="space-y-3 p-2">
            <div>
              <label class="block text-xs text-surface-400 mb-1">
                Tokens (un par ligne)
              </label>
              <Textarea
                v-model="manualTokens"
                rows="5"
                class="w-full font-mono text-sm"
                placeholder="abc123def456&#10;xyz789ghi012&#10;..."
              />
            </div>

            <Button
              label="Ajouter"
              icon="fas fa-plus"
              size="small"
              :loading="loading"
              :disabled="manualTokens.trim().length === 0"
              @click="addManualTokens"
            />
          </div>
        </TabPanel>
      </TabView>
    </div>
  </div>
</template>
