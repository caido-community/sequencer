import { Classic } from "@caido/primevue";
import PrimeVue from "primevue/config";
import type { Ref } from "vue";
import { createApp, ref } from "vue";

import { SDKPlugin } from "./plugins/sdk";
import "./styles/index.css";
import type { FrontendSDK, StoredRequest } from "./types";
import App from "./views/App.vue";
import { useRequestEditorStore } from "./stores/requestEditor";

const pendingRequest: Ref<StoredRequest | undefined> = ref(undefined);

export const pendingRequestRef = pendingRequest;
export const getPendingRequest = () => pendingRequest.value;
export const clearPendingRequest = () => {
  pendingRequest.value = undefined;
};

type CaidoRequestContext = {
  type: "RequestContext";
  request: {
    type: "RequestFull";
    id: string;
    host: string;
    port: number;
    path: string;
    query: string;
    isTls: boolean;
    raw: string;
  };
  selection: string;
};

export const init = (sdk: FrontendSDK) => {
  const app = createApp(App);

  app.use(PrimeVue, {
    unstyled: true,
    pt: Classic,
  });

  app.use(SDKPlugin, sdk);

  const root = document.createElement("div");
  Object.assign(root.style, {
    height: "100%",
    width: "100%",
  });

  root.id = "plugin--sequencer";

  app.mount(root);

  sdk.navigation.addPage("/sequencer", {
    body: root,
    onEnter: () => {
      try {
        // Notify components that the Sequencer page became active
        window.dispatchEvent(new Event("sequencer:page-enter"));
      } catch {}
      // Prefer store-based refresh bus but gate by readiness to avoid races
      try {
        const store = useRequestEditorStore();
        if (store.getLastSessionReady?.()) {
          store.refreshEditors();
        } else {
          // Give App.vue a brief moment to restore the last session, then refresh
          setTimeout(() => {
            try {
              store.refreshEditors();
            } catch {}
          }, 60);
        }
      } catch {}
    },
  });

  sdk.sidebar.registerItem("Sequencer", "/sequencer", {
    icon: "fas fa-random",
  });

  const parseRawRequest = (raw: string) => {
    const lines = raw.split("\r\n");
    const headers: Record<string, string[]> = {};
    let body: string | undefined;
    let headersDone = false;
    let bodyStart = 0;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line === "") {
        headersDone = true;
        bodyStart = i + 1;
        break;
      }
      const colonIndex = line.indexOf(":");
      if (colonIndex > 0) {
        const name = line.substring(0, colonIndex).trim();
        const value = line.substring(colonIndex + 1).trim();
        if (headers[name] === undefined) {
          headers[name] = [];
        }
        headers[name].push(value);
      }
    }

    if (headersDone && bodyStart < lines.length) {
      body = lines.slice(bodyStart).join("\r\n");
      if (body.length === 0) {
        body = undefined;
      }
    }

    return { headers, body };
  };

  sdk.commands.register("sequencer.send-to-sequencer", {
    name: "Send to Sequencer",
    group: "Sequencer",
    run: (context) => {
      console.log("[Sequencer] Context received");

      const ctx = context as CaidoRequestContext | undefined;

      if (ctx === undefined || ctx === null) {
        sdk.window.showToast("Aucun contexte fourni", { variant: "error" });
        return;
      }

      if (ctx.type !== "RequestContext" || ctx.request === undefined) {
        console.log("[Sequencer] Invalid context type:", ctx);
        sdk.window.showToast("Type de contexte invalide", { variant: "error" });
        return;
      }

      const request = ctx.request;
      console.log("[Sequencer] Request ID:", request.id);
      console.log("[Sequencer] Host:", request.host);
      console.log("[Sequencer] Raw length:", request.raw.length);

      const { headers, body } = parseRawRequest(request.raw);

      const storedRequest: StoredRequest = {
        host: request.host,
        port: request.port,
        tls: request.isTls,
        method: request.raw.split(" ")[0],
        path:
          request.path + (request.query.length > 0 ? "?" + request.query : ""),
        headers,
        body,
        rawRequest: request.raw,
      };

      console.log(
        "[Sequencer] Stored request:",
        storedRequest.method,
        storedRequest.path,
      );

      pendingRequest.value = storedRequest;
      sdk.navigation.goTo("/sequencer");
      sdk.window.showToast("Requête envoyée au Sequencer", {
        variant: "success",
      });
    },
  });

  sdk.menu.registerItem({
    type: "Request",
    commandId: "sequencer.send-to-sequencer",
    leadingIcon: "fas fa-random",
  });

  sdk.menu.registerItem({
    type: "RequestRow",
    commandId: "sequencer.send-to-sequencer",
    leadingIcon: "fas fa-random",
  });

  sdk.commandPalette.register("sequencer.send-to-sequencer");
};
