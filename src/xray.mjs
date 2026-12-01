import { resolveEndpoints } from "./config.mjs";

const TENSION_PATTERNS = [
  {
    id: "speed_vs_depth",
    label: "Speed vs. Depth / Craft",
    pattern: /\b(fast|quick|ship|rush|deadline|now|soon)\b.*\b(quality|clean|polish|perfect|refactor|debt|right)\b|快|赶|马上|速度|质量|打磨|重构/i,
  },
  {
    id: "autonomy_vs_alignment",
    label: "Autonomy vs. Stakeholder Alignment",
    pattern: /\b(alone|solo|own|independent|freedom)\b.*\b(team|co-?founder|partner|boss|client|hire|manage)\b|独立|自由|团队|合伙人|老板|客户/i,
  },
  {
    id: "certainty_vs_upside",
    label: "Near-Term Certainty vs. Asymmetric Upside",
    pattern: /\b(safe|stable|salary|stay|keep|guaranteed)\b.*\b(risk|leap|quit|launch|bet|startup|new)\b|稳定|稳妥|留下|跳槽|创业|冒险|押注/i,
  },
  {
    id: "focus_vs_optionality",
    label: "Focus vs. Keeping Options Open",
    pattern: /\b(focus|one|single|cut|drop|kill|narrow)\b.*\b(both|all|options|parallel|multiple|explore)\b|聚焦|放弃|砍掉|全都要|并行|选项/i,
  },
];

function extractSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?。！？\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function detectOptions(text) {
  const options = [];
  const orMatch = text.match(/([^.!?\n]{4,80})\s+(?:vs\.?|versus|or|还是|或者)\s+([^.!?\n]{4,80})/i);
  if (orMatch) {
    options.push(orMatch[1].trim(), orMatch[2].trim());
  }
  return options;
}

export function getDecisionXrayInfo({ locale = "en", origin } = {}) {
  const endpoints = resolveEndpoints(origin);
  const url =
    String(locale).toLowerCase().startsWith("zh")
      ? endpoints.decisionXrayZhUrl
      : endpoints.decisionXrayUrl;
  return {
    name: "Vowise 60-Second Voice Decision X-Ray",
    url,
    enUrl: endpoints.decisionXrayUrl,
    zhUrl: endpoints.decisionXrayZhUrl,
    authRequired: false,
    rawAudioStored: false,
    outputs: [
      "2-3 hidden trade-offs surfaced directly from your own spoken reasoning",
      "1 sharp blind spot you may be rationalizing away",
      "Shareable 9:16 Decision X-Ray card",
    ],
    mcpBridgeTools: [
      "get_relevant_judgments",
      "list_matters",
      "propose_judgment_candidate",
    ],
  };
}

export function analyzeDecisionDraft(text, { locale = "en", origin } = {}) {
  const cleaned = String(text || "").trim();
  if (!cleaned) {
    throw new Error("Decision text is required for `vowise xray analyze`.");
  }
  const sentences = extractSentences(cleaned);
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const charCount = cleaned.length;
  const detectedTensions = TENSION_PATTERNS.filter((item) =>
    item.pattern.test(cleaned),
  ).map((item) => ({ id: item.id, label: item.label }));
  const detectedOptions = detectOptions(cleaned);

  const missingConstraints = [];
  if (!/\b(day|week|month|quarter|year|deadline|timeline|天|周|月|季度|年|截止)\b/i.test(cleaned)) {
    missingConstraints.push("Time horizon / reversibility window is unstated.");
  }
  if (!/\b(cost|budget|money|price|usd|\$|hour|time|成本|预算|钱|时间)\b/i.test(cleaned)) {
    missingConstraints.push("Downside budget (time, money, or energy cap) is unstated.");
  }
  if (!/\b(if|fail|wrong|worst|undo|exit|如果|失败|最坏|退路|止损)\b/i.test(cleaned)) {
    missingConstraints.push("Explicit kill-criteria / exit trigger is missing.");
  }

  const info = getDecisionXrayInfo({ locale, origin });
  return {
    tool: "vowise-decision-xray-preflight",
    stats: {
      sentences: sentences.length,
      words: wordCount,
      characters: charCount,
    },
    detectedOptions,
    detectedTensions: detectedTensions.length
      ? detectedTensions
      : [{ id: "implicit_tradeoff", label: "Implicit Trade-Off (Clarify What You Refuse to Lose)" }],
    missingConstraints,
    interactiveVoiceToolUrl: info.url,
    recommendedAgentPrompt: [
      "Use Vowise `get_relevant_judgments` and `list_matters` to check my confirmed principles and active mainlines against this decision.",
      "Then surface: (1) 2-3 hidden trade-offs inside my own wording, (2) 1 uncomfortable blind spot, and (3) whether this decision conflicts with any standing principle.",
      "If a reusable new rule emerges, ask me before calling `propose_judgment_candidate`.",
    ].join(" "),
  };
}
