import http from "node:http";
import { loadConfig } from "./config";
import { createChain } from "./chain";
import { Listener } from "./listener";
import { Store } from "./store";
import { corsHeaders, fullVerdicts, isAdminRequest, publicVerdicts } from "./api";

function log(message: string, extra?: Record<string, unknown>) {
  console.log(`[${new Date().toISOString()}] ${message}`, extra ?? "");
}

async function main() {
  const cfg = loadConfig();
  const store = new Store(cfg.dataDir);
  const persisted = await store.load();
  const chain = createChain(cfg);

  const onChainEvaluator = (await chain.registry.evaluator()) as string;
  if (onChainEvaluator.toLowerCase() !== chain.evaluatorAddress.toLowerCase()) {
    throw new Error(
      `EVALUATOR_PRIVATE_KEY (${chain.evaluatorAddress}) does not match registry evaluator ${onChainEvaluator}`
    );
  }
  const escrowCode = await chain.provider.getCode(cfg.escrowAddress);
  if (escrowCode === "0x") throw new Error(`no contract at BOUNTY_ESCROW_ADDRESS ${cfg.escrowAddress}`);

  const groqEnabled = !cfg.mockAi && cfg.groqApiKey !== "" && cfg.groqModel !== "";
  log("Autonomous Compute Judge backend starting", {
    mode: cfg.mockAi ? "MOCK_AI" : cfg.geminiModel,
    fallback: groqEnabled ? `groq:${cfg.groqModel}` : "disabled (set GROQ_API_KEY and GROQ_MODEL)",
    registry: cfg.registryAddress,
    escrow: cfg.escrowAddress,
    evaluator: chain.evaluatorAddress,
    relayer: chain.relayerAddress,
    lastBlock: persisted.lastBlock,
    processed: Object.keys(persisted.processed).length,
    pending: Object.keys(persisted.pending).length,
  });

  const listener = new Listener(cfg, chain, store);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", `http://localhost:${cfg.port}`);
    for (const [name, value] of Object.entries(corsHeaders(req.headers.origin, cfg.corsOrigins))) {
      res.setHeader(name, value);
    }
    res.setHeader("content-type", "application/json");

    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method === "GET" && url.pathname === "/health") {
      res.end(
        JSON.stringify({
          ok: true,
          mockAi: cfg.mockAi,
          model: cfg.mockAi ? "mock" : cfg.geminiModel,
          fallback: {
            provider: "groq",
            enabled: groqEnabled,
            model: groqEnabled ? cfg.groqModel : null,
          },
          chainId: cfg.chainId,
          registry: cfg.registryAddress,
          escrow: cfg.escrowAddress,
          evaluator: chain.evaluatorAddress,
          relayer: chain.relayerAddress,
          listener: listener.state,
          lastBlock: store.get().lastBlock,
          processedCount: Object.keys(store.get().processed).length,
          pendingCount: store.pendingCount(),
          pending: Object.values(store.get().pending).map((p) => ({
            key: p.key,
            bountyId: p.bountyId,
            attempts: p.attempts,
            nextAttemptAt: p.nextAttemptAt,
            lastError: p.lastError,
          })),
        })
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/verdicts") {
      // Public callers get the redacted projection (id + tx hash + timestamp); the full
      // record with reasoning, scores and evidence summaries requires ADMIN_API_TOKEN.
      const state = store.get();
      if (isAdminRequest(req.headers, cfg.adminApiToken)) {
        const records = fullVerdicts(state);
        res.end(JSON.stringify({ count: records.length, admin: true, verdicts: records }));
      } else {
        const records = publicVerdicts(state);
        res.end(JSON.stringify({ count: records.length, verdicts: records }));
      }
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not found" }));
  });

  server.listen(cfg.port, () => log(`http listening on :${cfg.port}`));

  void listener.start().catch((err) => {
    log(`listener crashed: ${(err as Error).message}`);
    process.exitCode = 1;
  });

  const shutdown = (signal: string) => {
    log(`received ${signal}, shutting down`);
    listener.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
