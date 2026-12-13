import {
  GENRES,
  IDEA_SUGGESTIONS,
  INITIAL_CONFIG,
  INITIAL_HISTORY,
} from "./snapshot.js";
import {
  getSavedToken,
  saveToken,
  getTokenCreationUrl,
  verifyConnection,
  fetchLiveState,
  saveStudioConfig,
  dispatchProduce,
  dispatchCancelVideo,
  dispatchAutoComments,
  cancelWorkflowRun,
  rerunWorkflowRun,
  enableAutopilotWorkflow,
  fetchStoryScript,
} from "./github-bridge.js";

// ---------- Application State ----------
const state = {
  token: getSavedToken(),
  connected: false,
  connecting: false,
  syncing: false,
  config: structuredClone(INITIAL_CONFIG),
  draftConfig: structuredClone(INITIAL_CONFIG),
  configSha: null,
  history: structuredClone(INITIAL_HISTORY),
  autopilotRuns: [],
  engageRuns: [],
  activeRun: null,
  activeJobs: [],
  workflowState: "active",
  syncedAt: null,
  quickGenre: "auto",
  videoFilter: "all",
  activeTab: "studio",
  pendingConfirmAction: null,
  pollTimer: null,
};

// 24/24 cron runs every 4 hours UTC (00, 04, 08, 12, 16, 20) = 07, 11, 15, 19, 23, 03 VN
const HEARTBEAT_HOURS_VN = [3, 7, 11, 15, 19, 23];

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function genreInfo(id) {
  return GENRES.find((g) => g.id === id) || { id, label: id || "Khác", short: id || "Khác" };
}

function showToast(message, type = "info") {
  const stack = $("toastStack");
  const el = document.createElement("div");
  el.className = `toast ${type === "ok" ? "ok" : type === "err" ? "err" : ""}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    el.style.transition = "opacity 0.2s ease, transform 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 4200);
}

// ---------- Time & Vietnam Clock Helpers (Always GMT+7) ----------
function nowVNParts(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600 * 1000);
  return {
    year: vn.getUTCFullYear(),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
    hour: vn.getUTCHours(),
    minute: vn.getUTCMinutes(),
    second: vn.getUTCSeconds(),
  };
}

function nextHeartbeatInfo(now = new Date()) {
  const vn = nowVNParts(now);
  const nowSecOfDay = vn.hour * 3600 + vn.minute * 60 + vn.second;
  let nextHour = HEARTBEAT_HOURS_VN.find((h) => h * 3600 > nowSecOfDay);
  let addDay = 0;
  if (nextHour === undefined) {
    nextHour = HEARTBEAT_HOURS_VN[0];
    addDay = 1;
  }
  const targetUtcMs =
    Date.UTC(vn.year, vn.month - 1, vn.day + addDay, nextHour, 0, 0) - 7 * 3600 * 1000;
  const diffSec = Math.max(0, Math.floor((targetUtcMs - now.getTime()) / 1000));
  return { nextHour, diffSec };
}

function formatHMS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

function formatDurationVN(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "vài giây";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} giây`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return remSec > 0 ? `${min} phút ${remSec} giây` : `${min} phút`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return `${hr} giờ ${remMin} phút`;
}

function formatDateTimeVN(isoStr) {
  if (!isoStr) return "Chưa rõ";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const p = nowVNParts(d);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(p.hour)}:${pad(p.minute)} · ${pad(p.day)}/${pad(p.month)}/${p.year}`;
}

function formatRelativeCountdown(isoStr) {
  const ms = new Date(isoStr).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "Đã tới giờ công khai";
  const mins = Math.floor(ms / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `Còn ${days} ngày ${hrs % 24} giờ nữa lên sóng`;
  if (hrs > 0) return `Còn ${hrs} giờ ${mins % 60} phút nữa lên sóng`;
  return `Còn ${Math.max(1, mins)} phút nữa lên sóng`;
}

function isVideoScheduled(entry) {
  if (!entry?.scheduledAtUTC) return false;
  return new Date(entry.scheduledAtUTC).getTime() > Date.now();
}

// ---------- Translate Technical Workflow Steps into Plain Vietnamese ----------
function mapActiveProgress(activeRun, activeJobs) {
  const stages = [
    { key: "guard", label: "Kiểm tra lịch 24/24", status: "pending" },
    { key: "env", label: "Chuẩn bị máy dựng phim", status: "pending" },
    { key: "voice", label: "Nạp giọng Ngọc Huyền", status: "pending" },
    { key: "produce", label: "Viết kịch bản & dựng 1080p", status: "pending" },
    { key: "upload", label: "Lưu kho & hẹn giờ YouTube", status: "pending" },
  ];

  if (!activeRun) return { pct: 0, headline: "", stages };

  const produceJob = activeJobs.find((j) => /produce|sản xuất/i.test(j.name || ""));
  const cancelJob = activeJobs.find((j) => /cancel|hủy lịch/i.test(j.name || ""));
  const guardJob = activeJobs.find((j) => /guard|kiểm tra lịch/i.test(j.name || ""));

  if (cancelJob) {
    return {
      pct: cancelJob.status === "in_progress" ? 65 : 25,
      headline: "Đang hủy lịch video trên YouTube (mất khoảng 45 giây)...",
      stages: [
        { key: "g", label: "Nhận lệnh hủy", status: "done" },
        { key: "c", label: "Gỡ bản hẹn giờ trên YouTube", status: "current" },
        { key: "s", label: "Cập nhật kho kênh", status: "pending" },
      ],
    };
  }

  if (!produceJob) {
    stages[0].status = guardJob?.status === "completed" ? "done" : "current";
    return {
      pct: guardJob?.status === "completed" ? 18 : 10,
      headline:
        activeRun.status === "queued"
          ? "Đang xếp hàng khởi động máy chủ dựng phim..."
          : "Đang kiểm tra lịch tự động 24/24 & hàng chờ ý tưởng...",
      stages,
    };
  }

  stages[0].status = "done";
  const steps = produceJob.steps || [];
  const currentStep = steps.find((s) => s.status === "in_progress");
  const doneNames = steps.filter((s) => s.status === "completed").map((s) => s.name || "");

  const hasDone = (re) => doneNames.some((n) => re.test(n));
  const isCurr = (re) => Boolean(currentStep && re.test(currentStep.name || ""));

  if (hasDone(/Install Node|Install system/i)) {
    stages[1].status = "done";
  } else {
    stages[1].status = "current";
    return { pct: 26, headline: "Đang chuẩn bị máy chủ dựng hoạt hình Full HD...", stages };
  }

  if (hasDone(/VieNeu|voice|sound/i)) {
    stages[2].status = "done";
  } else if (isCurr(/VieNeu|voice|sound/i)) {
    stages[2].status = "current";
    return { pct: 40, headline: "Đang nạp bộ giọng đọc Ngọc Huyền 48kHz & thư viện âm thanh...", stages };
  } else {
    stages[2].status = "done";
  }

  if (hasDone(/Autonomous YouTube Shorts Agent/i)) {
    stages[3].status = "done";
    stages[4].status = "current";
    return { pct: 88, headline: "Đã dựng xong & kiểm định! Đang lưu lịch sử kênh...", stages };
  }

  stages[3].status = "current";
  const elapsedMin = Math.max(1, Math.floor((Date.now() - new Date(activeRun.run_started_at || activeRun.created_at).getTime()) / 60000));
  const pct = Math.min(82, 46 + Math.floor(elapsedMin * 0.9));
  return {
    pct,
    headline: "Đang sáng tác kịch bản, đọc giọng Ngọc Huyền, dựng hoạt hình 1080p & hẹn giờ YouTube...",
    stages,
  };
}

function describeRunVN(run, isEngagement = false) {
  const started = new Date(run.run_started_at || run.created_at).getTime();
  const updated = new Date(run.updated_at || Date.now()).getTime();
  const durMs = Math.max(0, updated - started);
  const triggerText = run.event === "workflow_dispatch" ? "Bấm chạy từ Web Studio" : "Tự động 24/24";

  if (isEngagement) {
    if (run.status !== "completed") {
      return {
        icon: "busy",
        symbol: "…",
        title: "Đang kiểm tra video mới công khai để tự bình luận",
        sub: `${triggerText} · Bắt đầu lúc ${formatDateTimeVN(run.created_at)}`,
      };
    }
    return {
      icon: run.conclusion === "success" ? "ok" : "fail",
      symbol: run.conclusion === "success" ? "✓" : "!",
      title:
        run.conclusion === "success"
          ? "Đã kiểm tra & xử lý bình luận kéo tương tác"
          : "Kiểm tra bình luận gặp sự cố tạm thời",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · ${formatDurationVN(durMs)}`,
    };
  }

  if (run.status === "in_progress" || run.status === "queued" || run.status === "waiting") {
    return {
      icon: "busy",
      symbol: "▶",
      title: "Đang sản xuất video & hẹn lịch YouTube...",
      sub: `${triggerText} · Bắt đầu lúc ${formatDateTimeVN(run.created_at)} · Đã chạy ${formatDurationVN(Date.now() - started)}`,
    };
  }

  if (run.conclusion === "cancelled") {
    return {
      icon: "muted",
      symbol: "■",
      title: "Đã dừng theo yêu cầu",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · Dừng sau ${formatDurationVN(durMs)}`,
    };
  }

  if (run.conclusion === "failure") {
    return {
      icon: "fail",
      symbol: "!",
      title: "Lượt sản xuất gặp lỗi — máy sẽ tự thử lại ở lượt 24/24 kế tiếp",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · Sau ${formatDurationVN(durMs)}`,
    };
  }

  // Completed with success: differentiate fast 24/24 guard sleep (< 90s) vs actual full video render
  if (run.event === "schedule" && durMs < 90_000) {
    return {
      icon: "muted",
      symbol: "✓",
      title: "Kiểm tra định kỳ 24/24: Hôm nay đã đủ video, chờ lượt kế tiếp",
      sub: `Tự động 24/24 · ${formatDateTimeVN(run.created_at)} · Mất ${formatDurationVN(durMs)}`,
    };
  }

  if (durMs < 180_000) {
    return {
      icon: "ok",
      symbol: "✓",
      title: "Hoàn tất lệnh nhanh (hủy lịch hoặc viết thử kịch bản)",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · Mất ${formatDurationVN(durMs)}`,
    };
  }

  return {
    icon: "ok",
    symbol: "✓",
    title: "Đã dựng xong phim Full HD 1080p & hẹn giờ lên sóng YouTube",
    sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · Mất ${formatDurationVN(durMs)}`,
  };
}

// ---------- Connection Guard ----------
function requireConnected(actionLabel = "dùng tính năng này") {
  if (state.connected && state.token) return true;
  showToast(`Kết nối Mã Kết Nối 1 lần duy nhất (15 giây) để ${actionLabel}.`);
  openModal("modalConnect");
  return false;
}

// ---------- Modals ----------
function openModal(id) {
  $(id)?.classList.remove("hidden");
}

function closeModal(id) {
  $(id)?.classList.add("hidden");
}

// ---------- Rendering UI ----------
function renderConnectionUI() {
  const chip = $("btnConnectionStatus");
  const label = $("connectionLabel");
  const banner = $("connectBanner");
  const phoneBtn = $("btnPhoneLink");
  const disconnectBtn = $("btnDisconnect");

  chip.classList.remove("is-live", "is-busy", "is-offline");
  const dot = chip.querySelector(".dot");
  dot.classList.remove("pulse");

  if (!state.connected) {
    chip.classList.add("is-offline");
    label.textContent = "Chưa kết nối";
    banner.classList.remove("hidden");
    phoneBtn.style.display = "none";
    disconnectBtn.style.display = "none";
    $("syncStatusText").textContent = "Đang hiển thị dữ liệu kênh gần nhất";
    return;
  }

  banner.classList.add("hidden");
  phoneBtn.style.display = "inline-flex";
  disconnectBtn.style.display = "inline-flex";

  if (state.activeRun) {
    chip.classList.add("is-busy");
    dot.classList.add("pulse");
    label.textContent = "Đang dựng phim...";
  } else if (state.config.enabled) {
    chip.classList.add("is-live");
    dot.classList.add("pulse");
    label.textContent = "Đã kết nối · 24/24";
  } else {
    chip.classList.add("is-offline");
    label.textContent = "Đã kết nối · Đang dừng";
  }

  $("syncStatusText").textContent = state.syncedAt
    ? `Đồng bộ trực tiếp lúc ${formatDateTimeVN(state.syncedAt)}`
    : "Đang đồng bộ...";
}

function renderMasterStrip() {
  const enabled = state.config.enabled !== false;
  $("toggleMasterAuto").checked = enabled;
  $("masterAutoLabel").textContent = enabled ? "Đang bật 24/24" : "Đang tạm dừng";
  $("masterAutoSub").textContent = enabled
    ? "Tự kiểm tra mỗi 4 tiếng · Tự làm lại khi lỗi"
    : "Bật lại bất cứ lúc nào để tiếp tục tự chạy";

  const vpd = Number(state.config.videosPerDay) || 1;
  $("cadenceValue").textContent = `${vpd} video / ngày`;
  $("cadenceSub").textContent =
    state.config.renderProfile === "ultra_1080p"
      ? "Full HD 1080p Gốc · Giọng Ngọc Huyền"
      : "Full HD 1080p Nhanh · Giọng Ngọc Huyền";

  const entries = state.history.entries || [];
  const scheduled = entries.filter(isVideoScheduled);
  $("videoCountValue").textContent = `${entries.length} video`;
  $("videoCountSub").textContent =
    scheduled.length > 0
      ? `${scheduled.length} đang hẹn giờ lên sóng`
      : "Tất cả đã công khai";

  const pendingQueue = (state.config.queue || []).filter((q) => q.status === "pending").length;
  $("badgeQueueCount").textContent = String(pendingQueue);
  $("badgeVideoCount").textContent = String(entries.length);
  $("badgeRunCount").textContent = String(state.autopilotRuns.length);
}

function renderLiveProgress() {
  const box = $("liveProgressBox");
  if (!state.activeRun) {
    box.classList.add("hidden");
    return;
  }
  box.classList.remove("hidden");
  const info = mapActiveProgress(state.activeRun, state.activeJobs);
  $("liveRunHeadline").textContent = info.headline;
  $("liveProgressFill").style.width = `${info.pct}%`;

  const startedMs = new Date(state.activeRun.run_started_at || state.activeRun.created_at).getTime();
  $("liveRunElapsed").textContent = `Đã chạy ${formatDurationVN(Math.max(0, Date.now() - startedMs))}`;

  $("liveStepList").innerHTML = info.stages
    .map((st) => {
      const prefix = st.status === "done" ? "✓ " : st.status === "current" ? "● " : "";
      return `<span class="step-pill ${st.status}">${prefix}${escapeHtml(st.label)}</span>`;
    })
    .join("");
}

function renderHeartbeatGrid() {
  const { nextHour, diffSec } = nextHeartbeatInfo();
  $("nextHeartbeatTimer").textContent =
    state.config.enabled !== false ? formatHMS(diffSec) : "Đang dừng";
  $("nextHeartbeatSub").textContent =
    state.config.enabled !== false
      ? `Lượt kế tiếp lúc ${String(nextHour).padStart(2, "0")}:00 giờ VN`
      : "Bật công tắc 24/24 để chạy tự động";

  $("heartbeatHoursGrid").innerHTML = HEARTBEAT_HOURS_VN.map((h) => {
    const isNext = state.config.enabled !== false && h === nextHour;
    return `
      <div class="hour-box ${isNext ? "next" : ""}">
        <span class="tabular">${String(h).padStart(2, "0")}:00</span>
        <small>${isNext ? "Kế tiếp" : "Giờ VN"}</small>
      </div>
    `;
  }).join("");
}

function renderSpotlight() {
  const wrap = $("spotlightCard");
  const entries = [...(state.history.entries || [])];
  const upcoming = entries
    .filter(isVideoScheduled)
    .sort((a, b) => new Date(a.scheduledAtUTC) - new Date(b.scheduledAtUTC))[0];

  const featured = upcoming || entries[entries.length - 1];
  if (!featured) {
    wrap.innerHTML = `
      <div class="spotlight-body">
        <div class="spotlight-kicker">Sẵn sàng lên sóng</div>
        <h3 class="spotlight-title">Chưa có video nào trong lịch</h3>
        <p class="card-desc">Bấm nút "Bắt đầu làm & hẹn lịch YouTube ngay" bên cạnh để máy tạo tập đầu tiên.</p>
      </div>
    `;
    return;
  }

  const isSched = isVideoScheduled(featured);
  const thumbUrl = !isSched && featured.videoId
    ? `https://i.ytimg.com/vi/${encodeURIComponent(featured.videoId)}/hqdefault.jpg`
    : "";
  const g = genreInfo(featured.genre);

  wrap.innerHTML = `
    ${
      isSched
        ? `
          <div class="scheduled-poster">
            <div class="scheduled-poster-eyebrow">ĐÃ TẢI LÊN YOUTUBE · CHỜ CÔNG KHAI</div>
            <div class="scheduled-poster-time tabular">${escapeHtml(formatDateTimeVN(featured.scheduledAtUTC))}</div>
            <div class="scheduled-poster-sub">Full HD 1080p · Giọng Ngọc Huyền 48kHz · ${escapeHtml(g.short)}</div>
          </div>
        `
        : thumbUrl
          ? `<img class="spotlight-thumb" src="${thumbUrl}" alt="${escapeHtml(featured.title)}" loading="lazy" onerror="this.style.display='none'" />`
          : ""
    }
    <div class="spotlight-body">
      <div class="spotlight-kicker">${isSched ? "Sắp lên sóng YouTube" : "Tập mới nhất trên kênh"}</div>
      <h3 class="spotlight-title">${escapeHtml(featured.title)}</h3>
      <div class="spotlight-countdown tabular">
        ${
          isSched
            ? `${formatRelativeCountdown(featured.scheduledAtUTC)} (${formatDateTimeVN(featured.scheduledAtUTC)})`
            : `Đã công khai · ${formatDateTimeVN(featured.scheduledAtUTC || featured.createdAt)}`
        }
      </div>
      <div class="btn-row">
        <span class="badge badge-neutral">${escapeHtml(g.short)}</span>
        ${
          featured.videoId
            ? `<a class="btn btn-secondary btn-sm" href="https://youtu.be/${encodeURIComponent(featured.videoId)}" target="_blank" rel="noopener noreferrer">Xem YouTube</a>`
            : ""
        }
        ${
          featured.videoId
            ? `<a class="btn btn-ghost btn-sm" href="https://studio.youtube.com/video/${encodeURIComponent(featured.videoId)}/edit" target="_blank" rel="noopener noreferrer">YouTube Studio</a>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderQuickCreateControls() {
  $("ideaSuggestions").innerHTML = IDEA_SUGGESTIONS.map(
    (item, idx) =>
      `<button type="button" class="suggestion-chip" data-suggest-idx="${idx}">${escapeHtml(item.text)}</button>`,
  ).join("");

  $("quickGenreGrid").innerHTML = GENRES.map((g) => {
    const sel = state.quickGenre === g.id ? "selected" : "";
    return `<button type="button" class="genre-pill ${sel}" data-quick-genre="${g.id}" title="${escapeHtml(g.desc)}">${escapeHtml(g.short)}</button>`;
  }).join("");

  $("selectRenderProfile").value = state.config.renderProfile || "balanced_1080p";
}

function renderScheduleForm() {
  const cfg = state.draftConfig;
  $("cfgEnabled").checked = cfg.enabled !== false;
  $("cfgRenderProfile").value = cfg.renderProfile || "balanced_1080p";
  $("cfgAutoRetry").checked = cfg.autoRetryOnFail !== false;
  $("cfgAutoComment").checked = cfg.autoCommentAfterPublish !== false;

  document.querySelectorAll("#videosPerDayGroup .radio-card").forEach((btn) => {
    const v = Number(btn.dataset.vpd);
    btn.classList.toggle("selected", v === (Number(cfg.videosPerDay) || 1));
  });

  const slots = Array.isArray(cfg.publishSlotsVN) ? cfg.publishSlotsVN : ["19:00"];
  $("cfgSlotList").innerHTML = slots
    .map(
      (s, i) => `
      <span class="slot-tag tabular">
        ${escapeHtml(s)} VN
        ${slots.length > 1 ? `<button type="button" class="slot-remove" data-remove-slot="${i}" title="Xóa khung giờ">×</button>` : ""}
      </span>
    `,
    )
    .join("");

  const enabledGenres = new Set(cfg.preferredGenres || []);
  $("cfgGenreGrid").innerHTML = GENRES.filter((g) => g.id !== "auto")
    .map((g) => {
      const on = enabledGenres.has(g.id);
      return `<button type="button" class="genre-pill ${on ? "teal-selected" : ""}" data-cfg-genre="${g.id}">${on ? "✓ " : ""}${escapeHtml(g.short)}</button>`;
    })
    .join("");

  // Populate Queue genre selector once
  const qSel = $("queueGenreSelect");
  if (!qSel.options.length) {
    qSel.innerHTML = GENRES.map((g) => `<option value="${g.id}">${escapeHtml(g.label)}</option>`).join("");
  }
}

function renderQueue() {
  const list = $("queueList");
  const items = state.config.queue || [];
  if (items.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Hàng chờ đang trống</strong>
        <span>Khi hàng chờ trống, máy 24/24 sẽ tự sáng tác ý tưởng mới hoàn toàn mỗi ngày. Bạn cũng có thể thêm sẵn ý tưởng ở trên bất cứ lúc nào.</span>
      </div>
    `;
    return;
  }

  const sorted = [...items].sort((a, b) => {
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
    if (a.priority !== b.priority) return a.priority === "now" ? -1 : 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  list.innerHTML = sorted
    .map((item) => {
      const g = genreInfo(item.genre || "auto");
      const isDone = item.status === "done";
      return `
        <div class="queue-item ${isDone ? "is-done" : ""}">
          <div style="min-width: 0; flex: 1">
            <div class="queue-topic">${escapeHtml(item.topic)}</div>
            <div class="queue-meta">
              <span class="badge ${isDone ? "badge-teal" : item.priority === "now" ? "badge-accent" : "badge-neutral"}">
                ${isDone ? "Đã làm xong" : item.priority === "now" ? "Ưu tiên làm gần nhất" : "Đang chờ lượt"}
              </span>
              <span>${escapeHtml(g.short)}</span>
              ${item.videoId ? `<a href="https://youtu.be/${encodeURIComponent(item.videoId)}" target="_blank" rel="noopener noreferrer" style="color: var(--teal); font-weight: 600">Xem trên YouTube →</a>` : ""}
            </div>
          </div>
          <div class="btn-row" style="flex-shrink: 0">
            ${
              !isDone
                ? `<button type="button" class="btn btn-secondary btn-sm" data-queue-run="${escapeHtml(item.id)}">Làm ngay</button>`
                : ""
            }
            <button type="button" class="btn btn-ghost btn-sm" data-queue-del="${escapeHtml(item.id)}" title="Xóa khỏi hàng chờ">Xóa</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderVideos() {
  const grid = $("videoGrid");
  const all = [...(state.history.entries || [])].reverse();
  const filtered = all.filter((e) => {
    if (state.videoFilter === "scheduled") return isVideoScheduled(e);
    if (state.videoFilter === "published") return !isVideoScheduled(e);
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1">
        <strong>Chưa có video nào trong mục này</strong>
        <span>Các video do máy tự động dựng và hẹn giờ sẽ xuất hiện ngay tại đây.</span>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((entry) => {
      const scheduled = isVideoScheduled(entry);
      const g = genreInfo(entry.genre);
      const thumbUrl = !scheduled && entry.videoId
        ? `https://i.ytimg.com/vi/${encodeURIComponent(entry.videoId)}/hqdefault.jpg`
        : "";
      return `
        <article class="video-card">
          <div class="video-thumb-wrap">
            ${
              scheduled
                ? `
                  <div class="scheduled-poster">
                    <div class="scheduled-poster-eyebrow">SẮP LÊN SÓNG YOUTUBE</div>
                    <div class="scheduled-poster-time tabular">${escapeHtml(formatDateTimeVN(entry.scheduledAtUTC))}</div>
                    <div class="scheduled-poster-sub">Ảnh bìa sẽ tự hiện khi video công khai</div>
                  </div>
                `
                : thumbUrl
                  ? `<img class="video-thumb" src="${thumbUrl}" alt="${escapeHtml(entry.title)}" loading="lazy" onerror="this.style.opacity='0'" />`
                  : ""
            }
            <div class="video-thumb-overlay">
              <span class="video-pill ${scheduled ? "scheduled" : "published"}">
                ${scheduled ? `Hẹn giờ · ${formatDateTimeVN(entry.scheduledAtUTC)}` : "Đã công khai"}
              </span>
              <span class="video-pill">${escapeHtml(g.short)}</span>
            </div>
          </div>
          <div class="video-body">
            <h3 class="video-title">${escapeHtml(entry.title)}</h3>
            <div class="video-meta">
              <span>Tạo lúc: ${formatDateTimeVN(entry.createdAt)}</span>
              <span>•</span>
              <span>${entry.commentPosted ? "Đã tự bình luận tương tác" : scheduled ? "Sẽ tự bình luận sau khi công khai" : "Chờ tự bình luận"}</span>
            </div>
            <div class="video-actions">
              ${
                entry.videoId
                  ? `<a class="btn btn-secondary btn-sm" href="https://youtu.be/${encodeURIComponent(entry.videoId)}" target="_blank" rel="noopener noreferrer">Xem YouTube</a>`
                  : ""
              }
              ${
                entry.videoId
                  ? `<a class="btn btn-ghost btn-sm" href="https://studio.youtube.com/video/${encodeURIComponent(entry.videoId)}/edit" target="_blank" rel="noopener noreferrer">Studio</a>`
                  : ""
              }
              ${
                entry.storyPath
                  ? `<button type="button" class="btn btn-ghost btn-sm" data-read-script="${escapeHtml(entry.storyPath)}" data-script-title="${escapeHtml(entry.title)}">Đọc kịch bản</button>`
                  : ""
              }
              ${
                scheduled && entry.videoId
                  ? `<button type="button" class="btn btn-danger-soft btn-sm" data-cancel-video="${escapeHtml(entry.videoId)}" data-cancel-title="${escapeHtml(entry.title)}">Hủy lịch</button>`
                  : ""
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderActivity() {
  const list = $("runList");
  if (!state.connected) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Kết nối 1 lần để xem nhật ký máy chạy trực tiếp</strong>
        <span>Sau khi kết nối, bạn sẽ thấy mọi lượt dựng phim, tiến độ theo từng phút và nút Dừng / Chạy lại ngay tại đây.</span>
        <div style="margin-top: 14px">
          <button type="button" class="btn btn-primary btn-sm" id="btnActivityConnect">Kết nối ngay (15 giây)</button>
        </div>
      </div>
    `;
    $("btnActivityConnect")?.addEventListener("click", () => openModal("modalConnect"));
    return;
  }

  const combined = [
    ...state.autopilotRuns.map((r) => ({ ...r, _isEngage: false })),
    ...state.engageRuns.slice(0, 4).map((r) => ({ ...r, _isEngage: true })),
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  if (combined.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <strong>Chưa ghi nhận lượt chạy nào</strong>
        <span>Khi máy tự chạy 24/24 hoặc bạn bấm Tạo video ngay, nhật ký sẽ hiện ở đây.</span>
      </div>
    `;
    return;
  }

  list.innerHTML = combined
    .map((run) => {
      const info = describeRunVN(run, run._isEngage);
      const isRunning = run.status === "in_progress" || run.status === "queued" || run.status === "waiting";
      const isFailed = run.status === "completed" && run.conclusion === "failure";
      return `
        <div class="run-row">
          <div class="run-left">
            <div class="run-icon ${info.icon}">${info.symbol}</div>
            <div style="min-width: 0">
              <div class="run-title">${escapeHtml(info.title)}</div>
              <div class="run-sub">${escapeHtml(info.sub)}</div>
            </div>
          </div>
          <div class="btn-row">
            ${
              isRunning
                ? `<button type="button" class="btn btn-danger-soft btn-sm" data-stop-run="${run.id}">Dừng</button>`
                : ""
            }
            ${
              isFailed
                ? `<button type="button" class="btn btn-primary btn-sm" data-rerun-id="${run.id}">Chạy lại</button>`
                : ""
            }
            <a class="btn btn-ghost btn-sm" href="${escapeHtml(run.html_url)}" target="_blank" rel="noopener noreferrer">Chi tiết</a>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderConnectionUI();
  renderMasterStrip();
  renderLiveProgress();
  renderHeartbeatGrid();
  renderSpotlight();
  renderQuickCreateControls();
  renderScheduleForm();
  renderQueue();
  renderVideos();
  renderActivity();
}

// ---------- Data Sync & Auto-Polling ----------
async function syncFromServer({ silent = false } = {}) {
  if (!state.token || state.syncing) return;
  state.syncing = true;
  const refreshBtn = $("btnRefresh");
  if (refreshBtn) refreshBtn.disabled = true;

  try {
    const live = await fetchLiveState(state.token);
    state.connected = true;
    state.config = live.config;
    state.draftConfig = structuredClone(live.config);
    state.configSha = live.configSha;
    state.history = live.history;
    state.autopilotRuns = live.autopilotRuns;
    state.engageRuns = live.engageRuns;
    state.activeRun = live.activeRun;
    state.activeJobs = live.activeJobs;
    state.workflowState = live.workflowState;
    state.syncedAt = live.syncedAt;
    renderAll();
    scheduleNextPoll();
    if (!silent) showToast("Đã cập nhật dữ liệu trực tiếp mới nhất.", "ok");
  } catch (err) {
    if (err.status === 401) {
      state.connected = false;
      renderAll();
    }
    if (!silent) showToast(err.message || "Không thể đồng bộ dữ liệu.", "err");
  } finally {
    state.syncing = false;
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

function scheduleNextPoll() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  if (!state.connected || !state.token) return;
  const intervalMs = state.activeRun ? 15_000 : 45_000;
  state.pollTimer = setTimeout(() => {
    if (document.visibilityState === "visible") {
      syncFromServer({ silent: true });
    } else {
      scheduleNextPoll();
    }
  }, intervalMs);
}

// ---------- Actions ----------
async function handleConnectToken(token) {
  const clean = String(token || "").trim();
  if (!clean) {
    showToast("Vui lòng dán Mã Kết Nối vào ô trống.", "err");
    return;
  }
  const btn = $("btnVerifyToken");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Đang kiểm tra...";
  }
  try {
    const info = await verifyConnection(clean);
    if (!info.canPush) {
      throw new Error("Mã này chỉ có quyền xem, chưa có quyền điều khiển. Hãy tạo lại và giữ nguyên 2 dấu tích mặc định.");
    }
    state.token = clean;
    saveToken(clean);
    state.connected = true;
    closeModal("modalConnect");
    $("inputAccessToken").value = "";
    showToast("Kết nối thành công! Toàn bộ nút điều khiển đã hoạt động.", "ok");
    await syncFromServer({ silent: true });
  } catch (err) {
    showToast(err.message || "Mã kết nối chưa đúng.", "err");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Kết nối & kích hoạt ngay";
    }
  }
}

async function persistConfig(nextCfg, successMsg) {
  if (!requireConnected("lưu cài đặt tự động")) return false;
  try {
    const saved = await saveStudioConfig(state.token, nextCfg, state.configSha);
    state.config = saved.config;
    state.draftConfig = structuredClone(saved.config);
    state.configSha = saved.sha;
    if (nextCfg.enabled && state.workflowState !== "active") {
      await enableAutopilotWorkflow(state.token).catch(() => {});
      state.workflowState = "active";
    }
    renderAll();
    showToast(successMsg, "ok");
    return true;
  } catch (err) {
    showToast(err.message || "Không lưu được cấu hình.", "err");
    await syncFromServer({ silent: true });
    return false;
  }
}

async function triggerProduce({ topic, genre, slot, renderProfile, dryRun }) {
  if (!requireConnected("ra lệnh làm video ngay")) return;
  const btn = dryRun ? $("btnDryRunNow") : $("btnProduceNow");
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Đang gửi lệnh lên máy chủ...";
  try {
    await dispatchProduce(state.token, { topic, genre, slot, renderProfile, dryRun });
    showToast(
      dryRun
        ? "Đã gửi lệnh viết thử kịch bản! Theo dõi tiến độ ngay trên màn hình."
        : "Đã ra lệnh làm phim Full HD & hẹn lịch YouTube! Máy sẽ khởi động sau vài giây.",
      "ok",
    );
    setTimeout(() => syncFromServer({ silent: true }), 4000);
    setTimeout(() => syncFromServer({ silent: true }), 12000);
  } catch (err) {
    showToast(err.message || "Không gửi được lệnh.", "err");
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

async function openScriptViewer(storyPath, fallbackTitle) {
  if (!requireConnected("đọc kịch bản chi tiết")) return;
  $("scriptModalTitle").textContent = fallbackTitle || "Kịch bản tập phim";
  $("scriptModalSub").textContent = "Đang tải kịch bản từ kho lưu trữ...";
  $("scriptModalBody").innerHTML = `<div class="empty-state">Đang tải lời thoại...</div>`;
  openModal("modalScript");
  try {
    const story = await fetchStoryScript(state.token, storyPath);
    const shots = Array.isArray(story.shots) ? story.shots : [];
    const totalWords = shots.reduce((sum, s) => sum + String(s.say || "").trim().split(/\s+/).filter(Boolean).length, 0);
    $("scriptModalTitle").textContent = story.title || fallbackTitle;
    $("scriptModalSub").textContent = `${shots.length} cảnh · ${totalWords} từ · Giọng đọc ${story.voice || "Ngọc Huyền"}`;
    $("scriptModalBody").innerHTML = shots
      .map(
        (s, idx) => `
        <div class="script-shot">
          <div class="script-shot-head">
            <span>Cảnh ${idx + 1}</span>
            <span>${escapeHtml(s.location || "")}</span>
          </div>
          <p class="script-shot-say">${escapeHtml(s.say || "")}</p>
        </div>
      `,
      )
      .join("");
  } catch (err) {
    $("scriptModalBody").innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

// ---------- Event Listeners ----------
function bindEvents() {
  $("linkCreateToken").href = getTokenCreationUrl();

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      state.activeTab = target;
      document.querySelectorAll(".tab-btn").forEach((b) => {
        const active = b.dataset.tab === target;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${target}`);
      });
    });
  });

  // Modals close
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((bg) => {
    bg.addEventListener("click", (e) => {
      if (e.target === bg) bg.classList.add("hidden");
    });
  });

  // Connection triggers
  $("btnBannerConnect").addEventListener("click", () => openModal("modalConnect"));
  $("btnConnectionStatus").addEventListener("click", () => openModal("modalConnect"));
  $("btnManageConn").addEventListener("click", () => openModal("modalConnect"));

  $("formConnectToken").addEventListener("submit", (e) => {
    e.preventDefault();
    handleConnectToken($("inputAccessToken").value);
  });

  $("btnDisconnect").addEventListener("click", () => {
    saveToken("");
    state.token = "";
    state.connected = false;
    state.activeRun = null;
    state.activeJobs = [];
    if (state.pollTimer) clearTimeout(state.pollTimer);
    closeModal("modalConnect");
    renderAll();
    showToast("Đã gỡ Mã Kết Nối khỏi thiết bị này.");
  });

  // Refresh
  $("btnRefresh").addEventListener("click", () => {
    if (!requireConnected("đồng bộ dữ liệu trực tiếp")) return;
    syncFromServer();
  });
  $("btnRefreshActivity").addEventListener("click", () => {
    if (!requireConnected("cập nhật nhật ký máy chạy")) return;
    syncFromServer();
  });

  // Master 24/24 quick switch
  $("toggleMasterAuto").addEventListener("change", async (e) => {
    const desired = e.target.checked;
    if (!requireConnected(desired ? "bật chế độ 24/24" : "tạm dừng chế độ 24/24")) {
      e.target.checked = !desired;
      return;
    }
    const ok = await persistConfig(
      { ...state.config, enabled: desired },
      desired
        ? "Đã BẬT chế độ tự động 24/24! Máy sẽ tự sản xuất & hẹn giờ không nghỉ."
        : "Đã TẠM DỪNG chế độ tự động 24/24. Bạn vẫn có thể bấm tạo video thủ công bất cứ lúc nào.",
    );
    if (!ok) e.target.checked = state.config.enabled !== false;
  });

  // Stop active run
  $("btnStopActiveRun").addEventListener("click", async () => {
    if (!state.activeRun || !requireConnected("dừng lượt đang chạy")) return;
    try {
      await cancelWorkflowRun(state.token, state.activeRun.id);
      showToast("Đã gửi lệnh dừng lượt đang chạy.", "ok");
      setTimeout(() => syncFromServer({ silent: true }), 3000);
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  // Quick Produce Form
  $("ideaSuggestions").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-suggest-idx]");
    if (!chip) return;
    const item = IDEA_SUGGESTIONS[Number(chip.dataset.suggestIdx)];
    if (!item) return;
    $("inputTopic").value = item.text;
    state.quickGenre = item.genre;
    renderQuickCreateControls();
  });

  $("quickGenreGrid").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-quick-genre]");
    if (!pill) return;
    state.quickGenre = pill.dataset.quickGenre;
    renderQuickCreateControls();
  });

  $("selectSlot").addEventListener("change", (e) => {
    $("customSlotWrap").style.display = e.target.value === "custom" ? "flex" : "none";
  });

  const getQuickSlot = () => {
    const sel = $("selectSlot").value;
    if (sel !== "custom") return sel;
    const custom = $("inputCustomSlot").value.trim();
    if (!/^\d{1,2}:\d{2}$/.test(custom)) {
      showToast("Vui lòng nhập giờ đúng định dạng, ví dụ 19:30 hoặc 21:00.", "err");
      return null;
    }
    return custom;
  };

  $("formProduceNow").addEventListener("submit", (e) => {
    e.preventDefault();
    const slot = getQuickSlot();
    if (!slot) return;
    triggerProduce({
      topic: $("inputTopic").value.trim(),
      genre: state.quickGenre,
      slot,
      renderProfile: $("selectRenderProfile").value,
      dryRun: false,
    });
  });

  $("btnDryRunNow").addEventListener("click", () => {
    const slot = getQuickSlot();
    if (!slot) return;
    triggerProduce({
      topic: $("inputTopic").value.trim(),
      genre: state.quickGenre,
      slot,
      renderProfile: $("selectRenderProfile").value,
      dryRun: true,
    });
  });

  // Trigger engagement comments manually
  $("btnTriggerComments").addEventListener("click", async () => {
    if (!requireConnected("kiểm tra bình luận tương tác")) return;
    try {
      await dispatchAutoComments(state.token);
      showToast("Đã gửi lệnh kiểm tra & tự đăng bình luận cho các video mới công khai!", "ok");
      setTimeout(() => syncFromServer({ silent: true }), 4000);
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  // Schedule Config Form Controls
  $("cfgEnabled").addEventListener("change", (e) => {
    state.draftConfig.enabled = e.target.checked;
  });
  $("cfgRenderProfile").addEventListener("change", (e) => {
    state.draftConfig.renderProfile = e.target.value;
  });
  $("cfgAutoRetry").addEventListener("change", (e) => {
    state.draftConfig.autoRetryOnFail = e.target.checked;
  });
  $("cfgAutoComment").addEventListener("change", (e) => {
    state.draftConfig.autoCommentAfterPublish = e.target.checked;
  });

  $("videosPerDayGroup").addEventListener("click", (e) => {
    const card = e.target.closest("[data-vpd]");
    if (!card) return;
    state.draftConfig.videosPerDay = Number(card.dataset.vpd) || 1;
    renderScheduleForm();
  });

  $("cfgSlotList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-slot]");
    if (!btn) return;
    const idx = Number(btn.dataset.removeSlot);
    if ((state.draftConfig.publishSlotsVN || []).length <= 1) return;
    state.draftConfig.publishSlotsVN.splice(idx, 1);
    renderScheduleForm();
  });

  $("btnAddSlot").addEventListener("click", () => {
    const val = $("inputAddSlot").value.trim();
    if (!/^\d{2}:\d{2}$/.test(val)) {
      showToast("Chọn khung giờ hợp lệ trước khi thêm.", "err");
      return;
    }
    const slots = state.draftConfig.publishSlotsVN || [];
    if (slots.includes(val)) {
      showToast(`Khung giờ ${val} đã có trong danh sách.`);
      return;
    }
    slots.push(val);
    slots.sort();
    state.draftConfig.publishSlotsVN = slots;
    renderScheduleForm();
  });

  $("cfgGenreGrid").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-cfg-genre]");
    if (!pill) return;
    const id = pill.dataset.cfgGenre;
    const set = new Set(state.draftConfig.preferredGenres || []);
    if (set.has(id)) {
      if (set.size <= 1) {
        showToast("Cần bật ít nhất 1 chủ đề để máy có thể xoay vòng.");
        return;
      }
      set.delete(id);
    } else {
      set.add(id);
    }
    state.draftConfig.preferredGenres = [...set];
    renderScheduleForm();
  });

  $("btnSaveConfig").addEventListener("click", async () => {
    const btn = $("btnSaveConfig");
    btn.disabled = true;
    btn.textContent = "Đang lưu cài đặt...";
    await persistConfig(
      { ...state.config, ...state.draftConfig, queue: state.config.queue || [] },
      "Đã lưu cài đặt tự động 24/24! Máy chủ sẽ tự áp dụng ngay từ lượt kế tiếp.",
    );
    btn.disabled = false;
    btn.textContent = "Lưu cài đặt tự động 24/24";
  });

  // Queue Form
  $("formAddQueue").addEventListener("submit", async (e) => {
    e.preventDefault();
    const topic = $("queueTopicInput").value.trim();
    if (!topic) return;
    if (!requireConnected("thêm ý tưởng vào hàng chờ")) return;
    const nextItem = {
      id: `q-${Date.now()}`,
      topic,
      genre: $("queueGenreSelect").value || "auto",
      slot: "auto",
      priority: $("queuePrioritySelect").value || "normal",
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    const nextQueue = [...(state.config.queue || []), nextItem];
    const ok = await persistConfig(
      { ...state.config, queue: nextQueue },
      "Đã thêm ý tưởng vào hàng chờ tự động!",
    );
    if (ok) $("queueTopicInput").value = "";
  });

  $("queueList").addEventListener("click", async (e) => {
    const delBtn = e.target.closest("[data-queue-del]");
    if (delBtn) {
      const id = delBtn.dataset.queueDel;
      const nextQueue = (state.config.queue || []).filter((q) => q.id !== id);
      await persistConfig({ ...state.config, queue: nextQueue }, "Đã xóa ý tưởng khỏi hàng chờ.");
      return;
    }
    const runBtn = e.target.closest("[data-queue-run]");
    if (runBtn) {
      const id = runBtn.dataset.queueRun;
      const item = (state.config.queue || []).find((q) => q.id === id);
      if (!item) return;
      await triggerProduce({
        topic: item.topic,
        genre: item.genre || "auto",
        slot: item.slot || "auto",
        renderProfile: state.config.renderProfile || "balanced_1080p",
        dryRun: false,
      });
    }
  });

  // Video Library Filter & Actions
  document.querySelectorAll("[data-vfilter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.videoFilter = btn.dataset.vfilter;
      document.querySelectorAll("[data-vfilter]").forEach((b) =>
        b.classList.toggle("selected", b.dataset.vfilter === state.videoFilter),
      );
      renderVideos();
    });
  });

  $("videoGrid").addEventListener("click", (e) => {
    const readBtn = e.target.closest("[data-read-script]");
    if (readBtn) {
      openScriptViewer(readBtn.dataset.readScript, readBtn.dataset.scriptTitle);
      return;
    }
    const cancelBtn = e.target.closest("[data-cancel-video]");
    if (cancelBtn) {
      if (!requireConnected("hủy lịch video trên YouTube")) return;
      const videoId = cancelBtn.dataset.cancelVideo;
      const title = cancelBtn.dataset.cancelTitle;
      $("confirmTitle").textContent = "Hủy lịch video đang hẹn giờ?";
      $("confirmBody").textContent = `Video "${title}" sẽ bị xóa khỏi hàng hẹn giờ YouTube trong khoảng 45 giây.`;
      state.pendingConfirmAction = async () => {
        closeModal("modalConfirm");
        try {
          await dispatchCancelVideo(state.token, videoId);
          showToast("Đã gửi lệnh hủy lịch video! Kho kênh sẽ tự cập nhật sau ~45 giây.", "ok");
          setTimeout(() => syncFromServer({ silent: true }), 5000);
        } catch (err) {
          showToast(err.message, "err");
        }
      };
      openModal("modalConfirm");
    }
  });

  $("btnConfirmProceed").addEventListener("click", () => {
    if (typeof state.pendingConfirmAction === "function") {
      const fn = state.pendingConfirmAction;
      state.pendingConfirmAction = null;
      fn();
    }
  });

  // Activity Log Actions
  $("runList").addEventListener("click", async (e) => {
    const stopBtn = e.target.closest("[data-stop-run]");
    if (stopBtn) {
      if (!requireConnected("dừng lượt đang chạy")) return;
      try {
        await cancelWorkflowRun(state.token, stopBtn.dataset.stopRun);
        showToast("Đã gửi lệnh dừng lượt chạy.", "ok");
        setTimeout(() => syncFromServer({ silent: true }), 3000);
      } catch (err) {
        showToast(err.message, "err");
      }
      return;
    }
    const rerunBtn = e.target.closest("[data-rerun-id]");
    if (rerunBtn) {
      if (!requireConnected("chạy lại lượt bị lỗi")) return;
      try {
        await rerunWorkflowRun(state.token, rerunBtn.dataset.rerunId);
        showToast("Đã khởi động chạy lại lượt bị lỗi!", "ok");
        setTimeout(() => syncFromServer({ silent: true }), 4000);
      } catch (err) {
        showToast(err.message, "err");
      }
    }
  });

  // Phone Quick-Link Modal
  $("btnPhoneLink").addEventListener("click", () => openModal("modalPhone"));
  $("btnCopyPhoneLink").addEventListener("click", async () => {
    if (!state.token) return;
    const base = window.location.origin + window.location.pathname;
    const url = `${base}#setup=${encodeURIComponent(state.token)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Đã sao chép đường dẫn mở nhanh! Dán gửi riêng cho chính bạn để mở trên điện thoại.", "ok");
      closeModal("modalPhone");
    } catch {
      showToast("Trình duyệt chặn tự động sao chép, vui lòng thử lại.", "err");
    }
  });
}

// ---------- Boot ----------
async function boot() {
  bindEvents();
  renderAll();

  // Live 1-second timer for heartbeat countdown & active elapsed time
  setInterval(() => {
    renderHeartbeatGrid();
    if (state.activeRun) renderLiveProgress();
  }, 1000);

  // Support 1-tap phone transfer via #setup=<token>, then immediately scrub URL hash
  if (window.location.hash.startsWith("#setup=")) {
    const imported = decodeURIComponent(window.location.hash.slice("#setup=".length)).trim();
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (imported) {
      await handleConnectToken(imported);
      return;
    }
  }

  if (state.token) {
    await syncFromServer({ silent: true });
  }
}

boot();
