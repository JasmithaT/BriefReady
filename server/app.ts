import express, { type NextFunction, type Request, type Response } from "express";
import { AnalyzeRequestSchema, UpdateRequestSchema } from "../shared/schema.ts";
import { resolveLlmConfig } from "./llm.ts";
import { analyzeRequest, updateAnalysisWithReply } from "./pipeline.ts";

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(maxRequests = 20, windowMs = 60_000) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const bucket = buckets.get(ip) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);

    if (bucket.timestamps.length >= maxRequests) {
      buckets.set(ip, bucket);
      res.status(429).json({
        error: "Rate limit exceeded (max 20 requests per minute). Please wait a moment and try again.",
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(ip, bucket);

    // Opportunistic cleanup to keep memory bounded
    if (buckets.size > 500) {
      for (const [key, value] of buckets.entries()) {
        if (value.timestamps.every((ts) => now - ts >= windowMs)) {
          buckets.delete(key);
        }
      }
    }

    next();
  };
}

export function createApp(options?: { disableRateLimit?: boolean; disableAi?: boolean }) {
  const app = express();
  app.set("trust proxy", 1);

  const jsonParser = express.json({ limit: "32kb" });
  app.use((req, res, next) => {
    if (req.body !== undefined && req.body !== null && typeof req.body === "object") {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  if (!options?.disableRateLimit) {
    app.use("/api", createRateLimiter(20, 60_000));
  }

  app.get("/api/health", (_req, res) => {
    const llm = resolveLlmConfig();
    res.json({
      ok: true,
      aiConfigured: Boolean(llm),
      provider: llm?.provider ?? null,
    });
  });

  app.post("/api/analyze", async (req, res) => {
    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid request payload.",
        details: parsed.error.issues,
      });
      return;
    }

    try {
      const analysis = await analyzeRequest({
        text: parsed.data.text,
        projectType: parsed.data.projectType,
        disableAi: options?.disableAi,
      });
      res.json(analysis);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Analysis failed.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/update", async (req, res) => {
    const parsed = UpdateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid update payload.",
        details: parsed.error.issues,
      });
      return;
    }

    try {
      const updated = await updateAnalysisWithReply({
        originalText: parsed.data.originalText,
        replyText: parsed.data.replyText,
        existingAnalysis: parsed.data.existingAnalysis,
        disableAi: options?.disableAi,
      });
      res.json(updated);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Update failed.";
      res.status(500).json({ error: message });
    }
  });

  return app;
}
