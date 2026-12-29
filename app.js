import {
  GENRES,
  IDEA_SUGGESTIONS,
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
import {
  getSavedToken,
  saveToken,
  getTokenCreationUrl,
  fetchPublicState,
  verifyConnection,
  fetchLiveState,
  saveStudioConfig,
  dispatchProduce,
  dispatchCancelVideo,
  dispatchAutoComments,
  dispatchEvolution,
  dispatchCiHealer,
  dispatchGrowthOptimizer,
  cancelWorkflowRun,
  rerunWorkflowRun,
  enableAutopilotWorkflow,
  fetchStoryScript,
} from "./github-bridge.js";

const state = {
  token: getSavedToken(),
  connected: false,
  syncing: false,
  config: structuredClone(INITIAL_CONFIG),
  draft: structuredClone(INITIAL_CONFIG),
  configSha: null,
  history: structuredClone(INITIAL_HISTORY),
  healLog: structuredClone(INITIAL_HEAL_LOG),
  ciHealLog: structuredClone(INITIAL_CI_HEAL_LOG),
  growthLog: structuredClone(INITIAL_GROWTH_LOG),
  brainMemory: structuredClone(INITIAL_BRAIN_MEMORY),
  briefs: structuredClone(INITIAL_EVOLUTION_BRIEFS),
  evolutionLog: structuredClone(INITIAL_EVOLUTION_LOG),
  trends: structuredClone(INITIAL_TRENDS),
  autopilotRuns: [],
  engageRuns: [],
  evoRuns: [],
  activeRun: null,
  activeJobs: [],
  workflowState: "active",
  syncedAt: null,
  activeView: "home",
  quickGenre: "auto",
  videoFilter: "all",
  videoSearch: "",
  pendingConfirm: null,
  pollTimer: null,
};

// 6 lần tự kiểm tra mỗi ngày theo giờ Việt Nam (GMT+7): 00:19, 04:19, 08:19, 12:19, 16:19, 20:19
const CHECK_SLOTS_VN = [
  { h: 0, m: 19 },
  { h: 4, m: 19 },
  { h: 8, m: 19 },
  { h: 12, m: 19 },
  { h: 16, m: 19 },
  { h: 20, m: 19 },
];

const VIEW_TEXT = {
  home: {
    title: "Tổng quan kênh",
    sub: "Theo dõi lịch tự làm video, video sắp đăng và công tắc bật tắt nhanh",
  },
  controls: {
    title: "Bật / Tắt quản lý",
    sub: "Mọi công tắc bật tắt đều nối trực tiếp vào công cụ làm phim của kênh",
  },
  create: {
    title: "Ý tưởng & Tạo video",
    sub: "Làm ngay một video theo ý bạn hoặc ghi sẵn ý tưởng để máy làm dần",
  },
  videos: {
    title: "Kho video của kênh",
    sub: "Xem lại video đã công khai, video sắp lên sóng và đọc lại lời kể",
  },
  tools: {
    title: "Kết nối & Sửa lỗi",
    sub: "Liên kết quyền điều khiển, chạy kiểm tra sửa lỗi và xem các bổ sung mới",
  },
};

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function genreOf(id) {
  return GENRES.find((g) => g.id === id) || { id, label: "Khác", short: "Khác", desc: "" };
}

function toast(msg, kind = "info") {
  const stack = $("toastStack");
  const el = document.createElement("div");
  el.className = `toast ${kind === "ok" ? "ok" : kind === "err" ? "err" : ""}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 4000);
}

// ---------- Giờ Việt Nam (GMT+7) ----------
function vnParts(date = new Date()) {
  const vn = new Date(date.getTime() + 7 * 3600 * 1000);
  return {
    y: vn.getUTCFullYear(),
    mo: vn.getUTCMonth() + 1,
    d: vn.getUTCDate(),
    h: vn.getUTCHours(),
    mi: vn.getUTCMinutes(),
    s: vn.getUTCSeconds(),
  };
}

function formatDateTimeVN(iso) {
  if (!iso) return "Chưa rõ";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const p = vnParts(dt);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(p.h)}:${pad(p.mi)} · ${pad(p.d)}/${pad(p.mo)}/${p.y}`;
}

function formatCountdown(iso) {
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return "Sắp mở công khai";
  const mins = Math.floor(diff / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `Còn ${days} ngày ${hrs % 24} giờ`;
  if (hrs > 0) return `Còn ${hrs} giờ ${mins % 60} phút`;
  return `Còn ${Math.max(1, mins)} phút`;
}

function formatDuration(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return `${sec} giây`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} phút`;
  return `${Math.floor(min / 60)} giờ ${min % 60} phút`;
}

function nextCheckSlot(now = new Date()) {
  const p = vnParts(now);
  const nowSec = p.h * 3600 + p.mi * 60 + p.s;
  let slot = CHECK_SLOTS_VN.find((s) => s.h * 3600 + s.m * 60 > nowSec);
  let addDay = 0;
  if (!slot) {
    slot = CHECK_SLOTS_VN[0];
    addDay = 1;
  }
  const targetUtc = Date.UTC(p.y, p.mo - 1, p.d + addDay, slot.h, slot.m, 0) - 7 * 3600 * 1000;
  const diffSec = Math.max(0, Math.floor((targetUtc - now.getTime()) / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  return {
    label: `${pad(slot.h)}:${pad(slot.m)}`,
    leftText: `${pad(Math.floor(diffSec / 3600))}:${pad(Math.floor((diffSec % 3600) / 60))}:${pad(diffSec % 60)}`,
  };
}

function isScheduled(entry) {
  if (!entry?.scheduledAtUTC) return false;
  if (entry.privacyStatus === "public") return false;
  return new Date(entry.scheduledAtUTC).getTime() > Date.now();
}

function comparableConfig(cfg) {
  return JSON.stringify({
    enabled: cfg.enabled !== false,
    productionMode: cfg.productionMode === "daily_quota" ? "daily_quota" : "continuous_24_7",
    targetBufferVideos: Number(cfg.targetBufferVideos) || 14,
    videosPerDay: Number(cfg.videosPerDay) || 2,
    publishSlotsVN: [...(cfg.publishSlotsVN || ["11:15", "20:30"])].sort(),
    preferredGenres: [...(cfg.preferredGenres || [])].sort(),
    renderProfile: cfg.renderProfile === "ultra_1080p" ? "ultra_1080p" : "balanced_1080p",
    outputFps: Number(cfg.outputFps) === 30 ? 30 : 60,
    burnCaptions: cfg.burnCaptions !== false,
    autoRetryOnFail: cfg.autoRetryOnFail !== false,
    autoCommentAfterPublish: cfg.autoCommentAfterPublish !== false,
    autoSelfHeal: cfg.autoSelfHeal !== false,
    autoSelfTrain: cfg.autoSelfTrain !== false,
    autoResearch: cfg.autoResearch !== false,
    autoCiHeal: cfg.autoCiHeal !== false,
    autoAbTitle: cfg.autoAbTitle !== false,
  });
}

function hasUnsavedChanges() {
  return comparableConfig(state.draft) !== comparableConfig(state.config);
}

// ---------- Điều hướng & hộp thoại ----------
function goView(name) {
  state.activeView = name;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    const target = btn.getAttribute("data-nav");
    if (btn.classList.contains("nav-btn") || btn.classList.contains("mob-btn")) {
      btn.classList.toggle("active", target === name);
    }
  });
  const t = VIEW_TEXT[name] || VIEW_TEXT.home;
  $("topbarTitle").textContent = t.title;
  $("topbarSub").textContent = t.sub;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openModal(id) {
  $(id)?.classList.remove("hidden");
}

function closeModal(id) {
  $(id)?.classList.add("hidden");
}

function needConnection(actionLabel) {
  if (state.connected && state.token) return true;
  toast(`Cần nhập mã khóa 1 lần để ${actionLabel}.`);
  openModal("modalConnect");
  return false;
}

// ---------- Vẽ giao diện ----------
function setSwitchVisual(inputId, checked) {
  const input = $(inputId);
  if (!input) return;
  input.checked = Boolean(checked);
  input.setAttribute("aria-checked", String(Boolean(checked)));
  const label = document.querySelector(`[data-state-for="${inputId}"]`);
  if (label) {
    label.textContent = checked ? "Bật" : "Tắt";
    label.classList.toggle("is-on", Boolean(checked));
  }
}

function renderStatus() {
  const enabled = state.config.enabled !== false;
  const next = nextCheckSlot();
  const slotsText = (state.config.publishSlotsVN || ["11:15", "20:30"]).join(" & ");

  $("sidebarConnLabel").textContent = state.connected ? "Đã kết nối · Quản lý" : "Kết nối điều khiển";
  $("btnOpenConnect").classList.toggle("hidden", state.connected);
  $("syncBadgeText").textContent = state.syncedAt
    ? state.connected
      ? `Đã nối · ${formatDateTimeVN(state.syncedAt).split(" · ")[0]}`
      : `Bản xem trực tiếp`
    : "Đang tải...";

  const dot = $("sidebarStatusDot");
  dot.classList.remove("on", "busy");
  if (state.activeRun) {
    dot.classList.add("busy");
    $("sidebarStatusTitle").textContent = "Đang làm video mới";
    $("sidebarStatusSub").textContent = "Tự cập nhật mỗi 15 giây";
  } else if (enabled) {
    dot.classList.add("on");
    $("sidebarStatusTitle").textContent = "Tự động đang bật";
    $("sidebarStatusSub").textContent = `Lượt sau: ${next.label} VN`;
  } else {
    $("sidebarStatusTitle").textContent = "Tự động đang tắt";
    $("sidebarStatusSub").textContent = "Có thể bật lại bất cứ lúc nào";
  }

  // Hero card
  const master = $("toggleMasterHome");
  master.checked = enabled;
  master.setAttribute("aria-checked", String(enabled));
  $("masterStateLabel").textContent = enabled ? "Bật" : "Tắt";

  const tag = $("heroStateTag");
  tag.className = `state-chip ${state.activeRun ? "warn" : enabled ? "on" : "off"}`;
  tag.textContent = state.activeRun ? "Đang dựng video" : enabled ? "Đang bật" : "Đang tạm dừng";

  $("heroScheduleTag").textContent =
    state.config.productionMode === "daily_quota"
      ? `${state.config.videosPerDay || 2} video mỗi ngày · ${slotsText}`
      : `${Number(state.config.targetBufferVideos) >= 999 ? "Làm liên tục" : `Hẹn sẵn ${state.config.targetBufferVideos || 14} video`} · ${slotsText}`;

  $("masterHeadline").textContent = state.activeRun
    ? "Hệ thống đang làm video mới cho kênh"
    : enabled
      ? "Chế độ tự làm & đăng video đang hoạt động"
      : "Chế độ tự làm video đang tạm dừng";

  $("masterDesc").textContent = enabled
    ? "Hệ thống tự chọn chuyện mới, kiểm tra sửa lỗi, lồng tiếng Ngọc Huyền và hẹn giờ đăng lên YouTube."
    : "Kênh sẽ tạm dừng tạo video mới cho đến khi bạn gạt công tắc bật lại.";

  $("statNextRun").textContent = enabled ? next.label : "Nghỉ";

  // Dải tóm tắt các công tắc chính trên trang Tổng quan
  const summaryItems = [
    { label: "Tự kiểm tra & sửa lỗi", on: state.config.autoSelfHeal !== false },
    { label: "Tự sửa lỗi GitHub", on: state.config.autoCiHeal !== false },
    { label: "Tự rút kinh nghiệm", on: state.config.autoSelfTrain !== false },
    { label: "Tự nghĩ ý tưởng mới", on: state.config.autoResearch !== false },
    { label: "Phụ đề tiếng Việt", on: state.config.burnCaptions !== false },
    { label: "Tự bình luận sau khi đăng", on: state.config.autoCommentAfterPublish !== false },
    { label: "Tự thử tiêu đề dự phòng", on: state.config.autoAbTitle !== false },
    { label: Number(state.config.outputFps) === 30 ? "Chuyển động 30 hình/giây" : "Chuyển động 60 hình/giây", on: true, noColon: true },
  ];
  $("homeSwitchSummary").innerHTML = summaryItems
    .map(
      (item) => `
        <span class="summary-pill ${item.on ? "on" : ""}">
          <span class="dot"></span>
          <span>${esc(item.label)}${item.noColon ? "" : `: ${item.on ? "Bật" : "Tắt"}`}</span>
        </span>
      `,
    )
    .join("");

  // Trang Kết nối
  const connTag = $("connStatusTag");
  connTag.className = `state-chip ${state.connected ? "on" : "off"}`;
  connTag.textContent = state.connected ? "Đã kết nối" : "Chế độ xem";
  $("connStatusDesc").textContent = state.connected
    ? "Đã kết nối đầy đủ. Bạn có thể bật tắt công tắc, lưu thay đổi, tạo video ngay và hủy lịch trực tiếp từ trang này."
    : "Trang đang tự đọc danh sách video và cài đặt mới nhất của kênh. Khi cần bấm lưu công tắc hoặc chạy lệnh từ xa, bạn chỉ cần nhập mã khóa 1 lần.";
  $("btnToolsConnect").textContent = state.connected ? "Đổi mã khóa" : "Nhập mã khóa điều khiển";
  $("btnToolsDisconnect").classList.toggle("hidden", !state.connected);
  $("btnToolsPhoneLink").classList.toggle("hidden", !state.connected);
  $("btnDisconnectModal").classList.toggle("hidden", !state.connected);
}

function renderActiveBanner() {
  const banner = $("activeRunBanner");
  if (!state.activeRun) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");

  const run = state.activeRun;
  const startedMs = new Date(run.run_started_at || run.created_at).getTime();
  $("activeRunElapsed").textContent = `Đã chạy ${formatDuration(Date.now() - startedMs)}`;

  const stages = [
    { label: "Kiểm tra lịch", done: true },
    { label: "Chuẩn bị máy dựng", done: false },
    { label: "Lồng tiếng Ngọc Huyền", done: false },
    { label: "Dựng hình Full HD", done: false },
    { label: "Tải lên YouTube", done: false },
  ];

  const produceJob = state.activeJobs.find((j) => /produce|sản xuất/i.test(j.name || ""));
  const doneNames = (produceJob?.steps || [])
    .filter((s) => s.status === "completed")
    .map((s) => s.name || "");
  const hasDone = (re) => doneNames.some((n) => re.test(n));

  let pct = 14;
  let title = "Đang khởi động lượt làm video mới...";
  let sub = "Hệ thống đang kiểm tra lịch và hàng chờ ý tưởng.";
  if (hasDone(/Install Node|Install system/i)) {
    stages[1].done = true;
    pct = 30;
    title = "Đang nạp giọng đọc Ngọc Huyền...";
    sub = "Chuẩn bị viết kịch bản và kiểm tra lỗi trước khi dựng.";
  }
  if (hasDone(/VieNeu|voice/i)) {
    stages[2].done = true;
    pct = 55;
    title = "Đang dựng hình hoạt hình sắc nét...";
    sub = "Làm xong bước này hệ thống tự kiểm tra rồi tải lên YouTube.";
  }
  if (hasDone(/Autonomous YouTube Shorts Agent/i)) {
    stages[3].done = true;
    pct = 90;
    title = "Đang lưu video vào danh sách kênh...";
    sub = "Sắp hiện ở mục Video sắp tự đăng.";
  }

  $("activeRunTitle").textContent = title;
  $("activeRunSub").textContent = sub;
  $("activeRunPct").style.width = `${pct}%`;
  $("activeRunStages").innerHTML = stages
    .map((s) => `<span class="tag ${s.done ? "tag-green" : ""}">${s.done ? "Xong · " : ""}${esc(s.label)}</span>`)
    .join("");
}

function renderHomeLists() {
  const entries = [...(state.history.entries || [])];
  const scheduled = entries
    .filter(isScheduled)
    .sort((a, b) => new Date(a.scheduledAtUTC) - new Date(b.scheduledAtUTC));
  const published = entries.filter((e) => !isScheduled(e));
  const pendingQueue = (state.config.queue || []).filter((q) => q.status === "pending");

  $("statScheduledCount").textContent = String(scheduled.length);
  $("statPublishedCount").textContent = String(published.length);
  $("statQueueCount").textContent = String(pendingQueue.length);
  $("navVideoBadge").textContent = String(entries.length);
  $("navQueueBadge").textContent = String(pendingQueue.length);
  $("navQueueBadge").classList.toggle("hidden", pendingQueue.length === 0);

  const schedWrap = $("homeScheduledList");
  if (scheduled.length === 0) {
    schedWrap.innerHTML = state.activeRun
      ? `
      <div class="empty-state">
        <strong>Đang dựng video mới để hẹn giờ đăng...</strong>
        <span>Video vừa hoàn thành kiểm tra sẽ tự tải lên YouTube và hiện ngay tại đây (tự làm mới mỗi 45 giây).</span>
      </div>
    `
      : `
      <div class="empty-state">
        <strong>Hiện chưa có video nào đang chờ lên sóng</strong>
        <span>Bấm nút "Tạo video mới ngay" hoặc bật tự động để hệ thống làm dần.</span>
      </div>
    `;
  } else {
    schedWrap.innerHTML = scheduled
      .slice(0, 6)
      .map((entry, idx) => {
        const g = genreOf(entry.genre);
        return `
          <article class="schedule-row">
            <div class="schedule-main">
              <div class="schedule-tags">
                <span class="tag tag-green">${idx === 0 ? "Sắp đăng sớm nhất" : "Đã sẵn sàng"}</span>
                <span class="tag">${esc(g.short)}</span>
              </div>
              <h4 class="schedule-title">${esc(cleanDisplayTitle(entry.title))}</h4>
              <div class="schedule-meta">
                Tự đăng lúc <strong>${formatDateTimeVN(entry.scheduledAtUTC)}</strong> (${formatCountdown(entry.scheduledAtUTC)})
              </div>
            </div>
            <div class="row-actions">
              ${
                entry.videoId
                  ? `<a class="btn btn-soft btn-sm" href="https://studio.youtube.com/video/${encodeURIComponent(entry.videoId)}/edit" target="_blank" rel="noopener noreferrer">Xem thử</a>`
                  : ""
              }
              ${
                entry.storyPath
                  ? `<button type="button" class="btn btn-quiet btn-sm" data-read-script="${esc(entry.storyPath)}" data-script-title="${esc(cleanDisplayTitle(entry.title))}">Đọc lời kể</button>`
                  : ""
              }
              ${
                entry.videoId
                  ? `<button type="button" class="btn btn-outline-danger btn-sm" data-cancel-video="${esc(entry.videoId)}" data-cancel-title="${esc(cleanDisplayTitle(entry.title))}">Hủy lịch</button>`
                  : ""
              }
            </div>
          </article>
        `;
      })
      .join("");
  }

  // Hoạt động gần đây
  const recent = [];
  if (state.connected && state.autopilotRuns.length > 0) {
    state.autopilotRuns.slice(0, 5).forEach((run) => {
      const dur = Math.max(0, new Date(run.updated_at || Date.now()) - new Date(run.run_started_at || run.created_at));
      const isBusy = run.status !== "completed";
      const isFail = run.conclusion === "failure";
      const isSkip = run.event === "schedule" && dur < 90_000 && run.conclusion === "success";
      recent.push({
        dot: isBusy ? "warn" : isFail ? "err" : isSkip ? "muted" : "",
        title: isBusy
          ? "Đang làm video mới..."
          : isFail
            ? "Một lượt làm video bị lỗi — hệ thống sẽ tự thử lại"
            : isSkip
              ? "Kiểm tra định kỳ: kho video chờ đăng đã đủ"
              : dur < 180_000
                ? "Hoàn tất thao tác nhanh (chạy thử hoặc hủy lịch)"
                : "Đã làm xong 1 video mới & hẹn lịch YouTube",
        sub: `${run.event === "workflow_dispatch" ? "Bấm từ trang quản lý" : "Tự động"} · ${formatDateTimeVN(run.created_at)} · ${formatDuration(dur)}`,
        runId: isFail ? run.id : null,
        url: run.html_url,
      });
    });
  } else {
    (state.healLog.entries || []).slice(-2).reverse().forEach((e) => {
      recent.push({
        dot: e.ok ? "" : "err",
        title: `Kiểm tra sửa lỗi: ${friendlyHealTarget(e.target)}`,
        sub: `${friendlyHealSummary(e.summary)} · ${formatDateTimeVN(e.timestamp)}`,
      });
    });
    (state.evolutionLog.entries || []).slice(-2).reverse().forEach((e) => {
      recent.push({
        dot: "",
        title: friendlyEvoTitle(e.kind),
        sub: `${friendlyEvoSummary(e.summary)} · ${formatDateTimeVN(e.timestamp)}`,
      });
    });
  }

  const logWrap = $("homeRecentLog");
  if (recent.length === 0) {
    logWrap.innerHTML = `<div class="clean-row"><span class="clean-sub">Chưa có hoạt động mới nào.</span></div>`;
  } else {
    logWrap.innerHTML = recent
      .map(
        (r) => `
          <div class="clean-row">
            <div class="clean-row-main">
              <span class="row-dot ${r.dot}"></span>
              <div style="min-width:0">
                <div class="clean-title">${esc(r.title)}</div>
                <div class="clean-sub">${esc(r.sub)}</div>
              </div>
            </div>
            <div class="row-actions">
              ${r.runId ? `<button type="button" class="btn btn-soft btn-sm" data-rerun-id="${r.runId}">Chạy lại</button>` : ""}
              ${r.url ? `<a class="btn btn-quiet btn-sm" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Chi tiết</a>` : ""}
            </div>
          </div>
        `,
      )
      .join("");
  }
}

function cleanDisplayTitle(title) {
  return String(title || "").replace(/\s*#shorts\b/gi, "").trim();
}

function friendlyHealTarget(target) {
  const s = String(target || "");
  if (/object|asset|location/i.test(s)) return "Đồ vật & bối cảnh";
  if (/story|marathon/i.test(s)) return "Kịch bản video";
  if (/mp4|video/i.test(s)) return "Chất lượng hình ảnh";
  return s || "Nội dung kênh";
}

function friendlyHealSummary(summary) {
  const s = String(summary || "");
  if (/0 actions/i.test(s)) return "Mọi thứ ổn, không phát hiện lỗi.";
  return s;
}

function friendlyEvoTitle(kind) {
  if (kind === "location") return "Thêm bối cảnh mới";
  if (kind === "code") return "Thêm hiệu ứng / bảng màu mới";
  if (kind === "research") return "Tự học & tìm ý tưởng mới";
  return "Nâng cấp nhỏ cho kênh";
}

function friendlyEvoSummary(summary) {
  const s = String(summary || "").trim();
  const m = s.match(/Analyzed\s+(\d+)\s+viral samples,\s+generated\s+(\d+)\s+fresh ideas/i);
  if (m) return `Đã tổng hợp và gợi ý thêm ${m[2]} ý tưởng truyện mới.`;
  return s
    .replace(/cập nhật dữ liệu khán giả=true/gi, "đã học thêm từ lượt xem thật")
    .replace(/cập nhật dữ liệu khán giả=false/gi, "giữ nguyên dữ liệu lượt xem")
    .replace(/->/g, "→");
}

function renderControls() {
  const d = state.draft;
  setSwitchVisual("swAutoEnabled", d.enabled !== false);
  setSwitchVisual("swBurnCaptions", d.burnCaptions !== false);
  setSwitchVisual("swSelfHeal", d.autoSelfHeal !== false);
  setSwitchVisual("swAutoCiHeal", d.autoCiHeal !== false);
  setSwitchVisual("swSelfTrain", d.autoSelfTrain !== false);
  setSwitchVisual("swAutoResearch", d.autoResearch !== false);
  setSwitchVisual("swAutoRetry", d.autoRetryOnFail !== false);
  setSwitchVisual("swAutoComment", d.autoCommentAfterPublish !== false);
  setSwitchVisual("swAutoAbTitle", d.autoAbTitle !== false);

  const pmode = d.productionMode === "daily_quota" ? "daily_quota" : "continuous_24_7";
  document.querySelectorAll("[data-pmode]").forEach((b) => b.classList.toggle("active", b.dataset.pmode === pmode));
  $("bufferSection").classList.toggle("hidden", pmode !== "continuous_24_7");
  $("dailyQuotaSection").classList.toggle("hidden", pmode !== "daily_quota");

  const buf = Number(d.targetBufferVideos) || 14;
  document.querySelectorAll("[data-buf]").forEach((b) => b.classList.toggle("active", Number(b.dataset.buf) === buf));

  const vpd = Number(d.videosPerDay) || 2;
  document.querySelectorAll("[data-vpd]").forEach((b) => b.classList.toggle("active", Number(b.dataset.vpd) === vpd));

  const q = d.renderProfile === "ultra_1080p" ? "ultra_1080p" : "balanced_1080p";
  document.querySelectorAll("[data-quality]").forEach((b) => b.classList.toggle("active", b.dataset.quality === q));

  const fps = Number(d.outputFps) === 30 ? 30 : 60;
  document.querySelectorAll("[data-fps]").forEach((b) => b.classList.toggle("active", Number(b.dataset.fps) === fps));

  const slots = Array.isArray(d.publishSlotsVN) ? d.publishSlotsVN : ["11:15", "20:30"];
  $("slotChips").innerHTML = slots
    .map(
      (s, i) => `
        <span class="slot-pill tabular">
          ${esc(s)}
          ${slots.length > 1 ? `<button class="slot-x" type="button" data-del-slot="${i}" aria-label="Xóa giờ ${esc(s)}">×</button>` : ""}
        </span>
      `,
    )
    .join("");

  const enabledGenres = new Set(d.preferredGenres || []);
  $("genreToggleList").innerHTML = GENRES.filter((g) => g.id !== "auto")
    .map((g) => {
      const on = enabledGenres.has(g.id);
      const id = `sw-genre-${g.id}`;
      return `
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>${esc(g.label)}</strong>
            <span>${esc(g.desc)}</span>
          </div>
          <label class="switch-inline" for="${id}">
            <span class="switch-state ${on ? "is-on" : ""}">${on ? "Bật" : "Tắt"}</span>
            <span class="switch">
              <input id="${id}" type="checkbox" role="switch" aria-checked="${on}" data-genre-toggle="${g.id}" ${on ? "checked" : ""} />
              <span class="switch-slider"></span>
            </span>
          </label>
        </div>
      `;
    })
    .join("");

  $("unsavedBar").classList.toggle("hidden", !hasUnsavedChanges());
}

function renderCreateView() {
  $("suggestionChips").innerHTML = IDEA_SUGGESTIONS.map(
    (s, i) => `<button type="button" class="chip chip-idea" data-pick-suggest="${i}">${esc(s.text)}</button>`,
  ).join("");

  $("createGenreChips").innerHTML = GENRES.map(
    (g) => `<button type="button" class="chip ${state.quickGenre === g.id ? "active" : ""}" data-quick-genre="${g.id}">${esc(g.short)}</button>`,
  ).join("");

  $("selectCreateQuality").value = state.config.renderProfile || "balanced_1080p";

  const fresh = (state.briefs.freshViralIdeas || []).slice(0, 4);
  $("freshBriefList").innerHTML = fresh.length
    ? fresh
        .map(
          (item, i) => `
            <button type="button" class="idea-pick" data-pick-brief="${i}">
              <strong>${esc(item.title)}</strong>
              <span>${esc(item.hook || "")}</span>
            </button>
          `,
        )
        .join("")
    : `<div class="clean-sub">Chưa có gợi ý mới nào.</div>`;

  const qSel = $("selectIdeaGenre");
  if (!qSel.options.length) {
    qSel.innerHTML = GENRES.map((g) => `<option value="${g.id}">${esc(g.label)}</option>`).join("");
  }

  const items = [...(state.config.queue || [])].sort((a, b) => {
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  $("ideaQueueList").innerHTML = items.length
    ? items
        .map((item) => {
          const done = item.status === "done";
          const g = genreOf(item.genre || "auto");
          return `
            <div class="clean-row">
              <div class="clean-row-main">
                <span class="row-dot ${done ? "" : item.priority === "now" ? "warn" : "muted"}"></span>
                <div style="min-width:0">
                  <div class="clean-title">${esc(item.topic)}</div>
                  <div class="clean-sub">${done ? "Đã làm xong" : item.priority === "now" ? "Ưu tiên làm trước" : "Đang chờ lượt"} · ${esc(g.short)}</div>
                </div>
              </div>
              <div class="row-actions">
                ${!done ? `<button type="button" class="btn btn-soft btn-sm" data-run-idea="${esc(item.id)}">Làm ngay</button>` : ""}
                <button type="button" class="btn btn-outline-danger btn-sm" data-del-idea="${esc(item.id)}">Xóa</button>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="clean-row"><span class="clean-sub">Hàng chờ đang trống. Khi trống, hệ thống sẽ tự nghĩ chuyện mới mỗi lượt.</span></div>`;

  // Live Trend Radar panel
  const tr = state.trends || INITIAL_TRENDS;
  const sub = $("trendUpdatedSub");
  if (sub && tr.updatedAt) {
    const c = tr.counts || {};
    sub.textContent = `Cập nhật ${formatDateTimeVN(tr.updatedAt)} · ${c.shortsSignals || 0} video mẫu triệu view · ${c.vnScienceNews || 0} tin khoa học VN · ${c.vnTrends || 0} xu hướng tìm kiếm.`;
  }
  const hotIdeas = (tr.viralIdeaQueue || []).slice(0, 6);
  const ideasEl = $("hotIdeasList");
  if (ideasEl) {
    ideasEl.innerHTML = hotIdeas.length
      ? hotIdeas
          .map(
            (item, i) => `
              <button type="button" class="idea-pick" data-pick-trend="${i}">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:3px">
                  <strong>${esc(item.title)}</strong>
                  <span class="tag tag-green tabular">${Number(item.score) || 85}đ</span>
                </div>
                <span>${esc(item.reason || item.hook || "")}</span>
              </button>
            `,
          )
          .join("")
      : `<div class="clean-sub">Chưa có ý tưởng xu hướng mới.</div>`;
  }
  const sigEl = $("hotSignalsList");
  if (sigEl) {
    const rows = [
      ...(tr.hotShorts || []).slice(0, 4).map((s) => ({
        title: s.title,
        sub: `${s.channel} · ${s.viewsText} · ${s.patternNote}`,
      })),
      ...(tr.trendingSignals || []).slice(0, 3).map((s) => ({
        title: s.title,
        sub: s.meta || "Xu hướng mới",
      })),
    ];
    sigEl.innerHTML = rows.length
      ? rows
          .map(
            (r) => `
              <div class="clean-row">
                <div class="clean-row-main">
                  <span class="row-dot"></span>
                  <div style="min-width:0">
                    <div class="clean-title">${esc(r.title)}</div>
                    <div class="clean-sub">${esc(r.sub)}</div>
                  </div>
                </div>
              </div>
            `,
          )
          .join("")
      : `<div class="clean-row"><span class="clean-sub">Chưa có dữ liệu xu hướng.</span></div>`;
  }
  const ownEl = $("ownTopVideosList");
  if (ownEl) {
    const top = (tr.ownChannelTop || []).slice(0, 5);
    ownEl.innerHTML = top.length
      ? top
          .map(
            (v) => `
              <a class="clean-row" href="https://youtu.be/${encodeURIComponent(v.videoId || "")}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:inherit">
                <div class="clean-row-main">
                  <span class="row-dot"></span>
                  <div style="min-width:0">
                    <div class="clean-title">${esc(v.title)}</div>
                    <div class="clean-sub">${Number(v.views || 0).toLocaleString("vi-VN")} lượt xem · ${Number(v.likes || 0)} lượt thích</div>
                  </div>
                </div>
                <span class="tag tag-green tabular">${Number(v.views || 0).toLocaleString("vi-VN")}</span>
              </a>
            `,
          )
          .join("")
      : `<div class="clean-row"><span class="clean-sub">Chưa có số liệu lượt xem từ kênh.</span></div>`;
  }
}

function renderVideosView() {
  const all = [...(state.history.entries || [])];
  const schedCount = all.filter(isScheduled).length;
  const pubCount = all.length - schedCount;

  $("filterCountAll").textContent = String(all.length);
  $("filterCountSched").textContent = String(schedCount);
  $("filterCountPub").textContent = String(pubCount);

  document.querySelectorAll("[data-vfilter]").forEach((b) =>
    b.classList.toggle("active", b.dataset.vfilter === state.videoFilter),
  );

  const q = state.videoSearch.trim().toLowerCase();
  const filtered = all
    .filter((e) => {
      if (state.videoFilter === "scheduled" && !isScheduled(e)) return false;
      if (state.videoFilter === "published" && isScheduled(e)) return false;
      if (q && !String(e.title || "").toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => new Date(b.scheduledAtUTC || b.createdAt) - new Date(a.scheduledAtUTC || a.createdAt));

  const wrap = $("videoGallery");
  if (filtered.length === 0) {
    wrap.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><strong>Không tìm thấy video phù hợp</strong><span>Thử xóa từ khóa hoặc chuyển bộ lọc ở trên.</span></div>`;
    return;
  }

  wrap.innerHTML = filtered
    .map((entry) => {
      const sched = isScheduled(entry);
      const g = genreOf(entry.genre);
      const dispTitle = cleanDisplayTitle(entry.title);
      const dtParts = formatDateTimeVN(entry.scheduledAtUTC || entry.createdAt).split(" · ");
      const thumb = !sched && entry.videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(entry.videoId)}/hqdefault.jpg` : "";
      const ytUrl = sched
        ? `https://studio.youtube.com/video/${encodeURIComponent(entry.videoId || "")}/edit`
        : `https://youtu.be/${encodeURIComponent(entry.videoId || "")}`;
      return `
        <article class="video-card">
          <a class="video-thumb" href="${ytUrl}" target="_blank" rel="noopener noreferrer">
            ${thumb ? `<img src="${thumb}" alt="${esc(dispTitle)}" loading="lazy" data-fallback-img="1" />` : ""}
            <div class="video-poster tone-${esc(entry.genre || "whatif")}${thumb ? " hidden" : ""}">
              <span class="poster-time tabular">${esc(dtParts[0] || "")}</span>
              <span class="poster-date tabular">${esc(dtParts[1] || "")}</span>
              <span class="poster-genre">${esc(g.short)}</span>
            </div>
            <span class="video-thumb-label ${sched ? "sched" : ""}">${sched ? "Sắp tự đăng" : "Đã công khai"}</span>
          </a>
          <div class="video-body">
            <h3 class="video-title">${esc(dispTitle)}</h3>
            <div class="video-meta">
              ${esc(g.short)} · ${sched ? `Đăng ${formatDateTimeVN(entry.scheduledAtUTC)}` : `Đã đăng ${formatDateTimeVN(entry.scheduledAtUTC || entry.createdAt)}`}
            </div>
            <div class="video-actions">
              <a class="btn ${sched ? "btn-soft" : "btn-primary"} btn-xs" href="${ytUrl}" target="_blank" rel="noopener noreferrer">${sched ? "Mở Studio" : "Xem YouTube"}</a>
              ${
                entry.storyPath
                  ? `<button type="button" class="btn btn-quiet btn-xs" data-read-script="${esc(entry.storyPath)}" data-script-title="${esc(dispTitle)}">Lời kể</button>`
                  : ""
              }
              ${
                sched && entry.videoId
                  ? `<button type="button" class="btn btn-outline-danger btn-xs" data-cancel-video="${esc(entry.videoId)}" data-cancel-title="${esc(dispTitle)}">Hủy lịch</button>`
                  : ""
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderToolsLogs() {
  const brainEl = $("brainMemoryList");
  if (brainEl) {
    const bm = state.brainMemory || {};
    const gp = Object.entries(bm.genrePerformance || {})
      .sort((a, b) => (b[1]?.score || 0) - (a[1]?.score || 0))
      .slice(0, 3);
    const hooks = (bm.winningHookPatterns || []).slice(0, 2);
    const rulesCount = (bm.learnedRules || []).length;
    const rows = [
      ...gp.map(([g, d]) => ({
        title: `Chủ đề ăn khách: ${genreOf(g).short}`,
        sub: `${Number(d.avgViews || 0).toLocaleString("vi-VN")} lượt xem TB · ${d.avgLikes || 0} lượt thích TB`,
      })),
      ...hooks.map((h) => ({
        title: `Câu mở đầu hiệu quả: ${h.pattern}`,
        sub: `${Number(h.avgViews || 0).toLocaleString("vi-VN")} lượt xem trung bình`,
      })),
      {
        title: `Đang ghi nhớ ${rulesCount} quy tắc chống lỗi`,
        sub: `Tự học và cập nhật sau mỗi lượt làm video & quét lượt xem thật.`,
      },
    ];
    brainEl.innerHTML = rows
      .map(
        (r) => `
          <div class="clean-row">
            <div class="clean-row-main">
              <span class="row-dot"></span>
              <div>
                <div class="clean-title">${esc(r.title)}</div>
                <div class="clean-sub">${esc(r.sub)}</div>
              </div>
            </div>
          </div>
        `,
      )
      .join("");
  }

  const growthEl = $("growthLogList");
  if (growthEl) {
    const g = state.growthLog || {};
    const rows = [];
    if (g.lastRunSummary) {
      rows.push(`
        <div class="clean-row">
          <div class="clean-row-main">
            <span class="row-dot"></span>
            <div>
              <div class="clean-title">${esc(g.lastRunSummary)}</div>
              <div class="clean-sub">Cập nhật: ${formatDateTimeVN(g.updatedAt)} · Trung vị kênh: ${Number(g.medianViews || 0).toLocaleString("vi-VN")} lượt xem</div>
            </div>
          </div>
        </div>
      `);
    }
    const abBadge = (st) => {
      if (st === "winning") return "Giữ tiêu đề thắng";
      if (st === "testing_b") return "Đang thử bản B";
      if (st === "testing_c") return "Đang thử bản C";
      if (st === "testing_a") return "Đang theo dõi bản A";
      if (st === "done") return "Đã thử đủ 3 bản";
      return "Tiêu đề gốc";
    };
    const tracked = (g.trackedVideos || []).slice(0, 5);
    for (const v of tracked) {
      const cStatus = v.commentPosted ? "Đã bình luận" : v.privacyStatus === "public" ? "Chờ bình luận" : "Chưa lên sóng";
      rows.push(`
        <div class="clean-row">
          <div class="clean-row-main">
            <span class="row-dot ${v.privacyStatus === "public" ? "" : "warn"}"></span>
            <div>
              <div class="clean-title">${esc(v.title)}</div>
              <div class="clean-sub">${Number(v.views || 0).toLocaleString("vi-VN")} lượt xem · ${Number(v.likes || 0)} thích · ${cStatus} · ${esc(abBadge(v.abStatus))}</div>
            </div>
          </div>
        </div>
      `);
    }
    if (rows.length === 0) {
      const recent = [...(g.entries || [])].slice(-4).reverse();
      for (const ev of recent) {
        rows.push(`
          <div class="clean-row">
            <div class="clean-row-main">
              <span class="row-dot"></span>
              <div>
                <div class="clean-title">${esc(ev.summary || "")}</div>
                <div class="clean-sub">${formatDateTimeVN(ev.at)}</div>
              </div>
            </div>
          </div>
        `);
      }
    }
    growthEl.innerHTML = rows.length
      ? rows.join("")
      : `<div class="clean-row"><span class="clean-sub">Chưa có dữ liệu sau khi đăng.</span></div>`;
  }

  const ciActionLabel = (a) => {
    if (a === "clean") return "Hệ thống GitHub ổn định";
    if (a === "patched") return "Đã tự sửa lỗi & kiểm thử đạt";
    if (a === "rerun") return "Đã tự chạy lại lượt lỗi";
    if (a === "alert") return "Cần kiểm tra thêm";
    return "Nhật ký GitHub";
  };
  const ciEl = $("ciHealLogList");
  if (ciEl) {
    const ciItems = [...(state.ciHealLog?.entries || [])].slice(-6).reverse();
    ciEl.innerHTML = ciItems.length
      ? ciItems
          .map(
            (e) => `
              <div class="clean-row">
                <div class="clean-row-main">
                  <span class="row-dot ${e.ok ? "" : "err"}"></span>
                  <div>
                    <div class="clean-title">${esc(ciActionLabel(e.action))}</div>
                    <div class="clean-sub">${esc(e.summary || "")} · ${formatDateTimeVN(e.timestamp)}</div>
                  </div>
                </div>
              </div>
            `,
          )
          .join("")
      : `<div class="clean-row"><span class="clean-sub">Chưa có lượt tự sửa lỗi GitHub nào.</span></div>`;
  }

  const healItems = [...(state.healLog.entries || [])].slice(-6).reverse();
  $("healLogList").innerHTML = healItems.length
    ? healItems
        .map(
          (e) => `
            <div class="clean-row">
              <div class="clean-row-main">
                <span class="row-dot ${e.ok ? "" : "err"}"></span>
                <div>
                  <div class="clean-title">${esc(friendlyHealTarget(e.target))}</div>
                  <div class="clean-sub">${esc(friendlyHealSummary(e.summary))} · ${formatDateTimeVN(e.timestamp)}</div>
                </div>
              </div>
            </div>
          `,
        )
        .join("")
    : `<div class="clean-row"><span class="clean-sub">Chưa có bản ghi kiểm tra nào.</span></div>`;

  const evoItems = [...(state.evolutionLog.entries || [])].slice(-6).reverse();
  $("evolutionLogList").innerHTML = evoItems.length
    ? evoItems
        .map(
          (e) => `
            <div class="clean-row">
              <div class="clean-row-main">
                <span class="row-dot"></span>
                <div>
                  <div class="clean-title">${esc(friendlyEvoTitle(e.kind))}</div>
                  <div class="clean-sub">${esc(friendlyEvoSummary(e.summary))} · ${formatDateTimeVN(e.timestamp)}</div>
                </div>
              </div>
            </div>
          `,
        )
        .join("")
    : `<div class="clean-row"><span class="clean-sub">Chưa có bổ sung mới nào.</span></div>`;
}

function renderAll() {
  renderStatus();
  renderActiveBanner();
  renderHomeLists();
  renderControls();
  renderCreateView();
  renderVideosView();
  renderToolsLogs();
}

// ---------- Đồng bộ dữ liệu ----------
async function syncData({ silent = false } = {}) {
  if (state.syncing) return;
  state.syncing = true;
  $("btnRefresh").disabled = true;
  try {
    if (state.token) {
      const live = await fetchLiveState(state.token);
      state.connected = true;
      state.config = live.config;
      if (!hasUnsavedChanges()) state.draft = structuredClone(live.config);
      state.configSha = live.configSha;
      state.history = live.history;
      state.healLog = live.healLog;
      state.ciHealLog = live.ciHealLog || state.ciHealLog;
      state.growthLog = live.growthLog || state.growthLog;
      state.brainMemory = live.brainMemory || state.brainMemory;
      state.briefs = live.briefs;
      state.evolutionLog = live.evolutionLog;
      state.trends = live.trends || state.trends;
      state.autopilotRuns = live.autopilotRuns;
      state.engageRuns = live.engageRuns;
      state.evoRuns = live.evoRuns;
      state.activeRun = live.activeRun;
      state.activeJobs = live.activeJobs;
      state.workflowState = live.workflowState;
      state.syncedAt = live.syncedAt;
    } else {
      const pub = await fetchPublicState();
      state.config = pub.config;
      if (!hasUnsavedChanges()) state.draft = structuredClone(pub.config);
      state.history = pub.history;
      state.healLog = pub.healLog;
      state.ciHealLog = pub.ciHealLog || state.ciHealLog;
      state.growthLog = pub.growthLog || state.growthLog;
      state.brainMemory = pub.brainMemory || state.brainMemory;
      state.briefs = pub.briefs;
      state.evolutionLog = pub.evolutionLog;
      state.trends = pub.trends || state.trends;
      if (pub.runsFetchedOk) {
        state.autopilotRuns = pub.autopilotRuns || [];
        state.activeRun = pub.activeRun || null;
        state.activeJobs = pub.activeJobs || [];
      }
      state.syncedAt = pub.syncedAt;
    }
    renderAll();
    schedulePoll();
    if (!silent) toast("Đã tải dữ liệu mới nhất!", "ok");
  } catch (err) {
    if (err.status === 401) {
      state.connected = false;
      toast("Mã khóa hết hạn hoặc sai. Vui lòng nhập lại mã mới.", "err");
    } else if (!silent) {
      toast(err.message || "Chưa tải được dữ liệu mới.", "err");
    }
    renderAll();
  } finally {
    state.syncing = false;
    $("btnRefresh").disabled = false;
  }
}

function schedulePoll() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  if (!state.connected && !state.activeRun) return;
  const delay = state.connected ? (state.activeRun ? 20_000 : 60_000) : 120_000;
  state.pollTimer = setTimeout(() => {
    if (document.visibilityState === "visible") syncData({ silent: true });
    else schedulePoll();
  }, delay);
}

// ---------- Lưu cài đặt & Gửi lệnh ----------
async function persistConfig(nextCfg, okMsg) {
  if (!needConnection("lưu cài đặt")) return false;
  try {
    const saved = await saveStudioConfig(state.token, nextCfg, state.configSha);
    state.config = saved.config;
    state.draft = structuredClone(saved.config);
    state.configSha = saved.sha;
    if (nextCfg.enabled && state.workflowState !== "active") {
      await enableAutopilotWorkflow(state.token).catch(() => {});
      state.workflowState = "active";
    }
    renderAll();
    toast(okMsg, "ok");
    return true;
  } catch (err) {
    toast(err.message || "Chưa lưu được thay đổi.", "err");
    await syncData({ silent: true });
    return false;
  }
}

async function handleConnect(rawKey) {
  const key = String(rawKey || "").trim();
  if (!key) return toast("Bạn hãy dán mã khóa vào ô trống.", "err");
  const btn = $("btnConnectSubmit");
  btn.disabled = true;
  btn.textContent = "Đang kiểm tra...";
  try {
    const info = await verifyConnection(key);
    if (!info.canPush) {
      throw new Error("Mã khóa chưa đủ quyền. Khi tạo mã bạn giữ nguyên 2 ô đã tích sẵn.");
    }
    state.token = key;
    saveToken(key);
    state.connected = true;
    $("inputKey").value = "";
    closeModal("modalConnect");
    toast("Đã kết nối thành công!", "ok");
    await syncData({ silent: true });
  } catch (err) {
    toast(err.message || "Mã khóa chưa đúng.", "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "Kích hoạt";
  }
}

async function runProduce({ topic = "", genre = "auto", slot = "auto", renderProfile = "balanced_1080p", dryRun = false }) {
  if (!needConnection(dryRun ? "viết thử kịch bản" : "tạo video mới")) return;
  try {
    await dispatchProduce(state.token, { topic, genre, slot, renderProfile, dryRun });
    toast(dryRun ? "Đã gửi lệnh viết thử kịch bản!" : "Đã bắt đầu làm video mới! Xem tiến độ ở Tổng quan.", "ok");
    goView("home");
    setTimeout(() => syncData({ silent: true }), 4000);
  } catch (err) {
    toast(err.message || "Chưa gửi được lệnh.", "err");
  }
}

async function runHeal() {
  if (!needConnection("chạy kiểm tra & sửa lỗi")) return;
  try {
    await dispatchEvolution(state.token, "heal");
    toast("Đã gửi lệnh tự kiểm tra & sửa lỗi! Kết quả sẽ cập nhật sau khoảng 1-2 phút.", "ok");
  } catch (err) {
    toast(err.message || "Chưa chạy được kiểm tra.", "err");
  }
}

async function runCiHeal() {
  if (!needConnection("chạy tự sửa lỗi GitHub")) return;
  try {
    await dispatchCiHealer(state.token, "");
    toast("Đã gửi lệnh tự chẩn đoán & sửa lỗi GitHub! Kết quả sẽ hiện ngay bên phải sau ít phút.", "ok");
  } catch (err) {
    toast(err.message || "Chưa chạy được tự sửa lỗi GitHub.", "err");
  }
}

async function runGraphics() {
  if (!needConnection("nhờ AI viết đồ họa mới")) return;
  try {
    await dispatchEvolution(state.token, "graphics");
    toast("Đã gửi lệnh AI tự viết hiệu ứng, bảng màu & bối cảnh 3D mới!", "ok");
  } catch (err) {
    toast(err.message || "Chưa chạy được AI viết đồ họa.", "err");
  }
}

async function runResearch() {
  if (!needConnection("tìm ý tưởng & cảnh mới")) return;
  try {
    await dispatchEvolution(state.token, "full");
    toast("Đã gửi lệnh tìm ý tưởng & bối cảnh mới!", "ok");
  } catch (err) {
    toast(err.message || "Chưa chạy được lệnh.", "err");
  }
}

async function runComments() {
  if (!needConnection("kiểm tra bình luận")) return;
  try {
    await dispatchAutoComments(state.token);
    toast("Đã gửi lệnh tự bình luận video mới công khai!", "ok");
  } catch (err) {
    toast(err.message || "Chưa gửi được lệnh.", "err");
  }
}

async function openScript(storyPath, fallbackTitle) {
  $("scriptTitle").textContent = fallbackTitle || "Lời kể của video";
  $("scriptSub").textContent = "Đang tải...";
  $("scriptBody").innerHTML = `<div class="clean-sub">Đang tải nội dung...</div>`;
  openModal("modalScript");
  try {
    const story = await fetchStoryScript(state.token, storyPath);
    const shots = Array.isArray(story.shots) ? story.shots : [];
    const words = shots.reduce((n, sh) => n + String(sh.say || "").trim().split(/\s+/).filter(Boolean).length, 0);
    $("scriptTitle").textContent = story.title || fallbackTitle;
    $("scriptSub").textContent = `${shots.length} cảnh · ${words} từ · Giọng ${story.voice || "Ngọc Huyền"}`;
    $("scriptBody").innerHTML = shots
      .map(
        (sh, i) => `
          <div class="script-item">
            <div class="script-item-head"><span>Cảnh ${i + 1}</span><span>${esc(sh.camera || "")}</span></div>
            <p>${esc(sh.say || "")}</p>
          </div>
        `,
      )
      .join("");
  } catch (err) {
    $("scriptBody").innerHTML = `<div class="clean-sub">${esc(err.message)}</div>`;
  }
}

// ---------- Gắn sự kiện ----------
function bindEvents() {
  $("linkGetKey").href = getTokenCreationUrl();

  // Điều hướng
  document.addEventListener("click", (e) => {
    const navBtn = e.target.closest("[data-nav]");
    if (navBtn) {
      e.preventDefault();
      goView(navBtn.getAttribute("data-nav"));
      return;
    }
    const gotoVid = e.target.closest("[data-goto-videos]");
    if (gotoVid) {
      state.videoFilter = gotoVid.getAttribute("data-goto-videos");
      renderVideosView();
      goView("videos");
      return;
    }
    const closeBtn = e.target.closest("[data-close]");
    if (closeBtn) {
      closeModal(closeBtn.getAttribute("data-close"));
      return;
    }
    const readBtn = e.target.closest("[data-read-script]");
    if (readBtn) {
      openScript(readBtn.dataset.readScript, readBtn.dataset.scriptTitle);
      return;
    }
    const cancelVid = e.target.closest("[data-cancel-video]");
    if (cancelVid) {
      if (!needConnection("hủy lịch video")) return;
      const vid = cancelVid.dataset.cancelVideo;
      const title = cancelVid.dataset.cancelTitle;
      $("confirmTitle").textContent = "Hủy lịch đăng video này?";
      $("confirmBody").textContent = `Video "${title}" sẽ được gỡ khỏi lịch hẹn trên YouTube trong khoảng 1 phút.`;
      state.pendingConfirm = async () => {
        closeModal("modalConfirm");
        try {
          await dispatchCancelVideo(state.token, vid);
          toast("Đã gửi lệnh hủy lịch! Danh sách sẽ tự cập nhật sau ít phút.", "ok");
          setTimeout(() => syncData({ silent: true }), 5000);
        } catch (err) {
          toast(err.message || "Chưa hủy được lịch.", "err");
        }
      };
      openModal("modalConfirm");
      return;
    }
    const rerun = e.target.closest("[data-rerun-id]");
    if (rerun) {
      if (!needConnection("chạy lại lượt lỗi")) return;
      rerunWorkflowRun(state.token, rerun.dataset.rerunId)
        .then(() => {
          toast("Đã bắt đầu chạy lại!", "ok");
          setTimeout(() => syncData({ silent: true }), 4000);
        })
        .catch((err) => toast(err.message, "err"));
      return;
    }
  });

  document.querySelectorAll(".modal-bg").forEach((bg) =>
    bg.addEventListener("click", (e) => {
      if (e.target === bg) bg.classList.add("hidden");
    }),
  );

  // Nút đầu trang & kết nối
  $("btnRefresh").addEventListener("click", () => syncData());
  $("btnOpenConnect").addEventListener("click", () => openModal("modalConnect"));
  $("sidebarConnBtn").addEventListener("click", () => openModal("modalConnect"));
  $("btnToolsConnect").addEventListener("click", () => openModal("modalConnect"));
  $("btnSeeAllVideos").addEventListener("click", () => goView("videos"));
  $("btnSeeAllTools").addEventListener("click", () => goView("tools"));

  const disconnect = () => {
    saveToken("");
    state.token = "";
    state.connected = false;
    state.activeRun = null;
    state.activeJobs = [];
    if (state.pollTimer) clearTimeout(state.pollTimer);
    closeModal("modalConnect");
    renderAll();
    toast("Đã ngắt liên kết trên máy này.");
  };
  $("btnDisconnectModal").addEventListener("click", disconnect);
  $("btnToolsDisconnect").addEventListener("click", disconnect);

  $("formConnectKey").addEventListener("submit", (e) => {
    e.preventDefault();
    handleConnect($("inputKey").value);
  });

  $("btnConfirmYes").addEventListener("click", () => {
    const fn = state.pendingConfirm;
    state.pendingConfirm = null;
    if (typeof fn === "function") fn();
  });

  // Link điện thoại
  $("btnToolsPhoneLink").addEventListener("click", () => openModal("modalPhone"));
  $("btnCopyPhoneUrl").addEventListener("click", async () => {
    if (!state.token) return;
    const url = `${window.location.origin}${window.location.pathname}#setup=${encodeURIComponent(state.token)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("Đã sao chép đường dẫn mở trên điện thoại!", "ok");
      closeModal("modalPhone");
    } catch {
      toast("Không sao chép tự động được, bạn thử lại nhé.", "err");
    }
  });

  // Dừng lượt đang chạy
  $("btnStopActiveRun").addEventListener("click", async () => {
    if (!state.activeRun || !needConnection("dừng lượt đang chạy")) return;
    try {
      await cancelWorkflowRun(state.token, state.activeRun.id);
      toast("Đã gửi lệnh dừng lượt này.", "ok");
      setTimeout(() => syncData({ silent: true }), 3000);
    } catch (err) {
      toast(err.message, "err");
    }
  });

  // Công tắc tổng trên trang Tổng quan (lưu ngay)
  $("toggleMasterHome").addEventListener("change", async (e) => {
    const nextOn = e.target.checked;
    if (!needConnection(nextOn ? "bật tự động" : "tạm dừng tự động")) {
      e.target.checked = !nextOn;
      return;
    }
    const ok = await persistConfig(
      { ...state.config, enabled: nextOn },
      nextOn ? "Đã bật tự động làm video!" : "Đã tạm dừng tự động làm video.",
    );
    if (!ok) e.target.checked = state.config.enabled !== false;
  });

  // Thao tác nhanh
  $("qaNewVideo").addEventListener("click", () => goView("create"));
  $("qaDryRun").addEventListener("click", () => runProduce({ dryRun: true }));
  $("qaSelfHeal").addEventListener("click", runHeal);
  $("qaComments").addEventListener("click", runComments);
  $("toolRunHeal").addEventListener("click", runHeal);
  $("toolRunCiHeal")?.addEventListener("click", runCiHeal);
  $("toolRunGraphics")?.addEventListener("click", runGraphics);
  $("toolRunResearch").addEventListener("click", runResearch);
  $("toolRunComments").addEventListener("click", runComments);
  $("toolRunGrowth")?.addEventListener("click", async () => {
    if (!needConnection("tối ưu lượt xem & tiêu đề")) return;
    try {
      await dispatchGrowthOptimizer(state.token, false);
      toast("Đã gửi lệnh đăng bình luận, cập nhật lượt xem & kiểm tra tiêu đề dự phòng!", "ok");
    } catch (err) {
      toast(err.message || "Chưa chạy được tối ưu sau khi đăng.", "err");
    }
  });
  $("toolRunDry").addEventListener("click", () => runProduce({ dryRun: true }));
  $("toolRunTrain")?.addEventListener("click", async () => {
    if (!needConnection("chạy tự học từ lượt xem")) return;
    try {
      await dispatchEvolution(state.token, "train");
      toast("Đã gửi lệnh tự rút kinh nghiệm từ lượt xem & kiểm tra video!", "ok");
    } catch (err) {
      toast(err.message || "Chưa chạy được lệnh tự học.", "err");
    }
  });

  // Trang Bật / Tắt quản lý
  const switchMap = [
    ["swAutoEnabled", "enabled"],
    ["swBurnCaptions", "burnCaptions"],
    ["swSelfHeal", "autoSelfHeal"],
    ["swAutoCiHeal", "autoCiHeal"],
    ["swSelfTrain", "autoSelfTrain"],
    ["swAutoResearch", "autoResearch"],
    ["swAutoRetry", "autoRetryOnFail"],
    ["swAutoComment", "autoCommentAfterPublish"],
    ["swAutoAbTitle", "autoAbTitle"],
  ];
  switchMap.forEach(([id, key]) => {
    $(id).addEventListener("change", (e) => {
      state.draft[key] = e.target.checked;
      renderControls();
    });
  });

  $("view-controls").addEventListener("click", (e) => {
    const pm = e.target.closest("[data-pmode]");
    if (pm) {
      state.draft.productionMode = pm.dataset.pmode;
      renderControls();
      return;
    }
    const buf = e.target.closest("[data-buf]");
    if (buf) {
      state.draft.targetBufferVideos = Number(buf.dataset.buf);
      renderControls();
      return;
    }
    const vpd = e.target.closest("[data-vpd]");
    if (vpd) {
      state.draft.videosPerDay = Number(vpd.dataset.vpd);
      renderControls();
      return;
    }
    const qual = e.target.closest("[data-quality]");
    if (qual) {
      state.draft.renderProfile = qual.dataset.quality;
      renderControls();
      return;
    }
    const fps = e.target.closest("[data-fps]");
    if (fps) {
      state.draft.outputFps = Number(fps.dataset.fps);
      renderControls();
      return;
    }
    const delSlot = e.target.closest("[data-del-slot]");
    if (delSlot) {
      const list = [...(state.draft.publishSlotsVN || [])];
      if (list.length <= 1) return;
      list.splice(Number(delSlot.dataset.delSlot), 1);
      state.draft.publishSlotsVN = list;
      renderControls();
      return;
    }
  });

  $("genreToggleList").addEventListener("change", (e) => {
    const input = e.target.closest("[data-genre-toggle]");
    if (!input) return;
    const id = input.dataset.genreToggle;
    const set = new Set(state.draft.preferredGenres || []);
    if (input.checked) {
      set.add(id);
    } else {
      if (set.size <= 1) {
        input.checked = true;
        toast("Cần giữ lại ít nhất 1 chủ đề truyện.");
        return;
      }
      set.delete(id);
    }
    state.draft.preferredGenres = [...set];
    renderControls();
  });

  $("btnAddSlot").addEventListener("click", () => {
    const val = $("inputNewSlot").value.trim();
    if (!/^\d{2}:\d{2}$/.test(val)) return;
    const list = [...(state.draft.publishSlotsVN || [])];
    if (!list.includes(val)) {
      list.push(val);
      list.sort();
      state.draft.publishSlotsVN = list;
      renderControls();
    }
  });

  $("btnDiscardDraft").addEventListener("click", () => {
    state.draft = structuredClone(state.config);
    renderControls();
    toast("Đã bỏ các thay đổi chưa lưu.");
  });

  $("btnSaveDraft").addEventListener("click", async () => {
    const btn = $("btnSaveDraft");
    btn.disabled = true;
    btn.textContent = "Đang lưu...";
    await persistConfig(
      { ...state.config, ...state.draft, queue: state.config.queue || [] },
      "Đã lưu mọi thay đổi bật / tắt!",
    );
    btn.disabled = false;
    btn.textContent = "Lưu thay đổi";
  });

  // Trang Ý tưởng & Tạo video
  $("suggestionChips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-suggest]");
    if (!btn) return;
    const s = IDEA_SUGGESTIONS[Number(btn.dataset.pickSuggest)];
    if (!s) return;
    $("inputTopic").value = s.text;
    state.quickGenre = s.genre;
    renderCreateView();
  });

  $("freshBriefList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-brief]");
    if (!btn) return;
    const item = (state.briefs.freshViralIdeas || [])[Number(btn.dataset.pickBrief)];
    if (!item) return;
    $("inputTopic").value = item.hook || item.title;
    state.quickGenre = item.genre || "auto";
    renderCreateView();
  });

  $("createGenreChips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick-genre]");
    if (!btn) return;
    state.quickGenre = btn.dataset.quickGenre;
    renderCreateView();
  });

  $("hotIdeasList")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-trend]");
    if (!btn) return;
    const item = (state.trends?.viralIdeaQueue || [])[Number(btn.dataset.pickTrend)];
    if (!item) return;
    $("inputTopic").value = item.hook || item.title;
    state.quickGenre = item.genre || "auto";
    renderCreateView();
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("Đã điền ý tưởng xu hướng vào ô tạo video!", "ok");
  });

  $("btnScanTrendsNow")?.addEventListener("click", async () => {
    if (!needConnection("quét xu hướng YouTube mới")) return;
    try {
      await dispatchEvolution(state.token, "trends");
      toast("Đã gửi lệnh quét xu hướng mới! Dữ liệu sẽ cập nhật sau khoảng 1 phút.", "ok");
    } catch (err) {
      toast(err.message || "Chưa quét được xu hướng.", "err");
    }
  });

  $("selectCreateSlot").addEventListener("change", (e) => {
    $("customSlotGroup").classList.toggle("hidden", e.target.value !== "custom");
  });

  const getCreateSlot = () => {
    const v = $("selectCreateSlot").value;
    if (v !== "custom") return v;
    const custom = $("inputCustomSlot").value.trim();
    if (!/^\d{1,2}:\d{2}$/.test(custom)) {
      toast("Nhập giờ theo dạng HH:MM (ví dụ 20:30).", "err");
      return null;
    }
    return custom;
  };

  $("formCreateNow").addEventListener("submit", (e) => {
    e.preventDefault();
    const slot = getCreateSlot();
    if (!slot) return;
    runProduce({
      topic: $("inputTopic").value.trim(),
      genre: state.quickGenre,
      slot,
      renderProfile: $("selectCreateQuality").value,
      dryRun: false,
    });
  });

  $("btnSubmitDryRun").addEventListener("click", () => {
    const slot = getCreateSlot();
    if (!slot) return;
    runProduce({
      topic: $("inputTopic").value.trim(),
      genre: state.quickGenre,
      slot,
      renderProfile: $("selectCreateQuality").value,
      dryRun: true,
    });
  });

  $("formAddIdea").addEventListener("submit", async (e) => {
    e.preventDefault();
    const topic = $("inputIdeaTopic").value.trim();
    if (!topic) return;
    if (!needConnection("thêm ý tưởng vào hàng chờ")) return;
    const nextQueue = [
      ...(state.config.queue || []),
      {
        id: `q-${Date.now()}`,
        topic,
        genre: $("selectIdeaGenre").value || "auto",
        slot: "auto",
        priority: $("selectIdeaPriority").value || "normal",
        status: "pending",
        createdAt: new Date().toISOString(),
      },
    ];
    const ok = await persistConfig({ ...state.config, queue: nextQueue }, "Đã thêm ý tưởng vào hàng chờ!");
    if (ok) $("inputIdeaTopic").value = "";
  });

  $("ideaQueueList").addEventListener("click", async (e) => {
    const del = e.target.closest("[data-del-idea]");
    if (del) {
      if (!needConnection("xóa ý tưởng")) return;
      const nextQueue = (state.config.queue || []).filter((q) => q.id !== del.dataset.delIdea);
      await persistConfig({ ...state.config, queue: nextQueue }, "Đã xóa ý tưởng.");
      return;
    }
    const runBtn = e.target.closest("[data-run-idea]");
    if (runBtn) {
      const item = (state.config.queue || []).find((q) => q.id === runBtn.dataset.runIdea);
      if (!item) return;
      runProduce({
        topic: item.topic,
        genre: item.genre || "auto",
        slot: item.slot || "auto",
        renderProfile: state.config.renderProfile || "balanced_1080p",
      });
    }
  });

  // Kho video
  document.querySelectorAll("[data-vfilter]").forEach((btn) =>
    btn.addEventListener("click", () => {
      state.videoFilter = btn.dataset.vfilter;
      renderVideosView();
    }),
  );
  $("inputSearchVideo").addEventListener("input", (e) => {
    state.videoSearch = e.target.value;
    renderVideosView();
  });
  const swapToPoster = (img) => {
    if (img && img.tagName === "IMG" && img.dataset.fallbackImg) {
      img.classList.add("hidden");
      img.nextElementSibling?.classList.remove("hidden");
    }
  };
  $("videoGallery").addEventListener("error", (e) => swapToPoster(e.target), true);
  $("videoGallery").addEventListener(
    "load",
    (e) => {
      if (e.target?.tagName === "IMG" && e.target.naturalWidth > 0 && e.target.naturalWidth <= 120) {
        swapToPoster(e.target);
      }
    },
    true,
  );
}

// ---------- Khởi động ----------
async function start() {
  bindEvents();
  renderAll();

  if (window.location.hash.startsWith("#setup=")) {
    const imported = decodeURIComponent(window.location.hash.slice("#setup=".length)).trim();
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (imported) {
      await handleConnect(imported);
      return;
    }
  }

  await syncData({ silent: true });
}

start();
