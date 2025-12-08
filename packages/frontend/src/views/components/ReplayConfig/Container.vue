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
import { useRequestEditorStore } from "@/stores/requestEditor";
import type { ExtractionMethod, Session } from "@/types";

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

// Bridge to the response editor for regex highlighting
const { getResponseEditorView, setResponseSelection, clearResponseSelection } =
  useRequestEditorStore();

const extractionMethods = [
  { label: "Regular Expression", value: "regex" },
  { label: "Cookie", value: "cookie" },
  { label: "HTTP Header", value: "header" },
  { label: "Position (start-end)", value: "position" },
  { label: "JSONPath", value: "jsonpath" },
];

const availableCookies = computed(() => {
  const response = props.session?.storedResponse;
  if (response === undefined) return [];

  const cookies: string[] = [];
  // Look for Set-Cookie headers in the response
  const setCookieHeader =
    response.headers["Set-Cookie"] ?? response.headers["set-cookie"];

  if (setCookieHeader !== undefined && setCookieHeader.length > 0) {
    for (const cookieString of setCookieHeader) {
      // Set-Cookie format: name=value; attributes...
      const [nameValue] = cookieString.split(";");
      if (nameValue !== undefined && nameValue !== "") {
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
    (h) =>
      h.toLowerCase() !== "content-length" &&
      h.toLowerCase() !== "transfer-encoding",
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
    label: "Generic Token",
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
      return `Capture group () to extract token from response. ${commonRegexPatterns.length} suggested patterns.`;
    case "cookie":
      return `${availableCookies.value.length} cookies (Set-Cookie) detected in response.`;
    case "header":
      return `${availableHeaders.value.length} headers available in response.`;
    case "position":
      return "Define start and end positions in the response";
    case "jsonpath":
      return "JSONPath to extract token from response body (e.g., $.data.token)";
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
    props.session.extractionConfig.pattern !== undefined &&
    props.session.extractionConfig.pattern !== "" &&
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
      clearResponseSelection();
      return;
    }

    const pattern = extractionPattern.value ?? "";
    // Use the response text for regex matching (extraction is done on response)
    const editorView = getResponseEditorView?.();
    const text =
      editorView?.state?.doc?.toString?.() ??
      props.session?.storedResponse?.rawResponse ??
      "";
    if (pattern === "" || text === "") {
      clearResponseSelection();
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
    } catch {
      try {
        // Fallback to 'g' only
        re = new RegExp(pattern, "g");
      } catch {
        // invalid regex, clear selection
        clearResponseSelection();
        return;
      }
    }

    type RegexMatch = RegExpExecArray & {
      indices?: Array<[number, number] | undefined>;
    };
    const match = re.exec(text) as RegexMatch | undefined;
    if (match === undefined || match.index === undefined) {
      clearResponseSelection();
      return;
    }

    let from = match.index;
    let to = match.index + match[0].length;

    // Prefer the first capturing group if it truly narrows the selection.
    if (
      usedHasIndices &&
      match.indices !== undefined &&
      match.indices.length > 0
    ) {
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
        if (groupRange[0] > fullRange[0] || groupRange[1] < fullRange[1]) {
          from = groupRange[0];
          to = groupRange[1];
        }
      }
    } else if (match.length > 1 && typeof match[1] === "string") {
      // Legacy fallback without hasIndices: compute within the matched slice
      const group = match[1];
      const relIndex = match[0].indexOf(group);
      if (relIndex >= 0) {
        const candidateFrom = match.index + relIndex;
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

    setResponseSelection(from, to, true);
  } catch (e) {
    // be safe — do not break UI
    clearResponseSelection();
  }
};

watch(
  [
    extractionMethod,
    extractionPattern,
    () => props.session?.storedResponse?.rawResponse,
  ],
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
    sdk.window.showToast("Configuration saved", { variant: "success" });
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
    sdk.window.showToast("Replay started", { variant: "success" });
  } else {
    sdk.window.showToast(result.error, { variant: "error" });
  }
};

const stopReplay = async () => {
  if (props.session === undefined) return;

  const result = await sdk.backend.stopReplay(props.session.id);

  if (result.kind === "Ok") {
    emit("refresh");
    sdk.window.showToast("Replay stopped", { variant: "warning" });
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
    sdk.window.showToast(`${result.value} tokens added`, {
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
    sdk.window.showToast("Tokens cleared", { variant: "success" });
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
              <label class="block text-xs text-surface-400 mb-1">Method</label>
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
                >Suggested Patterns</label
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
                >Cookie Name</label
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
                >Header Name</label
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
                    >Start</label
                  >
                  <InputNumber
                    v-model="startPosition"
                    class="w-full"
                    :min="0"
                  />
                </div>
                <div>
                  <label class="block text-xs text-surface-400 mb-1">End</label>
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
              label="Save"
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
                  Number of Requests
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
                  Delay (ms)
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
                <span class="text-surface-400">Progress</span>
                <span class="text-surface-200">
                  {{ session.replayStatus.completed }} /
                  {{ session.replayStatus.total }}
                  <span
                    v-if="session.replayStatus.errors > 0"
                    class="text-red-400 ml-2"
                  >
                    ({{ session.replayStatus.errors }} errors)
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
                label="Start Replay"
                icon="fas fa-play"
                size="small"
                :disabled="!canStartReplay"
                @click="startReplay"
              />
              <Button
                v-else
                label="Stop"
                icon="fas fa-stop"
                size="small"
                severity="danger"
                @click="stopReplay"
              />
              <Button
                label="Clear Tokens"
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
              No request. Use "Send to Sequencer" from a request.
            </div>
            <div
              v-else-if="session.extractionConfig === undefined"
              class="text-xs text-yellow-400 bg-yellow-900/30 p-2 rounded"
            >
              <i class="fas fa-exclamation-triangle mr-1"></i>
              Configure extraction in the "Extraction" tab first.
            </div>
          </div>
        </TabPanel>

        <TabPanel header="Manual">
          <div class="space-y-3 p-2">
            <div>
              <label class="block text-xs text-surface-400 mb-1">
                Tokens (one per line)
              </label>
              <Textarea
                v-model="manualTokens"
                rows="5"
                class="w-full font-mono text-sm"
                placeholder="abc123def456&#10;xyz789ghi012&#10;..."
              />
            </div>

            <Button
              label="Add"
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
