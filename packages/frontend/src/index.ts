import { Classic } from "@caido/primevue";
import PrimeVue from "primevue/config";
import type { Ref } from "vue";
import { createApp, ref } from "vue";

import { SDKPlugin } from "./plugins/sdk";
import { useRequestEditorStore } from "./stores/requestEditor";
import "./styles/index.css";
import type { FrontendSDK, StoredRequest, StoredResponse } from "./types";
import App from "./views/App.vue";

type PendingData = {
  request: StoredRequest;
  response?: StoredResponse;
};

const pendingRequest: Ref<PendingData | undefined> = ref(undefined);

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
  response?: {
    type: "ResponseFull";
    id: string;
    statusCode: number;
    raw: string;
  };
  selection: string;
};

type CaidoRequestRowContext = {
  type: "RequestRowContext";
  requests: Array<{
    type: "RequestMeta";
    id: string;
    host: string;
    port: number;
    path: string;
    query: string;
    isTls: boolean;
  }>;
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
      } catch {
        // ignore
      }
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
            } catch {
              // ignore
            }
          }, 60);
        }
      } catch {
        // ignore
      }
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
      const line = lines[i]!;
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

  const parseRawResponse = (raw: string) => {
    const lines = raw.split("\r\n");
    const headers: Record<string, string[]> = {};
    let body: string | undefined;
    let headersDone = false;
    let bodyStart = 0;

    // Parse status line (first line)
    const statusLine = lines[0] ?? "";
    const statusParts = statusLine.split(" ");
    const statusCode =
      statusParts[1] !== undefined && statusParts[1] !== ""
        ? parseInt(statusParts[1], 10)
        : 0;
    const statusMessage = statusParts.slice(2).join(" ");

    // Parse headers
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]!;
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

    // Parse body
    if (headersDone && bodyStart < lines.length) {
      body = lines.slice(bodyStart).join("\r\n");
      if (body.length === 0) {
        body = undefined;
      }
    }

    return { statusCode, statusMessage, headers, body };
  };

  sdk.commands.register("sequencer.send-to-sequencer", {
    name: "Send to Sequencer",
    group: "Sequencer",
    run: async (context) => {
      console.log("[Sequencer] Context received");

      const ctx = context as
        | CaidoRequestContext
        | CaidoRequestRowContext
        | undefined;

      if (ctx === undefined || ctx === null) {
        sdk.window.showToast("Aucun contexte fourni", { variant: "error" });
        return;
      }

      console.log("[Sequencer] Context type:", ctx.type);

      // Variables to hold request/response data
      let rawRequest = "";
      let requestHost = "";
      let requestPort = 0;
      let requestIsTls = false;
      let requestPath = "";
      let requestQuery = "";
      let responseId: string | undefined;
      let responseStatusCode: number | undefined;

      // Handle RequestRowContext (from History row) - fetch full data via GraphQL
      if (ctx.type === "RequestRowContext") {
        console.log(
          "[Sequencer] RequestRowContext detected - fetching full data via GraphQL",
        );

        if (ctx.requests.length === 0) {
          sdk.window.showToast("Aucune requête sélectionnée", {
            variant: "error",
          });
          return;
        }

        // Get the first selected request
        const requestMeta = ctx.requests[0]!;
        console.log("[Sequencer] Fetching request ID:", requestMeta.id);

        try {
          // Fetch full request data via GraphQL
          const requestResult = await sdk.graphql.request({
            id: requestMeta.id,
          });

          if (!requestResult.request || !requestResult.request.raw) {
            console.log("[Sequencer] Failed to fetch request data");
            sdk.window.showToast(
              "Impossible de récupérer les données de la requête",
              { variant: "error" },
            );
            return;
          }

          const fullRequest = requestResult.request;
          rawRequest = fullRequest.raw;
          requestHost = fullRequest.host;
          requestPort = fullRequest.port;
          requestIsTls = fullRequest.isTls;
          requestPath = fullRequest.path;
          requestQuery = fullRequest.query;

          // Check if there's a response
          if (fullRequest.response) {
            responseId = fullRequest.response.id;
            responseStatusCode = fullRequest.response.statusCode;
          }

          console.log("[Sequencer] Successfully fetched request via GraphQL");
        } catch (error) {
          console.error(
            "[Sequencer] Error fetching request via GraphQL:",
            error,
          );
          sdk.window.showToast("Erreur lors de la récupération de la requête", {
            variant: "error",
          });
          return;
        }
      }
      // Handle RequestContext (from Request pane)
      else if (ctx.type === "RequestContext" && ctx.request !== undefined) {
        const request = ctx.request;
        console.log("[Sequencer] RequestContext - Request ID:", request.id);
        console.log("[Sequencer] Host:", request.host);
        console.log("[Sequencer] Raw length:", request.raw.length);
        console.log("[Sequencer] Context response:", ctx.response);

        rawRequest = request.raw;
        requestHost = request.host;
        requestPort = request.port;
        requestIsTls = request.isTls;
        requestPath = request.path;
        requestQuery = request.query;

        // Try to get response ID from context
        if (ctx.response?.id !== undefined && ctx.response.id !== "") {
          responseId = ctx.response.id;
          responseStatusCode = ctx.response.statusCode;
          console.log("[Sequencer] Response ID from context:", responseId);
        } else if (request.id !== undefined && request.id !== "") {
          // Fallback: fetch request via GraphQL to get response ID
          console.log(
            "[Sequencer] No response ID in context, fetching request via GraphQL...",
          );
          try {
            const requestResult = await sdk.graphql.request({ id: request.id });
            if (
              requestResult.request?.response?.id !== undefined &&
              requestResult.request.response.id !== ""
            ) {
              responseId = requestResult.request.response.id;
              responseStatusCode = requestResult.request.response.statusCode;
              console.log(
                "[Sequencer] Response ID from GraphQL request:",
                responseId,
              );
            } else {
              console.log(
                "[Sequencer] No response associated with this request",
              );
            }
          } catch (error) {
            console.error(
              "[Sequencer] Error fetching request for response ID:",
              error,
            );
          }
        }
      } else {
        console.log("[Sequencer] Invalid context type:", ctx);
        sdk.window.showToast("Type de contexte invalide", { variant: "error" });
        return;
      }

      const { headers, body } = parseRawRequest(rawRequest);

      const storedRequest: StoredRequest = {
        host: requestHost,
        port: requestPort,
        tls: requestIsTls,
        method: rawRequest.split(" ")[0] ?? "GET",
        path: requestPath + (requestQuery.length > 0 ? "?" + requestQuery : ""),
        headers,
        body,
        rawRequest: rawRequest,
      };

      console.log(
        "[Sequencer] Stored request:",
        storedRequest.method,
        storedRequest.path,
      );

      // Fetch and parse response if available
      let storedResponse: StoredResponse | undefined;

      // Check if we have raw response directly in context
      const hasRawResponseInContext =
        ctx.type === "RequestContext" &&
        ctx.response?.raw !== undefined &&
        ctx.response.raw !== "";

      if (hasRawResponseInContext && ctx.response !== undefined) {
        // Use raw response directly from context
        console.log("[Sequencer] Response found in context, parsing...");
        console.log(
          "[Sequencer] Response raw (first 200 chars):",
          ctx.response.raw.substring(0, 200),
        );
        const responseData = parseRawResponse(ctx.response.raw);
        storedResponse = {
          statusCode: ctx.response.statusCode ?? responseData.statusCode,
          statusMessage: responseData.statusMessage,
          headers: responseData.headers,
          body: responseData.body,
          rawResponse: ctx.response.raw,
        };
        console.log(
          "[Sequencer] Stored response:",
          storedResponse.statusCode,
          storedResponse.statusMessage,
        );
      } else if (responseId !== undefined && responseId !== "") {
        // Fetch response via GraphQL (for RequestRowContext or when raw is not in context)
        console.log(
          "[Sequencer] Fetching response via GraphQL, ID:",
          responseId,
        );
        try {
          const responseResult = await sdk.graphql.response({ id: responseId });

          if (
            responseResult.response?.raw !== undefined &&
            responseResult.response.raw !== ""
          ) {
            console.log(
              "[Sequencer] Response fetched successfully via GraphQL",
            );
            const responseData = parseRawResponse(responseResult.response.raw);
            storedResponse = {
              statusCode:
                (responseStatusCode !== undefined && responseStatusCode !== 0
                  ? responseStatusCode
                  : undefined) ?? responseData.statusCode,
              statusMessage: responseData.statusMessage,
              headers: responseData.headers,
              body: responseData.body,
              rawResponse: responseResult.response.raw,
            };
            console.log(
              "[Sequencer] Stored response:",
              storedResponse.statusCode,
              storedResponse.statusMessage,
            );
          } else {
            console.log(
              "[Sequencer] No raw response data available from GraphQL",
            );
          }
        } catch (error) {
          console.error(
            "[Sequencer] Error fetching response via GraphQL:",
            error,
          );
          // Continue without response - not a fatal error
        }
      } else if (
        ctx.type === "RequestContext" &&
        ctx.response?.id !== undefined &&
        ctx.response.id !== ""
      ) {
        // Fallback: context has response ID but we didn't capture it earlier
        console.log(
          "[Sequencer] Fetching response via GraphQL (fallback), ID:",
          ctx.response.id,
        );
        try {
          const responseResult = await sdk.graphql.response({
            id: ctx.response.id,
          });

          if (
            responseResult.response?.raw !== undefined &&
            responseResult.response.raw !== ""
          ) {
            console.log(
              "[Sequencer] Response fetched successfully via GraphQL (fallback)",
            );
            const responseData = parseRawResponse(responseResult.response.raw);
            storedResponse = {
              statusCode:
                (ctx.response.statusCode !== undefined &&
                ctx.response.statusCode !== 0
                  ? ctx.response.statusCode
                  : undefined) ?? responseData.statusCode,
              statusMessage: responseData.statusMessage,
              headers: responseData.headers,
              body: responseData.body,
              rawResponse: responseResult.response.raw,
            };
            console.log(
              "[Sequencer] Stored response:",
              storedResponse.statusCode,
              storedResponse.statusMessage,
            );
          } else {
            console.log(
              "[Sequencer] No raw response data available from GraphQL (fallback)",
            );
          }
        } catch (error) {
          console.error(
            "[Sequencer] Error fetching response via GraphQL (fallback):",
            error,
          );
        }
      } else {
        console.log("[Sequencer] No response available");
      }

      pendingRequest.value = {
        request: storedRequest,
        response: storedResponse,
      };

      sdk.navigation.goTo("/sequencer");
      sdk.window.showToast(
        storedResponse
          ? "Requête et réponse envoyées au Sequencer"
          : "Requête envoyée au Sequencer",
        {
          variant: "success",
        },
      );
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
