// Cầu nối HTTPS trực tiếp từ trình duyệt tới máy chủ tự động hóa (GitHub REST API)
// Mã kết nối chỉ lưu trên thiết bị của bạn (localStorage), không gửi đi bất kỳ máy chủ trung gian nào.

import {
  REPO_OWNER,
  REPO_NAME,
  AUTOPILOT_WORKFLOW_FILE,
  ENGAGEMENT_WORKFLOW_FILE,
  INITIAL_CONFIG,
  INITIAL_HISTORY,
} from "./snapshot.js";

const API_BASE = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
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
  const desc = encodeURIComponent("Xuong Phim Tu Dong - Moi Toi Mot Chuyen");
  return `https://github.com/settings/tokens/new?description=${desc}&scopes=repo,workflow`;
}

// UTF-8 safe Base64 helpers (handles Vietnamese diacritics accurately)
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

function friendlyApiError(status, raw) {
  if (status === 401) {
    return "Mã kết nối không đúng hoặc đã hết hạn. Vui lòng tạo lại mã mới (chọn Không hết hạn).";
  }
  if (status === 403) {
    if (/rate limit/i.test(raw)) return "Đang hỏi máy chủ quá nhanh, vui lòng đợi 1 phút rồi tải lại.";
    return "Mã kết nối chưa đủ quyền điều khiển. Hãy chắc chắn đã giữ nguyên 2 dấu tích mặc định (repo và workflow) khi tạo mã.";
  }
  if (status === 404) {
    return "Không tìm thấy xưởng phim — hãy kiểm tra bạn đang đăng nhập đúng tài khoản sở hữu kênh.";
  }
  if (status === 409) {
    return "Cấu hình vừa được máy chủ cập nhật song song. Đang đồng bộ lại dữ liệu mới nhất...";
  }
  if (status === 422) {
    return `Máy chủ từ chối lệnh gửi lên (${raw}). Hãy kiểm tra lại thông tin nhập vào.`;
  }
  return `Không kết nối được máy chủ (${status}): ${raw}`;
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
  const [configRes, historyRes, autopilotRunsRes, engageRunsRes, workflowsRes] = await Promise.all([
    fetchJsonFile("state/studio-config.json", token, INITIAL_CONFIG),
    fetchJsonFile("state/published-history.json", token, INITIAL_HISTORY),
    apiFetch(`/actions/workflows/${AUTOPILOT_WORKFLOW_FILE}/runs?per_page=15`, token),
    apiFetch(`/actions/workflows/${ENGAGEMENT_WORKFLOW_FILE}/runs?per_page=5`, token).catch(() => ({
      workflow_runs: [],
    })),
    apiFetch("/actions/workflows", token).catch(() => ({ workflows: [] })),
  ]);

  const autopilotRuns = autopilotRunsRes?.workflow_runs || [];
  const engageRuns = engageRunsRes?.workflow_runs || [];

  // Fetch detailed step progress for the active run (if any) + most recent completed run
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
    autopilotRuns,
    engageRuns,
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
    message: "chore(studio): update 24/24 schedule & idea queue from Web Studio [skip ci]",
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
      // Auto-resolve concurrent commit by re-reading latest sha and retrying once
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
  const res = await fetchJsonFile(storyPath, token, null);
  if (!res.exists || !res.data) {
    throw new Error("Không tìm thấy tệp kịch bản gốc của tập phim này.");
  }
  return res.data;
}

export async function fetchRunArtifacts(token, runId) {
  const res = await apiFetch(`/actions/runs/${runId}/artifacts`, token);
  return res?.artifacts || [];
}
