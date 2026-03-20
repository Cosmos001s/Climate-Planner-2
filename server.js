const http = require("http");
const fs = require("fs");
const path = require("path");

const HOST = "127.0.0.1";
const PORT = process.env.PORT || 3000;
const PROJECT_ROOT = __dirname;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload));
}

function sanitizePath(requestPath) {
  const normalizedPath = path.normalize(
    requestPath === "/" ? "/index.html" : requestPath
  );
  const resolvedPath = path.join(PROJECT_ROOT, normalizedPath);

  if (!resolvedPath.startsWith(PROJECT_ROOT)) {
    return null;
  }

  return resolvedPath;
}

function extractOutputText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (Array.isArray(data.output)) {
    const text = data.output
      .flatMap((item) => item.content || [])
      .filter((part) => part.type === "output_text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("\n")
      .trim();

    if (text) {
      return text;
    }
  }

  return "";
}

async function handleAssistantRequest(request, response) {
  if (!process.env.OPENAI_API_KEY) {
    sendJson(response, 500, {
      error: "OPENAI_API_KEY is not set on the server."
    });
    return;
  }

  let body = "";

  request.on("data", (chunk) => {
    body += chunk;

    if (body.length > 1_000_000) {
      request.destroy();
    }
  });

  request.on("end", async () => {
    try {
      const payload = JSON.parse(body || "{}");
      const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
      const locationData = Array.isArray(payload.locationData) ? payload.locationData : [];

      if (!prompt) {
        sendJson(response, 400, { error: "Prompt is required." });
        return;
      }

      const contextSummary =
        locationData.length > 0
          ? JSON.stringify(locationData, null, 2)
          : "No live location data was provided.";

      const openAiResponse = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: OPENAI_MODEL,
          input: [
            {
              role: "system",
              content: [
                {
                  type: "input_text",
                  text:
                    "You are an environmental intelligence assistant for a climate monitoring dashboard. " +
                    "Use the provided live monitoring data as your primary source of truth. " +
                    "Be concise, practical, and honest about uncertainty. " +
                    "Do not invent metrics that are not in the data."
                }
              ]
            },
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text:
                    `Live monitoring data:\n${contextSummary}\n\n` +
                    `User question: ${prompt}\n\n` +
                    "Answer in plain language for a dashboard user. " +
                    "If useful, mention which locations look safest or riskiest and why."
                }
              ]
            }
          ]
        })
      });

      const data = await openAiResponse.json();

      if (!openAiResponse.ok) {
        const apiError = data?.error?.message || "OpenAI request failed.";
        sendJson(response, openAiResponse.status, { error: apiError });
        return;
      }

      const answer = extractOutputText(data);

      if (!answer) {
        sendJson(response, 502, {
          error: "The model response did not include any text output."
        });
        return;
      }

      sendJson(response, 200, { answer });
    } catch (error) {
      sendJson(response, 500, {
        error: error.message || "The assistant request failed."
      });
    }
  });
}

function handleStaticRequest(request, response) {
  const safePath = sanitizePath(request.url.split("?")[0]);

  if (!safePath) {
    sendJson(response, 403, { error: "Forbidden path." });
    return;
  }

  fs.readFile(safePath, (error, fileBuffer) => {
    if (error) {
      if (error.code === "ENOENT") {
        sendJson(response, 404, { error: "File not found." });
        return;
      }

      sendJson(response, 500, { error: "Unable to read requested file." });
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";

    response.writeHead(200, { "Content-Type": contentType });
    response.end(fileBuffer);
  });
}

const server = http.createServer((request, response) => {
  if (request.method === "POST" && request.url === "/api/assistant") {
    handleAssistantRequest(request, response);
    return;
  }

  if (request.method === "GET") {
    handleStaticRequest(request, response);
    return;
  }

  sendJson(response, 405, { error: "Method not allowed." });
});

server.listen(PORT, HOST, () => {
  console.log(`Climate Planner AI is running at http://${HOST}:${PORT}`);
});
