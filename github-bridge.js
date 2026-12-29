// Cầu nối trực tiếp giữa trang web và công cụ làm video tự động.
// - Khi chưa nhập mã khóa: vẫn đọc dữ liệu công khai mới nhất của kênh để bạn xem đầy đủ mọi video & cài đặt.
// - Khi đã nhập mã khóa: mã chỉ lưu trên thiết bị của bạn, không gửi tới bất kỳ bên thứ ba nào.

import {
  REPO_OWNER,
  REPO_NAME,
  AUTOPILOT_WORKFLOW_FILE,
  ENGAGEMENT_WORKFLOW_FILE,
  EVOLUTION_WORKFLOW_FILE,
  CI_HEALER_WORKFLOW_FILE,
  GROWTH_WORKFLOW_FILE,
  INITIAL_CONFIG,
  INITIAL_HISTORY,
  INITIAL_HEAL_LOG,
  INITIAL_CI_HEAL_LOG,
  INITIAL_GROWTH_LOG,
  INITIAL_BRAIN_MEMORY,
  INITIAL_EVOLUTION_BRIEFS,
  INITIAL_EVOLUTION_LOG,
  INITIAL_TRENDS,
} from "./snapshot.js";

const API_BASE = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
const RAW_BASE = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main`;
const TOKEN_STORAGE_KEY = "mtmc_studio_access_code_v1";

export function getSavedToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)?.trim() || "";
  } catch {
    return "";
  }
}

export function saveToken(token) {
  try {
    if (token && token.trim()) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore private browsing quota errors
  }
}

export function getTokenCreationUrl() {
  const desc = encodeURIComponent("Quan ly kenh Moi Toi Mot Chuyen");
  return `https://github.com/settings/tokens/new?description=${desc}&scopes=repo,workflow`;
}

function decodeBase64Utf8(b64) {
  const clean = b64.replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function friendlyApiError(status, raw) {
  if (status === 401) {
    return "Mã khóa không đúng hoặc đã hết hạn. Bạn hãy tạo mã mới (chọn mục Không hết hạn).";
  }
  if (status === 403) {
    if (/rate limit/i.test(raw)) return "Đang kiểm tra quá nhanh, bạn đợi khoảng 1 phút rồi thử lại nhé.";
    return "Mã khóa chưa đủ quyền. Khi tạo mã, bạn giữ nguyên 2 ô đã tích sẵn (repo và workflow).";
  }
  if (status === 404) {
    return "Không tìm thấy kênh làm video. Kiểm tra lại xem bạn đã đăng nhập đúng tài khoản chưa.";
  }
  if (status === 409) {
    return "Cài đặt vừa được cập nhật nơi khác. Trang đang tải lại bản mới nhất...";
  }
  if (status === 422) {
    return `Chưa gửi được lệnh (${raw}). Bạn kiểm tra lại thông tin vừa nhập nhé.`;
  }
  return `Chưa kết nối được (${status}). Bạn thử bấm Làm mới sau ít giây nhé.`;
}

async function apiFetch(path, token, opts = {}) {
  const url = path.startsWith("http") ? path : `${API_BASE}${path}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.body ? { "Content-Type": "application/json" } : {}),
  };

  const resp = await fetch(url, {
    ...opts,
    headers,
    cache: "no-store",
  });

  if (resp.status === 204) return null;

  let data = null;
  const text = await resp.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }

  if (!resp.ok) {
    const msg = data?.message || `Lỗi kết nối (${resp.status})`;
    const err = new Error(friendlyApiError(resp.status, msg));
    err.status = resp.status;
    err.rawMessage = msg;
    throw err;
  }
  return data;
}

async function fetchPublicJson(filePath, fallback) {
  try {
    const resp = await fetch(`${RAW_BASE}/${filePath}?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) return fallback;
    return await resp.json();
  } catch {
    return fallback;
  }
}

export async function fetchPublicState() {
  const [config, history, healLog, ciHealLog, growthLog, brainMemory, briefs, evolutionLog, trends, autopilotRunsRes] = await Promise.all([
    fetchPublicJson("state/studio-config.json", INITIAL_CONFIG),
    fetchPublicJson("state/published-history.json", INITIAL_HISTORY),
    fetchPublicJson("state/self-heal-log.json", INITIAL_HEAL_LOG),
    fetchPublicJson("state/ci-heal-log.json", INITIAL_CI_HEAL_LOG),
    fetchPublicJson("state/growth-log.json", INITIAL_GROWTH_LOG),
    fetchPublicJson("state/agent-training-memory.json", INITIAL_BRAIN_MEMORY),
    fetchPublicJson("presets/evolution-briefs.json", INITIAL_EVOLUTION_BRIEFS),
    fetchPublicJson("state/evolution-log.json", INITIAL_EVOLUTION_LOG),
    fetchPublicJson("state/trending-topics.json", INITIAL_TRENDS),
    apiFetch(`/actions/workflows/${AUTOPILOT_WORKFLOW_FILE}/runs?per_page=10`, "")
      .then((res) => ({ ok: true, workflow_runs: res?.workflow_runs || [] }))
      .catch(() => ({ ok: false, workflow_runs: [] })),
  ]);

  const runsFetchedOk = Boolean(autopilotRunsRes?.ok);
  const autopilotRuns = autopilotRunsRes?.workflow_runs || [];
  const activeRun =
    autopilotRuns.find((r) => r.status === "in_progress" || r.status === "queued" || r.status === "waiting") || null;
  let activeJobs = [];
  if (activeRun) {
    try {
      const jobsRes = await apiFetch(`/actions/runs/${activeRun.id}/jobs`, "");
      activeJobs = jobsRes?.jobs || [];
    } catch {
      activeJobs = [];
    }
  }

  return {
    config: { ...INITIAL_CONFIG, ...(config || {}) },
    history: history?.entries ? history : INITIAL_HISTORY,
    healLog: healLog?.entries ? healLog : INITIAL_HEAL_LOG,
    ciHealLog: ciHealLog?.entries ? ciHealLog : INITIAL_CI_HEAL_LOG,
    growthLog: growthLog?.trackedVideos || growthLog?.entries ? growthLog : INITIAL_GROWTH_LOG,
    brainMemory: brainMemory?.learnedRules && brainMemory?.genrePerformance ? brainMemory : INITIAL_BRAIN_MEMORY,
    briefs: briefs?.freshViralIdeas ? briefs : INITIAL_EVOLUTION_BRIEFS,
    evolutionLog: evolutionLog?.entries ? evolutionLog : INITIAL_EVOLUTION_LOG,
    trends: trends?.viralIdeaQueue ? trends : INITIAL_TRENDS,
    runsFetchedOk,
    autopilotRuns,
    activeRun,
    activeJobs,
    syncedAt: new Date().toISOString(),
  };
}

export async function verifyConnection(token) {
  const repo = await apiFetch("", token);
  const workflows = await apiFetch("/actions/workflows", token);
  const hasAutopilot = (workflows?.workflows || []).some((w) =>
    String(w.path || "").endsWith(AUTOPILOT_WORKFLOW_FILE),
  );
  return {
    ok: true,
    repoFullName: repo.full_name,
    owner: repo.owner?.login || REPO_OWNER,
    canPush: Boolean(repo.permissions?.push),
    hasAutopilot,
  };
}

async function fetchJsonFile(filePath, token, fallback) {
  try {
    const res = await apiFetch(`/contents/${encodeURIComponent(filePath).replace(/%2F/g, "/")}`, token);
    const parsed = JSON.parse(decodeBase64Utf8(res.content || ""));
    return { data: parsed, sha: res.sha, exists: true };
  } catch (err) {
    if (err.status === 404) {
      return { data: fallback, sha: null, exists: false };
    }
    throw err;
  }
}

export async function fetchLiveState(token) {
  const [configRes, historyRes, healRes, ciHealRes, growthRes, brainRes, briefsRes, evoLogRes, trendsRes, autopilotRunsRes, engageRunsRes, evoRunsRes, workflowsRes] =
    await Promise.all([
      fetchJsonFile("state/studio-config.json", token, INITIAL_CONFIG),
      fetchJsonFile("state/published-history.json", token, INITIAL_HISTORY),
      fetchJsonFile("state/self-heal-log.json", token, INITIAL_HEAL_LOG).catch(() => ({ data: INITIAL_HEAL_LOG })),
      fetchJsonFile("state/ci-heal-log.json", token, INITIAL_CI_HEAL_LOG).catch(() => ({ data: INITIAL_CI_HEAL_LOG })),
      fetchJsonFile("state/growth-log.json", token, INITIAL_GROWTH_LOG).catch(() => ({ data: INITIAL_GROWTH_LOG })),
      fetchJsonFile("state/agent-training-memory.json", token, INITIAL_BRAIN_MEMORY).catch(() => ({ data: INITIAL_BRAIN_MEMORY })),
      fetchJsonFile("presets/evolution-briefs.json", token, INITIAL_EVOLUTION_BRIEFS).catch(() => ({
        data: INITIAL_EVOLUTION_BRIEFS,
      })),
      fetchJsonFile("state/evolution-log.json", token, INITIAL_EVOLUTION_LOG).catch(() => ({
        data: INITIAL_EVOLUTION_LOG,
      })),
      fetchJsonFile("state/trending-topics.json", token, INITIAL_TRENDS).catch(() => ({
        data: INITIAL_TRENDS,
      })),
      apiFetch(`/actions/workflows/${AUTOPILOT_WORKFLOW_FILE}/runs?per_page=15`, token),
      apiFetch(`/actions/workflows/${ENGAGEMENT_WORKFLOW_FILE}/runs?per_page=5`, token).catch(() => ({
        workflow_runs: [],
      })),
      apiFetch(`/actions/workflows/${EVOLUTION_WORKFLOW_FILE}/runs?per_page=5`, token).catch(() => ({
        workflow_runs: [],
      })),
      apiFetch("/actions/workflows", token).catch(() => ({ workflows: [] })),
    ]);

  const autopilotRuns = autopilotRunsRes?.workflow_runs || [];
  const engageRuns = engageRunsRes?.workflow_runs || [];
  const evoRuns = evoRunsRes?.workflow_runs || [];

  const activeRun = autopilotRuns.find(
    (r) => r.status === "in_progress" || r.status === "queued" || r.status === "waiting",
  );
  let activeJobs = [];
  if (activeRun) {
    try {
      const jobsRes = await apiFetch(`/actions/runs/${activeRun.id}/jobs`, token);
      activeJobs = jobsRes?.jobs || [];
    } catch {
      activeJobs = [];
    }
  }

  const autopilotWorkflow = (workflowsRes?.workflows || []).find((w) =>
    String(w.path || "").endsWith(AUTOPILOT_WORKFLOW_FILE),
  );

  return {
    config: { ...INITIAL_CONFIG, ...(configRes.data || {}) },
    configSha: configRes.sha,
    history: historyRes.data?.entries ? historyRes.data : INITIAL_HISTORY,
    healLog: healRes.data?.entries ? healRes.data : INITIAL_HEAL_LOG,
    ciHealLog: ciHealRes.data?.entries ? ciHealRes.data : INITIAL_CI_HEAL_LOG,
    growthLog: growthRes.data?.trackedVideos || growthRes.data?.entries ? growthRes.data : INITIAL_GROWTH_LOG,
    brainMemory: brainRes.data?.learnedRules && brainRes.data?.genrePerformance ? brainRes.data : INITIAL_BRAIN_MEMORY,
    briefs: briefsRes.data?.freshViralIdeas ? briefsRes.data : INITIAL_EVOLUTION_BRIEFS,
    evolutionLog: evoLogRes.data?.entries ? evoLogRes.data : INITIAL_EVOLUTION_LOG,
    trends: trendsRes.data?.viralIdeaQueue ? trendsRes.data : INITIAL_TRENDS,
    autopilotRuns,
    engageRuns,
    evoRuns,
    activeRun: activeRun || null,
    activeJobs,
    workflowState: autopilotWorkflow?.state || "active",
    syncedAt: new Date().toISOString(),
  };
}

export async function saveStudioConfig(token, nextConfig, currentSha) {
  const cleanConfig = {
    ...INITIAL_CONFIG,
    ...nextConfig,
    updatedAt: new Date().toISOString(),
  };
  const content = encodeBase64Utf8(JSON.stringify(cleanConfig, null, 2) + "\n");
  const payload = {
    message: "chore(studio): cap nhat cai dat bat/tat tu trang quan ly [skip ci]",
    content,
    ...(currentSha ? { sha: currentSha } : {}),
  };

  try {
    const res = await apiFetch("/contents/state/studio-config.json", token, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    return { config: cleanConfig, sha: res?.content?.sha || currentSha };
  } catch (err) {
    if (err.status === 409) {
      const latest = await fetchJsonFile("state/studio-config.json", token, INITIAL_CONFIG);
      const retry = await apiFetch("/contents/state/studio-config.json", token, {
        method: "PUT",
        body: JSON.stringify({ ...payload, sha: latest.sha || undefined }),
      });
      return { config: cleanConfig, sha: retry?.content?.sha || latest.sha };
    }
    throw err;
  }
}

export async function dispatchProduce(token, opts = {}) {
  const inputs = {
    genre: opts.genre || "auto",
    slot: (opts.slot || "auto").trim() || "auto",
    topic: (opts.topic || "").trim(),
    render_profile: opts.renderProfile || "auto",
    dry_run: Boolean(opts.dryRun),
    cancel_video_id: "",
    cancel_only: false,
  };
  await apiFetch(`/actions/workflows/${AUTOPILOT_WORKFLOW_FILE}/dispatches`, token, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs }),
  });
}

export async function dispatchCancelVideo(token, videoId) {
  const inputs = {
    genre: "auto",
    slot: "auto",
    topic: "",
    render_profile: "auto",
    dry_run: false,
    cancel_video_id: String(videoId).trim(),
    cancel_only: true,
  };
  await apiFetch(`/actions/workflows/${AUTOPILOT_WORKFLOW_FILE}/dispatches`, token, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs }),
  });
}

export async function dispatchAutoComments(token) {
  await apiFetch(`/actions/workflows/${ENGAGEMENT_WORKFLOW_FILE}/dispatches`, token, {
    method: "POST",
    body: JSON.stringify({ ref: "main" }),
  });
}

export async function dispatchEvolution(token, mode = "heal") {
  await apiFetch(`/actions/workflows/${EVOLUTION_WORKFLOW_FILE}/dispatches`, token, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: { mode, video_url: "" } }),
  });
}

export async function dispatchCiHealer(token, runId = "") {
  await apiFetch(`/actions/workflows/${CI_HEALER_WORKFLOW_FILE}/dispatches`, token, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: { run_id: String(runId || "").trim() } }),
  });
}

export async function dispatchGrowthOptimizer(token, dryRun = false) {
  await apiFetch(`/actions/workflows/${GROWTH_WORKFLOW_FILE}/dispatches`, token, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs: { dry_run: Boolean(dryRun) } }),
  });
}

export async function cancelWorkflowRun(token, runId) {
  await apiFetch(`/actions/runs/${runId}/cancel`, token, { method: "POST" });
}

export async function rerunWorkflowRun(token, runId) {
  await apiFetch(`/actions/runs/${runId}/rerun`, token, { method: "POST" });
}

export async function enableAutopilotWorkflow(token) {
  await apiFetch(`/actions/workflows/${AUTOPILOT_WORKFLOW_FILE}/enable`, token, { method: "PUT" });
}

export async function fetchStoryScript(token, storyPath) {
  if (token) {
    try {
      const res = await fetchJsonFile(storyPath, token, null);
      if (res.exists && res.data) return res.data;
    } catch {
      // fall through to public raw read
    }
  }
  const pub = await fetchPublicJson(storyPath, null);
  if (!pub) {
    throw new Error("Không tìm thấy lời kể của tập phim này.");
  }
  return pub;
}
