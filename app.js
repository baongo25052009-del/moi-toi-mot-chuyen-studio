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

const state = {
  token: getSavedToken(),
  connected: false,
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
  activeView: "home",
  pendingConfirmAction: null,
  pollTimer: null,
};

// Off-peak 24/24 cron: 00:17, 03:17, 06:17, 09:17, 12:17, 15:17, 18:17, 21:17 UTC
// = 01:17, 04:17, 07:17, 10:17, 13:17, 16:17, 19:17, 22:17 Vietnam time (GMT+7)
const HEARTBEAT_SLOTS_VN = [
  { h: 1, m: 17 },
  { h: 4, m: 17 },
  { h: 7, m: 17 },
  { h: 10, m: 17 },
  { h: 13, m: 17 },
  { h: 16, m: 17 },
  { h: 19, m: 17 },
  { h: 22, m: 17 },
];

const VIEW_HEADERS = {
  home: {
    title: "Danh sách video & tiến độ 24/24",
    sub: "Nhìn 1 lần biết ngay video nào đã làm xong, video nào đang dựng và video nào đã đăng YouTube",
  },
  create: {
    title: "Tạo video mới & hàng chờ ý tưởng",
    sub: "Ra lệnh dựng ngay 1 video Full HD 1080p hoặc ghi sẵn ý tưởng để máy tự làm dần 24/24",
  },
  schedule: {
    title: "Lịch chạy tự động 24/24 & nhật ký máy",
    sub: "Bật chế độ sản xuất liên tục 24/24, chỉnh khung giờ vàng và xem toàn bộ lịch sử chạy",
  },
};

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
    el.style.transition = "opacity 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 4200);
}

// ---------- Vietnam Clock Helpers (GMT+7) ----------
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
  const nowSec = vn.hour * 3600 + vn.minute * 60 + vn.second;
  let nextSlot = HEARTBEAT_SLOTS_VN.find((s) => s.h * 3600 + s.m * 60 > nowSec);
  let addDay = 0;
  if (!nextSlot) {
    nextSlot = HEARTBEAT_SLOTS_VN[0];
    addDay = 1;
  }
  const targetUtcMs =
    Date.UTC(vn.year, vn.month - 1, vn.day + addDay, nextSlot.h, nextSlot.m, 0) - 7 * 3600 * 1000;
  const diffSec = Math.max(0, Math.floor((targetUtcMs - now.getTime()) / 1000));
  const label = `${String(nextSlot.h).padStart(2, "0")}:${String(nextSlot.m).padStart(2, "0")}`;
  return { nextSlot, label, diffSec };
}

function formatHMS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function formatDurationVN(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "vài giây";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} giây`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return remSec > 0 ? `${min} phút ${remSec} giây` : `${min} phút`;
  return `${Math.floor(min / 60)} giờ ${min % 60} phút`;
}

function formatDateTimeVN(isoStr) {
  if (!isoStr) return "Chưa rõ";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const p = nowVNParts(d);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(p.hour)}:${pad(p.minute)} · ${pad(p.day)}/${pad(p.month)}/${p.year}`;
}

function formatCountdownVN(isoStr) {
  const ms = new Date(isoStr).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "Sắp mở công khai";
  const mins = Math.floor(ms / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `Còn ${days} ngày ${hrs % 24} giờ nữa tự đăng`;
  if (hrs > 0) return `Còn ${hrs} giờ ${mins % 60} phút nữa tự đăng`;
  return `Còn ${Math.max(1, mins)} phút nữa tự đăng`;
}

function isVideoScheduled(entry) {
  if (!entry?.scheduledAtUTC) return false;
  return new Date(entry.scheduledAtUTC).getTime() > Date.now();
}

// ---------- Progress Translation ----------
function mapActiveProgress(activeRun, activeJobs) {
  const stages = [
    { label: "1. Kiểm tra lịch 24/24", status: "pending" },
    { label: "2. Khởi động máy dựng phim", status: "pending" },
    { label: "3. Nạp giọng Ngọc Huyền", status: "pending" },
    { label: "4. Viết kịch bản & dựng Full HD 1080p", status: "pending" },
    { label: "5. Tải lên & hẹn lịch YouTube", status: "pending" },
  ];
  if (!activeRun) return { pct: 0, headline: "", sub: "", stages };

  const produceJob = activeJobs.find((j) => /produce|sản xuất/i.test(j.name || ""));
  const cancelJob = activeJobs.find((j) => /cancel|hủy lịch/i.test(j.name || ""));

  if (cancelJob) {
    return {
      pct: 60,
      headline: "Đang hủy lịch video trên YouTube...",
      sub: "Mất khoảng 45 giây rồi danh sách sẽ tự cập nhật.",
      stages: [
        { label: "1. Nhận lệnh hủy", status: "done" },
        { label: "2. Gỡ bản hẹn giờ YouTube", status: "current" },
        { label: "3. Cập nhật danh sách", status: "pending" },
      ],
    };
  }

  if (!produceJob) {
    stages[0].status = "current";
    return {
      pct: 12,
      headline: "Đang khởi động lượt sản xuất video mới...",
      sub: "Máy chủ đang kiểm tra kho chờ 24/24 và chuẩn bị dựng tập tiếp theo.",
      stages,
    };
  }

  stages[0].status = "done";
  const steps = produceJob.steps || [];
  const doneNames = steps.filter((s) => s.status === "completed").map((s) => s.name || "");
  const currStep = steps.find((s) => s.status === "in_progress");
  const hasDone = (re) => doneNames.some((n) => re.test(n));

  if (!hasDone(/Install Node|Install system/i)) {
    stages[1].status = "current";
    return {
      pct: 24,
      headline: "Đang chuẩn bị máy chủ dựng hoạt hình Full HD...",
      sub: "Bước này mất khoảng 1 phút.",
      stages,
    };
  }
  stages[1].status = "done";

  if (!hasDone(/VieNeu|voice/i) && currStep && /VieNeu|voice|sound/i.test(currStep.name || "")) {
    stages[2].status = "current";
    return {
      pct: 36,
      headline: "Đang nạp bộ giọng đọc Ngọc Huyền 48kHz...",
      sub: "Sắp chuyển sang bước sáng tác kịch bản và dựng hình.",
      stages,
    };
  }
  stages[2].status = "done";

  if (hasDone(/Autonomous YouTube Shorts Agent/i)) {
    stages[3].status = "done";
    stages[4].status = "current";
    return {
      pct: 92,
      headline: "Đã dựng xong & tải lên YouTube! Đang lưu vào danh sách kênh...",
      sub: "Video mới sẽ xuất hiện ở mục Video đã làm xong trong vài giây nữa.",
      stages,
    };
  }

  stages[3].status = "current";
  const elapsedMin = Math.max(
    1,
    Math.floor((Date.now() - new Date(activeRun.run_started_at || activeRun.created_at).getTime()) / 60000),
  );
  return {
    pct: Math.min(86, 44 + Math.floor(elapsedMin * 0.85)),
    headline: "Đang sáng tác kịch bản, lồng tiếng Ngọc Huyền & dựng hoạt hình 1080p...",
    sub: "Xong bước này máy tự kiểm tra chất lượng và tự hẹn giờ đăng lên YouTube.",
    stages,
  };
}

function describeRunVN(run, isEngagement = false) {
  const started = new Date(run.run_started_at || run.created_at).getTime();
  const updated = new Date(run.updated_at || Date.now()).getTime();
  const durMs = Math.max(0, updated - started);
  const triggerText = run.event === "workflow_dispatch" ? "Bấm chạy từ Web" : "Tự động 24/24";

  if (isEngagement) {
    return {
      cls: run.status !== "completed" ? "busy" : run.conclusion === "success" ? "ok" : "fail",
      sym: run.status !== "completed" ? "…" : run.conclusion === "success" ? "✓" : "!",
      title:
        run.status !== "completed"
          ? "Đang kiểm tra video mới công khai để tự bình luận"
          : run.conclusion === "success"
            ? "Đã kiểm tra & xử lý bình luận kéo tương tác"
            : "Kiểm tra bình luận gặp sự cố tạm thời",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · ${formatDurationVN(durMs)}`,
    };
  }

  if (run.status !== "completed") {
    return {
      cls: "busy",
      sym: "▶",
      title: "Đang sản xuất video Full HD 1080p & hẹn lịch YouTube...",
      sub: `${triggerText} · Bắt đầu ${formatDateTimeVN(run.created_at)} · Đã chạy ${formatDurationVN(Date.now() - started)}`,
    };
  }
  if (run.conclusion === "cancelled") {
    return {
      cls: "muted",
      sym: "■",
      title: "Đã dừng theo yêu cầu",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)}`,
    };
  }
  if (run.conclusion === "failure") {
    return {
      cls: "fail",
      sym: "!",
      title: "Lượt này bị lỗi — máy 24/24 sẽ tự làm lại ở lượt kế tiếp",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · Sau ${formatDurationVN(durMs)}`,
    };
  }
  if (run.event === "schedule" && durMs < 90_000) {
    return {
      cls: "muted",
      sym: "✓",
      title: "Kiểm tra 24/24: Kho chờ lên sóng đã đủ video, tạm nghỉ chờ lượt sau",
      sub: `Tự động 24/24 · ${formatDateTimeVN(run.created_at)} · ${formatDurationVN(durMs)}`,
    };
  }
  if (durMs < 180_000) {
    return {
      cls: "ok",
      sym: "✓",
      title: "Hoàn tất lệnh nhanh (hủy lịch hoặc viết thử kịch bản)",
      sub: `${triggerText} · ${formatDateTimeVN(run.created_at)} · ${formatDurationVN(durMs)}`,
    };
  }
  return {
    cls: "ok",
    sym: "✓",
    title: "HOÀN TẤT 1 VIDEO FULL HD 1080P & ĐÃ HẸN LỊCH YOUTUBE",
    sub: `${triggerText} · Xong lúc ${formatDateTimeVN(run.updated_at)} · Mất ${formatDurationVN(durMs)}`,
  };
}

// ---------- Navigation & Modals ----------
function switchView(name) {
  state.activeView = name;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll("[data-nav]").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.nav === name),
  );
  const meta = VIEW_HEADERS[name] || VIEW_HEADERS.home;
  $("topbarTitle").textContent = meta.title;
  $("topbarSub").textContent = meta.sub;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openModal(id) {
  $(id)?.classList.remove("hidden");
}

function closeModal(id) {
  $(id)?.classList.add("hidden");
}

function requireConnected(label = "dùng tính năng này") {
  if (state.connected && state.token) return true;
  showToast(`Kết nối Mã Kết Nối 1 lần duy nhất (15 giây) để ${label}.`);
  openModal("modalConnect");
  return false;
}

// ---------- Render All Sections ----------
function renderStatusAndClock() {
  const enabled = state.config.enabled !== false;
  const { label, diffSec } = nextHeartbeatInfo();
  const countdown = enabled ? formatHMS(diffSec) : "Đang tạm dừng";

  $("connectBanner").classList.toggle("hidden", state.connected);
  $("btnPhoneLink").classList.toggle("hidden", !state.connected);
  $("btnSchedulePhoneLink")?.classList.toggle("hidden", !state.connected);
  $("btnDisconnect").classList.toggle("hidden", !state.connected);
  $("sidebarConnText").textContent = state.connected ? "Đã kết nối · Cài đặt" : "Kết nối điều khiển";

  const dot = $("sidebarDot");
  dot.classList.remove("on", "busy", "off");
  if (state.activeRun) {
    dot.classList.add("busy");
    $("sidebarBotState").textContent = "Đang dựng phim...";
    $("sidebarBotSub").textContent = "Tự đồng bộ mỗi 15 giây";
  } else if (enabled) {
    dot.classList.add("on");
    $("sidebarBotState").textContent = "Tự động 24/24: BẬT";
    $("sidebarBotSub").textContent = `Lượt kế tiếp: ${countdown}`;
  } else {
    dot.classList.add("off");
    $("sidebarBotState").textContent = "Tự động 24/24: DỪNG";
    $("sidebarBotSub").textContent = "Bật lại bất cứ lúc nào";
  }

  $("toggleMasterAuto").checked = enabled;
  const kpiVal = $("kpiAutoValue");
  kpiVal.classList.remove("green", "blue");
  if (state.activeRun) {
    kpiVal.textContent = "ĐANG DỰNG VIDEO";
    kpiVal.style.color = "#d97706";
    $("kpiAutoSub").textContent = "Đang chạy trực tiếp — xem tiến độ ở khung đen phía trên";
  } else if (enabled) {
    kpiVal.textContent = "ĐANG CHẠY 24/24";
    kpiVal.style.color = "";
    kpiVal.classList.add("green");
    const modeLabel =
      state.config.productionMode === "daily_quota"
        ? `${state.config.videosPerDay || 1} video/ngày`
        : Number(state.config.targetBufferVideos) >= 999
          ? "Chạy liên tục không nghỉ"
          : `Giữ sẵn ${state.config.targetBufferVideos || 7} video chờ đăng`;
    $("kpiAutoSub").textContent = `${modeLabel} · Lượt sau ${label} VN (${countdown})`;
  } else {
    kpiVal.textContent = "ĐANG TẠM DỪNG";
    kpiVal.style.color = "#64748b";
    $("kpiAutoSub").textContent = "Gạt công tắc bên phải để bật lại 24/24";
  }

  // Heartbeat 8-slot grid
  $("heartbeatHoursGrid").innerHTML = HEARTBEAT_SLOTS_VN.map((s) => {
    const str = `${String(s.h).padStart(2, "0")}:${String(s.m).padStart(2, "0")}`;
    const isNext = enabled && str === label;
    return `
      <div class="hour-cell ${isNext ? "next" : ""}">
        <span class="tabular">${str}</span>
        <small>${isNext ? "Kế tiếp" : "Giờ VN"}</small>
      </div>
    `;
  }).join("");
}

function renderActiveRun() {
  const card = $("activeRenderCard");
  if (!state.activeRun) {
    card.classList.add("hidden");
    return;
  }
  card.classList.remove("hidden");
  const info = mapActiveProgress(state.activeRun, state.activeJobs);
  $("activeRenderTitle").textContent = info.headline;
  $("activeRenderSub").textContent = info.sub;
  $("activeRenderFill").style.width = `${info.pct}%`;

  const startedMs = new Date(state.activeRun.run_started_at || state.activeRun.created_at).getTime();
  $("activeRenderElapsed").textContent = `Đã chạy ${formatDurationVN(Math.max(0, Date.now() - startedMs))}`;
  $("activeStageChips").innerHTML = info.stages
    .map((s) => `<span class="stage-chip ${s.status}">${s.status === "done" ? "✓ " : ""}${escapeHtml(s.label)}</span>`)
    .join("");
}

function renderVideosHome() {
  const entries = [...(state.history.entries || [])];
  const scheduled = entries
    .filter(isVideoScheduled)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const published = entries
    .filter((e) => !isVideoScheduled(e))
    .sort((a, b) => new Date(b.scheduledAtUTC || b.createdAt) - new Date(a.scheduledAtUTC || a.createdAt));

  $("navVideoCount").textContent = String(entries.length);
  $("kpiDoneCount").textContent = `${scheduled.length} video xong`;
  $("kpiDoneSub").textContent =
    scheduled.length > 0
      ? "Đã dựng xong 1080p & tải lên YouTube, tự mở công khai đúng giờ"
      : "Chưa có video nào đang chờ — máy 24/24 sẽ tự làm video mới";
  $("kpiPubCount").textContent = `${published.length} video`;
  $("kpiPubSub").textContent = `Tổng cộng ${entries.length} video đã hoàn thành trên kênh`;
  $("countDoneBadge").textContent = String(scheduled.length);
  $("countPubBadge").textContent = String(published.length);

  // Section A: DONE & SCHEDULED
  const doneWrap = $("doneScheduledList");
  if (scheduled.length === 0) {
    doneWrap.innerHTML = `
      <div class="empty-box">
        <strong>Chưa có video nào đang chờ lên sóng</strong>
        <span>Bấm nút "+ Làm video ngay" ở góc trên hoặc để chế độ 24/24 tự sản xuất video mới.</span>
      </div>
    `;
  } else {
    doneWrap.innerHTML = scheduled
      .map((entry, idx) => {
        const g = genreInfo(entry.genre);
        const isNewest = idx === 0;
        return `
          <article class="done-row">
            <div class="done-row-main">
              <div class="done-badges">
                <span class="badge badge-green">✓ ĐÃ LÀM XONG · TẢI LÊN YOUTUBE</span>
                ${isNewest ? `<span class="badge badge-red">MỚI NHẤT</span>` : ""}
                <span class="badge badge-slate">${escapeHtml(g.short)}</span>
              </div>
              <h3 class="done-title">${escapeHtml(entry.title)}</h3>
              <div class="done-meta">
                <span>Làm xong lúc: <strong>${formatDateTimeVN(entry.createdAt)}</strong></span>
                <span>Tự đăng công khai: <strong>${formatDateTimeVN(entry.scheduledAtUTC)}</strong> (${formatCountdownVN(entry.scheduledAtUTC)})</span>
              </div>
            </div>
            <div class="done-actions">
              ${
                entry.videoId
                  ? `<a class="btn btn-dark btn-sm" href="https://studio.youtube.com/video/${encodeURIComponent(entry.videoId)}/edit" target="_blank" rel="noopener noreferrer">▶ Xem thử trong Studio</a>`
                  : ""
              }
              ${
                entry.storyPath
                  ? `<button type="button" class="btn btn-white btn-sm" data-read-script="${escapeHtml(entry.storyPath)}" data-script-title="${escapeHtml(entry.title)}">Đọc kịch bản</button>`
                  : ""
              }
              ${
                entry.videoId
                  ? `<button type="button" class="btn btn-danger-outline btn-sm" data-cancel-video="${escapeHtml(entry.videoId)}" data-cancel-title="${escapeHtml(entry.title)}">Hủy lịch</button>`
                  : ""
              }
            </div>
          </article>
        `;
      })
      .join("");
  }

  // Section B: PUBLISHED PUBLIC YOUTUBE VIDEOS
  const pubWrap = $("publishedGrid");
  if (published.length === 0) {
    pubWrap.innerHTML = `
      <div class="empty-box" style="grid-column: 1 / -1">
        <strong>Chưa có video nào công khai</strong>
        <span>Các video sau khi tới giờ hẹn sẽ tự chuyển sang mục này kèm ảnh bìa YouTube.</span>
      </div>
    `;
  } else {
    pubWrap.innerHTML = published
      .map((entry) => {
        const g = genreInfo(entry.genre);
        const thumbUrl = entry.videoId
          ? `https://i.ytimg.com/vi/${encodeURIComponent(entry.videoId)}/hqdefault.jpg`
          : "";
        return `
          <article class="yt-card">
            <a class="yt-thumb-box" href="https://youtu.be/${encodeURIComponent(entry.videoId || "")}" target="_blank" rel="noopener noreferrer">
              ${thumbUrl ? `<img src="${thumbUrl}" alt="${escapeHtml(entry.title)}" loading="lazy" />` : ""}
              <div class="yt-thumb-badges">
                <span class="thumb-tag live-blue">▶ ĐÃ ĐĂNG YOUTUBE</span>
                <span class="thumb-tag">${escapeHtml(g.short)}</span>
              </div>
            </a>
            <div class="yt-body">
              <h3 class="yt-title">${escapeHtml(entry.title)}</h3>
              <div class="yt-meta">
                Đăng lúc ${formatDateTimeVN(entry.scheduledAtUTC || entry.createdAt)} · ${entry.commentPosted ? "Đã tự bình luận tương tác" : "Chờ tự bình luận"}
              </div>
              <div class="yt-actions">
                <a class="btn btn-red btn-sm" href="https://youtu.be/${encodeURIComponent(entry.videoId || "")}" target="_blank" rel="noopener noreferrer">▶ Xem YouTube</a>
                <a class="btn btn-soft btn-sm" href="https://studio.youtube.com/video/${encodeURIComponent(entry.videoId || "")}/edit" target="_blank" rel="noopener noreferrer">Studio</a>
                ${
                  entry.storyPath
                    ? `<button type="button" class="btn btn-white btn-sm" data-read-script="${escapeHtml(entry.storyPath)}" data-script-title="${escapeHtml(entry.title)}">Kịch bản</button>`
                    : ""
                }
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }
}

function renderRunListInto(container, limit = 15) {
  if (!state.connected) {
    container.innerHTML = `
      <div class="empty-box">
        <strong>Kết nối 1 lần để xem trực tiếp máy đang chạy hay nghỉ</strong>
        <span>Chỉ mất 15 giây — sau đó trang tự cập nhật tiến độ dựng phim mỗi 15 giây.</span>
        <div style="margin-top: 12px">
          <button type="button" class="btn btn-red btn-sm" data-open-connect>Kết nối ngay</button>
        </div>
      </div>
    `;
    return;
  }

  const combined = [
    ...state.autopilotRuns.map((r) => ({ ...r, _isEngage: false })),
    ...state.engageRuns.slice(0, 4).map((r) => ({ ...r, _isEngage: true })),
  ]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);

  if (combined.length === 0) {
    container.innerHTML = `<div class="empty-box"><strong>Chưa có lượt chạy nào</strong></div>`;
    return;
  }

  container.innerHTML = combined
    .map((run) => {
      const info = describeRunVN(run, run._isEngage);
      const isRunning = run.status !== "completed";
      const isFailed = run.status === "completed" && run.conclusion === "failure";
      return `
        <div class="item-row">
          <div class="item-row-left">
            <div class="status-circle ${info.cls}">${info.sym}</div>
            <div style="min-width: 0">
              <div class="item-title">${escapeHtml(info.title)}</div>
              <div class="item-sub">${escapeHtml(info.sub)}</div>
            </div>
          </div>
          <div class="btn-row">
            ${isRunning ? `<button type="button" class="btn btn-danger-outline btn-sm" data-stop-run="${run.id}">Dừng</button>` : ""}
            ${isFailed ? `<button type="button" class="btn btn-red btn-sm" data-rerun-id="${run.id}">Chạy lại</button>` : ""}
            <a class="btn btn-soft btn-sm" href="${escapeHtml(run.html_url)}" target="_blank" rel="noopener noreferrer">Tải MP4 / Chi tiết</a>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderCreateAndQueue() {
  $("ideaSuggestions").innerHTML = IDEA_SUGGESTIONS.map(
    (item, idx) =>
      `<button type="button" class="idea-chip" data-suggest-idx="${idx}">${escapeHtml(item.text)}</button>`,
  ).join("");

  $("quickGenreGrid").innerHTML = GENRES.map(
    (g) =>
      `<button type="button" class="chip ${state.quickGenre === g.id ? "selected" : ""}" data-quick-genre="${g.id}">${escapeHtml(g.short)}</button>`,
  ).join("");

  $("selectRenderProfile").value = state.config.renderProfile || "balanced_1080p";

  const qSel = $("queueGenreSelect");
  if (!qSel.options.length) {
    qSel.innerHTML = GENRES.map((g) => `<option value="${g.id}">${escapeHtml(g.label)}</option>`).join("");
  }

  const items = state.config.queue || [];
  const pendingCount = items.filter((q) => q.status === "pending").length;
  $("navQueueCount").textContent = String(pendingCount);

  const list = $("queueList");
  if (items.length === 0) {
    list.innerHTML = `
      <div class="empty-box">
        <strong>Hàng chờ đang trống</strong>
        <span>Khi trống, máy 24/24 sẽ tự sáng tác ý tưởng hoàn toàn mới mỗi lượt.</span>
      </div>
    `;
    return;
  }

  const sorted = [...items].sort((a, b) => {
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  list.innerHTML = sorted
    .map((item) => {
      const isDone = item.status === "done";
      const g = genreInfo(item.genre || "auto");
      return `
        <div class="item-row">
          <div style="min-width: 0; flex: 1">
            <div class="item-title">${escapeHtml(item.topic)}</div>
            <div class="item-sub">
              ${isDone ? "✅ Đã làm xong" : item.priority === "now" ? "🔥 Ưu tiên làm lượt sau" : "⏳ Đang chờ lượt"} · ${escapeHtml(g.short)}
              ${item.videoId ? ` · <a href="https://studio.youtube.com/video/${encodeURIComponent(item.videoId)}/edit" target="_blank" rel="noopener noreferrer" style="color: var(--blue); font-weight: 700">Mở Studio →</a>` : ""}
            </div>
          </div>
          <div class="btn-row">
            ${!isDone ? `<button type="button" class="btn btn-soft btn-sm" data-queue-run="${escapeHtml(item.id)}">Làm ngay</button>` : ""}
            <button type="button" class="btn btn-danger-outline btn-sm" data-queue-del="${escapeHtml(item.id)}">Xóa</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderScheduleConfig() {
  const cfg = state.draftConfig;
  $("cfgEnabled").checked = cfg.enabled !== false;
  $("cfgRenderProfile").value = cfg.renderProfile || "balanced_1080p";
  $("cfgAutoComment").checked = cfg.autoCommentAfterPublish !== false;

  const pmode = cfg.productionMode === "daily_quota" ? "daily_quota" : "continuous_24_7";
  document.querySelectorAll("#productionModeGrid .mode-card").forEach((b) =>
    b.classList.toggle("selected", b.dataset.pmode === pmode),
  );
  $("bufferConfigWrap").classList.toggle("hidden", pmode !== "continuous_24_7");
  $("dailyQuotaWrap").classList.toggle("hidden", pmode !== "daily_quota");

  const bufVal = Number(cfg.targetBufferVideos) || 7;
  document.querySelectorAll("#bufferGrid .buffer-btn").forEach((b) =>
    b.classList.toggle("selected", Number(b.dataset.buf) === bufVal),
  );

  const vpdVal = Number(cfg.videosPerDay) || 1;
  document.querySelectorAll("#vpdGrid .buffer-btn").forEach((b) =>
    b.classList.toggle("selected", Number(b.dataset.vpd) === vpdVal),
  );

  const slots = Array.isArray(cfg.publishSlotsVN) ? cfg.publishSlotsVN : ["19:00"];
  $("cfgSlotList").innerHTML = slots
    .map(
      (s, i) => `
      <span class="slot-tag tabular">
        ${escapeHtml(s)} VN
        ${slots.length > 1 ? `<button type="button" class="slot-remove" data-remove-slot="${i}">×</button>` : ""}
      </span>
    `,
    )
    .join("");

  const enabledGenres = new Set(cfg.preferredGenres || []);
  $("cfgGenreGrid").innerHTML = GENRES.filter((g) => g.id !== "auto")
    .map((g) => {
      const on = enabledGenres.has(g.id);
      return `<button type="button" class="chip ${on ? "green-selected" : ""}" data-cfg-genre="${g.id}">${on ? "✓ " : ""}${escapeHtml(g.short)}</button>`;
    })
    .join("");
}

function renderAll() {
  renderStatusAndClock();
  renderActiveRun();
  renderVideosHome();
  renderRunListInto($("homeRunList"), 4);
  renderRunListInto($("fullRunList"), 15);
  renderCreateAndQueue();
  renderScheduleConfig();
}

// ---------- Sync & Polling ----------
async function syncFromServer({ silent = false } = {}) {
  if (!state.token || state.syncing) return;
  state.syncing = true;
  $("btnRefresh").disabled = true;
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
    if (!silent) showToast("Đã cập nhật danh sách video & trạng thái mới nhất!", "ok");
  } catch (err) {
    if (err.status === 401) {
      state.connected = false;
      renderAll();
    }
    if (!silent) showToast(err.message || "Không thể đồng bộ dữ liệu.", "err");
  } finally {
    state.syncing = false;
    $("btnRefresh").disabled = false;
  }
}

function scheduleNextPoll() {
  if (state.pollTimer) clearTimeout(state.pollTimer);
  if (!state.connected || !state.token) return;
  const delay = state.activeRun ? 15_000 : 40_000;
  state.pollTimer = setTimeout(() => {
    if (document.visibilityState === "visible") syncFromServer({ silent: true });
    else scheduleNextPoll();
  }, delay);
}

// ---------- Actions ----------
async function handleConnectToken(token) {
  const clean = String(token || "").trim();
  if (!clean) {
    showToast("Vui lòng dán Mã Kết Nối vào ô trống.", "err");
    return;
  }
  const btn = $("btnVerifyToken");
  btn.disabled = true;
  btn.textContent = "Đang kiểm tra...";
  try {
    const info = await verifyConnection(clean);
    if (!info.canPush) {
      throw new Error("Mã này thiếu quyền điều khiển. Hãy tạo lại và giữ nguyên 2 dấu tích mặc định.");
    }
    state.token = clean;
    saveToken(clean);
    state.connected = true;
    closeModal("modalConnect");
    $("inputAccessToken").value = "";
    showToast("Kết nối thành công! Đang tải danh sách video & tiến độ trực tiếp...", "ok");
    await syncFromServer({ silent: true });
  } catch (err) {
    showToast(err.message || "Mã kết nối chưa đúng.", "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "Kết nối & kích hoạt ngay";
  }
}

async function persistConfig(nextCfg, okMsg) {
  if (!requireConnected("lưu cài đặt 24/24")) return false;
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
    showToast(okMsg, "ok");
    return true;
  } catch (err) {
    showToast(err.message || "Không lưu được cài đặt.", "err");
    await syncFromServer({ silent: true });
    return false;
  }
}

async function triggerProduce({ topic, genre, slot, renderProfile, dryRun }) {
  if (!requireConnected("ra lệnh làm video ngay")) return;
  const btn = dryRun ? $("btnDryRunNow") : $("btnProduceNow");
  const prev = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Đang gửi lệnh...";
  try {
    await dispatchProduce(state.token, { topic, genre, slot, renderProfile, dryRun });
    showToast(
      dryRun
        ? "Đã gửi lệnh viết thử kịch bản!"
        : "Đã bấm chạy! Đang chuyển về màn hình chính để bạn xem tiến độ trực tiếp.",
      "ok",
    );
    switchView("home");
    setTimeout(() => syncFromServer({ silent: true }), 4000);
    setTimeout(() => syncFromServer({ silent: true }), 12000);
  } catch (err) {
    showToast(err.message || "Không gửi được lệnh.", "err");
  } finally {
    btn.disabled = false;
    btn.textContent = prev;
  }
}

async function openScriptViewer(storyPath, fallbackTitle) {
  if (!requireConnected("đọc kịch bản chi tiết")) return;
  $("scriptModalTitle").textContent = fallbackTitle || "Kịch bản tập phim";
  $("scriptModalSub").textContent = "Đang tải kịch bản...";
  $("scriptModalBody").innerHTML = `<div class="empty-box">Đang tải...</div>`;
  openModal("modalScript");
  try {
    const story = await fetchStoryScript(state.token, storyPath);
    const shots = Array.isArray(story.shots) ? story.shots : [];
    const words = shots.reduce((s, sh) => s + String(sh.say || "").trim().split(/\s+/).filter(Boolean).length, 0);
    $("scriptModalTitle").textContent = story.title || fallbackTitle;
    $("scriptModalSub").textContent = `${shots.length} cảnh · ${words} từ · Giọng ${story.voice || "Ngọc Huyền"}`;
    $("scriptModalBody").innerHTML = shots
      .map(
        (sh, i) => `
        <div class="script-shot">
          <div class="script-shot-meta"><span>Cảnh ${i + 1}</span><span>${escapeHtml(sh.location || "")}</span></div>
          <p class="script-shot-text">${escapeHtml(sh.say || "")}</p>
        </div>
      `,
      )
      .join("");
  } catch (err) {
    $("scriptModalBody").innerHTML = `<div class="empty-box">${escapeHtml(err.message)}</div>`;
  }
}

// ---------- Wire Events ----------
function bindEvents() {
  $("linkCreateToken").href = getTokenCreationUrl();

  // Navigation (Sidebar + Mobile bottom bar)
  document.querySelectorAll("[data-nav]").forEach((btn) =>
    btn.addEventListener("click", () => switchView(btn.dataset.nav)),
  );
  $("btnQuickJumpCreate").addEventListener("click", () => switchView("create"));
  $("btnViewAllRuns").addEventListener("click", () => switchView("schedule"));

  // Modals
  document.querySelectorAll("[data-close-modal]").forEach((btn) =>
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal)),
  );
  document.querySelectorAll(".modal-backdrop").forEach((bg) =>
    bg.addEventListener("click", (e) => {
      if (e.target === bg) bg.classList.add("hidden");
    }),
  );

  // Connect & Disconnect
  $("btnBannerConnect").addEventListener("click", () => openModal("modalConnect"));
  $("btnSidebarConnect").addEventListener("click", () => openModal("modalConnect"));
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
    showToast("Đã ngắt kết nối trên thiết bị này.");
  });

  // Refresh
  $("btnRefresh").addEventListener("click", () => {
    if (!requireConnected("đồng bộ trực tiếp")) return;
    syncFromServer();
  });
  $("btnRefreshActivity").addEventListener("click", () => {
    if (!requireConnected("cập nhật nhật ký")) return;
    syncFromServer();
  });

  // Master 24/24 toggle
  $("toggleMasterAuto").addEventListener("change", async (e) => {
    const desired = e.target.checked;
    if (!requireConnected(desired ? "bật 24/24" : "tạm dừng 24/24")) {
      e.target.checked = !desired;
      return;
    }
    const ok = await persistConfig(
      { ...state.config, enabled: desired },
      desired ? "Đã BẬT chế độ chạy tự động 24/24!" : "Đã tạm dừng chế độ 24/24.",
    );
    if (!ok) e.target.checked = state.config.enabled !== false;
  });

  // Stop active run
  $("btnStopActiveRun").addEventListener("click", async () => {
    if (!state.activeRun || !requireConnected("dừng lượt chạy")) return;
    try {
      await cancelWorkflowRun(state.token, state.activeRun.id);
      showToast("Đã gửi lệnh dừng lượt đang chạy.", "ok");
      setTimeout(() => syncFromServer({ silent: true }), 3000);
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  // Create form
  $("ideaSuggestions").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-suggest-idx]");
    if (!chip) return;
    const item = IDEA_SUGGESTIONS[Number(chip.dataset.suggestIdx)];
    if (!item) return;
    $("inputTopic").value = item.text;
    state.quickGenre = item.genre;
    renderCreateAndQueue();
  });

  $("quickGenreGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quick-genre]");
    if (!btn) return;
    state.quickGenre = btn.dataset.quickGenre;
    renderCreateAndQueue();
  });

  $("selectSlot").addEventListener("change", (e) => {
    $("customSlotWrap").classList.toggle("hidden", e.target.value !== "custom");
  });

  const resolveSlot = () => {
    const v = $("selectSlot").value;
    if (v !== "custom") return v;
    const c = $("inputCustomSlot").value.trim();
    if (!/^\d{1,2}:\d{2}$/.test(c)) {
      showToast("Nhập giờ đúng định dạng HH:MM (ví dụ 19:30).", "err");
      return null;
    }
    return c;
  };

  $("formProduceNow").addEventListener("submit", (e) => {
    e.preventDefault();
    const slot = resolveSlot();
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
    const slot = resolveSlot();
    if (!slot) return;
    triggerProduce({
      topic: $("inputTopic").value.trim(),
      genre: state.quickGenre,
      slot,
      renderProfile: $("selectRenderProfile").value,
      dryRun: true,
    });
  });

  // Queue form & list
  $("formAddQueue").addEventListener("submit", async (e) => {
    e.preventDefault();
    const topic = $("queueTopicInput").value.trim();
    if (!topic || !requireConnected("thêm ý tưởng vào hàng chờ")) return;
    const nextQueue = [
      ...(state.config.queue || []),
      {
        id: `q-${Date.now()}`,
        topic,
        genre: $("queueGenreSelect").value || "auto",
        slot: "auto",
        priority: $("queuePrioritySelect").value || "normal",
        status: "pending",
        createdAt: new Date().toISOString(),
      },
    ];
    const ok = await persistConfig({ ...state.config, queue: nextQueue }, "Đã thêm ý tưởng vào hàng chờ 24/24!");
    if (ok) $("queueTopicInput").value = "";
  });

  $("queueList").addEventListener("click", async (e) => {
    const del = e.target.closest("[data-queue-del]");
    if (del) {
      const nextQueue = (state.config.queue || []).filter((q) => q.id !== del.dataset.queueDel);
      await persistConfig({ ...state.config, queue: nextQueue }, "Đã xóa khỏi hàng chờ.");
      return;
    }
    const runBtn = e.target.closest("[data-queue-run]");
    if (runBtn) {
      const item = (state.config.queue || []).find((q) => q.id === runBtn.dataset.queueRun);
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

  // Schedule settings
  $("cfgEnabled").addEventListener("change", (e) => (state.draftConfig.enabled = e.target.checked));
  $("cfgRenderProfile").addEventListener("change", (e) => (state.draftConfig.renderProfile = e.target.value));
  $("cfgAutoComment").addEventListener("change", (e) => (state.draftConfig.autoCommentAfterPublish = e.target.checked));

  $("productionModeGrid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-pmode]");
    if (!card) return;
    state.draftConfig.productionMode = card.dataset.pmode;
    renderScheduleConfig();
  });

  $("bufferGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-buf]");
    if (!btn) return;
    state.draftConfig.targetBufferVideos = Number(btn.dataset.buf) || 7;
    renderScheduleConfig();
  });

  $("vpdGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-vpd]");
    if (!btn) return;
    state.draftConfig.videosPerDay = Number(btn.dataset.vpd) || 1;
    renderScheduleConfig();
  });

  $("cfgSlotList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-slot]");
    if (!btn) return;
    if ((state.draftConfig.publishSlotsVN || []).length <= 1) return;
    state.draftConfig.publishSlotsVN.splice(Number(btn.dataset.removeSlot), 1);
    renderScheduleConfig();
  });

  $("btnAddSlot").addEventListener("click", () => {
    const val = $("inputAddSlot").value.trim();
    if (!/^\d{2}:\d{2}$/.test(val)) return;
    const slots = state.draftConfig.publishSlotsVN || [];
    if (!slots.includes(val)) {
      slots.push(val);
      slots.sort();
      state.draftConfig.publishSlotsVN = slots;
      renderScheduleConfig();
    }
  });

  $("cfgGenreGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cfg-genre]");
    if (!btn) return;
    const set = new Set(state.draftConfig.preferredGenres || []);
    const id = btn.dataset.cfgGenre;
    if (set.has(id)) {
      if (set.size <= 1) {
        showToast("Cần giữ ít nhất 1 chủ đề.");
        return;
      }
      set.delete(id);
    } else {
      set.add(id);
    }
    state.draftConfig.preferredGenres = [...set];
    renderScheduleConfig();
  });

  $("btnSaveConfig").addEventListener("click", async () => {
    const btn = $("btnSaveConfig");
    btn.disabled = true;
    btn.textContent = "Đang lưu...";
    await persistConfig(
      { ...state.config, ...state.draftConfig, queue: state.config.queue || [] },
      "Đã lưu cài đặt tự động 24/24! Máy chủ sẽ áp dụng ngay từ lượt kế tiếp.",
    );
    btn.disabled = false;
    btn.textContent = "Lưu cài đặt tự động 24/24";
  });

  $("btnTriggerComments").addEventListener("click", async () => {
    if (!requireConnected("kiểm tra bình luận tương tác")) return;
    try {
      await dispatchAutoComments(state.token);
      showToast("Đã gửi lệnh kiểm tra & tự bình luận cho video mới công khai!", "ok");
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  // Delegated clicks for videos & runs across views
  document.addEventListener("click", async (e) => {
    if (e.target.closest("[data-open-connect]")) {
      openModal("modalConnect");
      return;
    }
    const readBtn = e.target.closest("[data-read-script]");
    if (readBtn) {
      openScriptViewer(readBtn.dataset.readScript, readBtn.dataset.scriptTitle);
      return;
    }
    const cancelVid = e.target.closest("[data-cancel-video]");
    if (cancelVid) {
      if (!requireConnected("hủy lịch video")) return;
      const vid = cancelVid.dataset.cancelVideo;
      const title = cancelVid.dataset.cancelTitle;
      $("confirmTitle").textContent = "Hủy lịch video đang chờ lên sóng?";
      $("confirmBody").textContent = `Video "${title}" sẽ bị gỡ khỏi hàng hẹn giờ YouTube trong khoảng 45 giây.`;
      state.pendingConfirmAction = async () => {
        closeModal("modalConfirm");
        try {
          await dispatchCancelVideo(state.token, vid);
          showToast("Đã gửi lệnh hủy lịch video! Đang cập nhật sau ~45 giây.", "ok");
          setTimeout(() => syncFromServer({ silent: true }), 5000);
        } catch (err) {
          showToast(err.message, "err");
        }
      };
      openModal("modalConfirm");
      return;
    }
    const stopRun = e.target.closest("[data-stop-run]");
    if (stopRun) {
      if (!requireConnected("dừng lượt chạy")) return;
      try {
        await cancelWorkflowRun(state.token, stopRun.dataset.stopRun);
        showToast("Đã gửi lệnh dừng.", "ok");
        setTimeout(() => syncFromServer({ silent: true }), 3000);
      } catch (err) {
        showToast(err.message, "err");
      }
      return;
    }
    const rerun = e.target.closest("[data-rerun-id]");
    if (rerun) {
      if (!requireConnected("chạy lại lượt bị lỗi")) return;
      try {
        await rerunWorkflowRun(state.token, rerun.dataset.rerunId);
        showToast("Đã khởi động chạy lại!", "ok");
        setTimeout(() => syncFromServer({ silent: true }), 4000);
      } catch (err) {
        showToast(err.message, "err");
      }
    }
  });

  $("btnConfirmProceed").addEventListener("click", () => {
    if (typeof state.pendingConfirmAction === "function") {
      const fn = state.pendingConfirmAction;
      state.pendingConfirmAction = null;
      fn();
    }
  });

  // Mobile transfer modal
  $("btnPhoneLink").addEventListener("click", () => openModal("modalPhone"));
  $("btnSchedulePhoneLink")?.addEventListener("click", () => openModal("modalPhone"));
  $("btnCopyPhoneLink").addEventListener("click", async () => {
    if (!state.token) return;
    const url = `${window.location.origin}${window.location.pathname}#setup=${encodeURIComponent(state.token)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Đã sao chép đường dẫn mở nhanh sang điện thoại!", "ok");
      closeModal("modalPhone");
    } catch {
      showToast("Không sao chép tự động được, vui lòng thử lại.", "err");
    }
  });
}

// ---------- Boot ----------
async function boot() {
  bindEvents();
  renderAll();

  setInterval(() => {
    renderStatusAndClock();
    if (state.activeRun) renderActiveRun();
  }, 1000);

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
