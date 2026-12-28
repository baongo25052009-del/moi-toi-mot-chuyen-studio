// Dữ liệu nền mới nhất của kênh Mỗi Tối Một Chuyện (chỉ chứa thông tin công khai, không chứa mật khẩu hay khóa bí mật).
// Khi mở web có mạng, trang sẽ tự tải bản mới nhất trực tiếp từ kho dữ liệu công khai của kênh.

export const REPO_OWNER = "baongo25052009-del";
export const REPO_NAME = "moi-toi-mot-chuyen-bot";
export const CHANNEL_HANDLE = "@moitoimotchuyenofficial";
export const CHANNEL_URL = "https://www.youtube.com/@moitoimotchuyenofficial";
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const STUDIO_URL = "https://baongo25052009-del.github.io/moi-toi-mot-chuyen-studio/";

export const AUTOPILOT_WORKFLOW_FILE = "daily-youtube-autopilot.yml";
export const ENGAGEMENT_WORKFLOW_FILE = "post-publish-engagement.yml";
export const EVOLUTION_WORKFLOW_FILE = "autonomous-rd-evolution.yml";
export const CI_HEALER_WORKFLOW_FILE = "autonomous-ci-healer.yml";
export const GROWTH_WORKFLOW_FILE = "post-publish-growth.yml";

export const GENRES = [
  { id: "auto", label: "Tự xoay vòng cho đỡ lặp lại", short: "Tự chọn", desc: "Máy tự chọn chủ đề khác nhau mỗi tập" },
  { id: "rule_bent", label: "Thế giới lệch một luật", short: "Lệch 1 luật", desc: "Chuyện hài khi một quy luật đời thường bị bẻ ngược" },
  { id: "history_weird", label: "Chuyện xưa kỳ lạ", short: "Chuyện xưa", desc: "Những sự việc có thật khó tin như bịa" },
  { id: "whatif", label: "Nếu chuyện lạ xảy ra", short: "Giả tưởng", desc: "Tình huống giả định thú vị, bất ngờ" },
  { id: "clever_trick", label: "Mẹo hay & lật kèo", short: "Mẹo đấu trí", desc: "Màn xử lý thông minh khiến người xem thích thú" },
  { id: "science_mystery", label: "Bí ẩn đời sống & tự nhiên", short: "Bí ẩn", desc: "Hiện tượng lạ được giải thích dễ hiểu" },
  { id: "scifi", label: "Chuyện tương lai", short: "Tương lai", desc: "Đồ công nghệ lạ, robot và hành trình viễn tưởng" },
  { id: "horror", label: "Truyện bí ẩn đêm khuya", short: "Đêm khuya", desc: "Không khí hồi hộp, kết thúc có cú ngoặt bất ngờ" },
];

export const IDEA_SUGGESTIONS = [
  {
    genre: "rule_bent",
    text: "Sẽ ra sao nếu mọi đồ vật nhẹ hơn cái cốc bỗng nặng gấp 100 lần trong 10 phút?",
  },
  {
    genre: "whatif",
    text: "Sẽ ra sao nếu mỗi lần nói thật lòng, trên đầu lại hiện ra số tiền đang nghĩ tới?",
  },
  {
    genre: "clever_trick",
    text: "Chủ quán cà phê đặt luật kỳ lạ để đuổi khách ngồi lâu, ai ngờ một vị khách lách luật ăn lời ngược",
  },
  {
    genre: "science_mystery",
    text: "Vì sao một ngôi làng trên núi có đoạn dốc nhìn như quả bóng tự lăn ngược lên mà không ai đẩy?",
  },
];

export const INITIAL_CONFIG = {
  enabled: true,
  mode: "auto_24_7",
  productionMode: "continuous_24_7",
  targetBufferVideos: 14,
  videosPerDay: 2,
  publishSlotsVN: ["11:15", "20:30"],
  preferredGenres: [
    "rule_bent",
    "history_weird",
    "whatif",
    "clever_trick",
    "science_mystery",
    "scifi",
    "horror",
  ],
  renderProfile: "balanced_1080p",
  outputFps: 60,
  burnCaptions: true,
  autoRetryOnFail: true,
  maxDailyRetries: 3,
  autoCommentAfterPublish: true,
  autoSelfHeal: true,
  autoSelfTrain: true,
  autoResearch: true,
  autoCiHeal: true,
  autoAbTitle: true,
  queue: [],
  updatedAt: "2026-12-28T06:28:00.000Z",
};

export const INITIAL_HISTORY = {
  entries: [
    {
      id: "nh06-tang-13-luc-3-gio-sang",
      title: "Đừng Bấm Tầng 13 Lúc 3 Giờ Sáng — Bạn Có Thấy Bóng Đen Ở Giây Đầu? #shorts",
      genre: "horror",
      storyPath: "stories/nh06-tang-13-luc-3-gio-sang-9x16.json",
      videoId: "U7xPranEsUE",
      scheduledAtUTC: "2026-12-09T13:30:00.000Z",
      commentPosted: true,
      createdAt: "2026-12-08T15:43:44.754Z",
    },
    {
      id: "e001-moi-nhip-tim-20k",
      title: "Sẽ Ra Sao Nếu Mỗi Lần Tim Đập, Bạn Lại Có Thêm 20.000 Đồng?",
      genre: "whatif",
      storyPath: "stories/e001-moi-nhip-tim-20k.json",
      videoId: "wEBwtzSe_qw",
      scheduledAtUTC: "2026-12-10T13:00:00.000Z",
      commentPosted: true,
      createdAt: "2026-12-09T06:00:00.000Z",
    },
    {
      id: "auto-2026-12-10-1796823314677",
      title: "Mật Mã Thí Nghiệm Phòng Bốn Mươi Tư #shorts",
      genre: "scifi",
      storyPath: "stories/auto-2026-12-10-m-t-m-th-nghi-m-ph-ng-b-n-m-i-t-.json",
      videoId: "dJbE_1K8Sac",
      scheduledAtUTC: "2026-12-10T12:00:00Z",
      commentPosted: true,
      createdAt: "2026-12-09T13:35:14.677Z",
    },
    {
      id: "auto-2026-12-14-1797147956815",
      title: "Chuyện Gì Xảy Ra Khi Mọi Ma Sát Biến Mất Sạch Trong Mười Phút? #shorts",
      genre: "rule_bent",
      storyPath: "stories/auto-2026-12-14-chuy-n-g-x-y-ra-khi-m-i-ma-s-t-b.json",
      videoId: "4ltdSF2SyIw",
      scheduledAtUTC: "2026-12-14T12:00:00Z",
      commentPosted: true,
      createdAt: "2026-12-13T07:45:56.815Z",
    },
    {
      id: "auto-2026-12-15-1797199017307",
      title: "Sẽ Ra Sao Nếu Bạn Có Thể Thở Dưới Nước Mãi Mãi? #shorts",
      genre: "history_weird",
      storyPath: "stories/auto-2026-12-15-s-ra-sao-n-u-b-n-c-th-th-d-i-n-c.json",
      videoId: "SRfG4_jVd5U",
      scheduledAtUTC: "2026-12-15T12:00:00Z",
      commentPosted: true,
      createdAt: "2026-12-13T21:56:57.307Z",
    },
    {
      id: "auto-2026-12-18-1797530411504",
      title: "Thám Tử Số 1 Thế Giới Đấu Kẻ Nói Dối Hoàn Hảo Nhất! #shorts",
      genre: "clever_trick",
      storyPath: "stories/auto-2026-12-18-th-m-t-s-1-th-gi-i-u-k-n-i-d-i-h.json",
      videoId: "kFOWoS5K1J4",
      scheduledAtUTC: "2026-12-18T13:30:00Z",
      commentPosted: true,
      createdAt: "2026-12-17T18:00:11.504Z",
    },
    {
      id: "auto-2026-12-19-1797552396035",
      title: "Bí Ẩn Tàu Ngầm Ma Mắc Kẹt Dưới Lớp Băng Dày Chín Mét #shorts",
      genre: "science_mystery",
      storyPath: "stories/auto-2026-12-19-b-n-t-u-ng-m-ma-m-c-k-t-d-i-l-p-.json",
      videoId: "WRm5O28mx44",
      scheduledAtUTC: "2026-12-19T12:00:00Z",
      commentPosted: true,
      createdAt: "2026-12-18T00:06:36.035Z",
    },
    {
      id: "auto-2026-12-20-1797579322721",
      title: "Sẽ Ra Sao Nếu Chiếc Gương Trong Phòng Bạn Phản Chiếu Chậm Hơn 3 Giây? #shorts",
      genre: "horror",
      storyPath: "stories/auto-2026-12-20-s-ra-sao-n-u-chi-c-g-ng-trong-ph.json",
      videoId: "5yH0k_pQNUg",
      scheduledAtUTC: "2026-12-20T13:30:00Z",
      commentPosted: true,
      createdAt: "2026-12-18T07:35:22.721Z",
    },
    {
      id: "auto-2026-12-21-1797628276079",
      title: "Mọi Bóng Đen Đột Ngột Tách Khỏi Chủ Nhân Và Bắt Đầu Làm Theo Ý Mình #shorts",
      genre: "whatif",
      storyPath: "stories/auto-2026-12-21-m-i-b-ng-en-t-ng-t-t-ch-kh-i-ch-.json",
      videoId: "9WNbPnt_ydI",
      scheduledAtUTC: "2026-12-21T12:00:00Z",
      commentPosted: true,
      createdAt: "2026-12-18T21:11:16.079Z",
    },
    {
      id: "auto-2026-12-22-1797648538165",
      title: "Sẽ Ra Sao Nếu Bạn Phải Sinh Tồn 60 Ngày Trên Sân Thượng Giữa Dịch Zombie? #shorts",
      genre: "scifi",
      storyPath: "stories/auto-2026-12-22-s-ra-sao-n-u-b-n-ph-i-sinh-t-n-6.json",
      videoId: "lVRrP4YaTgk",
      scheduledAtUTC: "2026-12-22T12:00:00Z",
      commentPosted: true,
      createdAt: "2026-12-19T02:48:58.165Z",
    },
    {
      id: "auto-2026-12-23-1797751512719",
      title: "Khi Đồ Càng Nhẹ Càng Nặng Ngàn Cân Còn Két Sắt Lại Bay Lơ Lửng #shorts",
      genre: "rule_bent",
      storyPath: "stories/auto-2026-12-23-khi-c-ng-nh-c-ng-n-ng-ng-n-c-n-c.json",
      videoId: "wYw_4IemDCg",
      scheduledAtUTC: "2026-12-23T13:30:00Z",
      commentPosted: true,
      createdAt: "2026-12-20T07:25:12.719Z",
    },
    {
      id: "auto-2026-12-25-1798120301408",
      title: "Vụ Mua Lại Sân Vận Động Bằng Hai Trăm Con Gà Trống #shorts",
      genre: "history_weird",
      storyPath: "stories/auto-2026-12-25-v-mua-l-i-s-n-v-n-ng-b-ng-hai-tr.json",
      videoId: "SBrJugKQQU0",
      scheduledAtUTC: "2026-12-25T04:15:00Z",
      commentPosted: true,
      createdAt: "2026-12-24T13:51:41.408Z",
    },
    {
      id: "auto-2026-12-25-1798133684499",
      title: "IQ 1000 Đấu EQ 1000: Ai Mới Là Người Thắng Trong Cuộc Sống? #shorts",
      genre: "clever_trick",
      storyPath: "stories/auto-2026-12-25-iq-1000-u-eq-1000-ai-m-i-l-ng-i-.json",
      videoId: "eExralZmCAU",
      scheduledAtUTC: "2026-12-25T13:30:00Z",
      commentPosted: true,
      createdAt: "2026-12-24T17:34:44.499Z",
    },
    {
      id: "auto-2026-12-28-1798418667927",
      title: "Bức Ảnh Trăng Xanh Ẩn Giấu Chi Tiết Kỳ Lạ Nào? #shorts",
      genre: "science_mystery",
      storyPath: "stories/auto-2026-12-28-b-c-nh-tr-ng-xanh-n-gi-u-chi-ti-.json",
      videoId: "nE2Zyo83Xvw",
      scheduledAtUTC: "2026-12-28T04:15:00Z",
      commentPosted: false,
      createdAt: "2026-12-28T00:44:27.927Z",
    },
  ],
};

export const INITIAL_HEAL_LOG = {
  entries: [
    {
      timestamp: "2026-12-27T12:20:42.755Z",
      kind: "assets",
      target: "Đồ vật & bối cảnh 3D",
      ok: true,
      summary: "Đã kiểm tra xong, không phát hiện lỗi hình ảnh.",
      actions: [],
    },
    {
      timestamp: "2026-12-27T12:20:43.993Z",
      kind: "story",
      target: "Kịch bản giải chạy marathon",
      ok: true,
      summary: "Đã kiểm tra xong, lời kể và cảnh quay khớp nhau.",
      actions: [],
    },
  ],
};

export const INITIAL_CI_HEAL_LOG = {
  entries: [
    {
      timestamp: "2026-12-28T04:55:00.000Z",
      runId: 0,
      workflow: "all",
      kind: "unknown",
      ok: true,
      action: "clean",
      summary: "Mọi quy trình GitHub Actions mới nhất đều chạy xanh, không có lỗi cần sửa.",
    },
  ],
};

export const INITIAL_BRAIN_MEMORY = {
  version: "v43",
  updatedAt: "2026-12-28T05:40:00.000Z",
  learnedRules: [
    "Chủ đề \"rule_bent\" (1.265 lượt xem TB, 11 lượt thích) và mở đầu \"Sẽ Ra Sao Nếu ...?\" (1.289 lượt xem TB) đang hút người xem nhất trên kênh.",
  ],
  genrePerformance: {
    history_weird: { count: 1, avgViews: 1389, avgLikes: 7, score: 1704 },
    whatif: { count: 1, avgViews: 1285, avgLikes: 8, score: 1645 },
    rule_bent: { count: 1, avgViews: 1265, avgLikes: 11, score: 1760 },
    clever_trick: { count: 2, avgViews: 1149, avgLikes: 10.5, score: 1622 },
    science_mystery: { count: 1, avgViews: 1243, avgLikes: 6, score: 1513 },
    horror: { count: 2, avgViews: 1216, avgLikes: 5.5, score: 1464 },
  },
  winningHookPatterns: [
    { pattern: "Sẽ Ra Sao Nếu ...?", avgViews: 1289 },
    { pattern: "Chuyện Gì Xảy Ra Khi ...?", avgViews: 1265 },
    { pattern: "Bí Ẩn [Sự Vật Kỳ Lạ]", avgViews: 1243 },
  ],
};

export const INITIAL_EVOLUTION_BRIEFS = {
  updatedAt: "2026-12-27T10:36:10.397Z",
  freshViralIdeas: [
    {
      genre: "rule_bent",
      title: "Chạy Nước Rút Về Đích Đội Lùi Để Nhận Cúp Vàng Gấp Đôi!",
      hook: "Tại sao nhà vô địch giải chạy lại chọn chạy giật lùi về đích?",
    },
    {
      genre: "whatif",
      title: "Chiếc Đồng Hồ Bấm Giờ Quay Ngược Khiến Cả Đường Đua Phải Chạy Lùi",
      hook: "Đồng hồ đếm ngược bỗng đảo chiều khiến ai cũng phải chạy ngược lại!",
    },
    {
      genre: "clever_trick",
      title: "Bình Nước Thể Thao Phun Bọt Khi Chạy Quá Tốc Độ",
      hook: "Cứ vượt quá tốc độ là bình nước trên tay lại phun bọt xà phòng!",
    },
    {
      genre: "rule_bent",
      title: "Vạch Đích Bỗng Tự Động Trượt Lùi Khi Có Người Sắp Chạm Tới",
      hook: "Mỗi khi sắp chạm tay vào vạch đích, nó lại tự động lùi ra xa!",
    },
  ],
};

export const INITIAL_EVOLUTION_LOG = {
  entries: [
    {
      timestamp: "2026-12-27T10:36:22.417Z",
      kind: "location",
      summary: "Thêm bối cảnh mới: Đại lộ chạy đêm với khán đài lớn và hàng rào thoáng rộng.",
      verified: true,
    },
    {
      timestamp: "2026-12-27T10:37:11.290Z",
      kind: "code",
      summary: "Thêm hiệu ứng giọt mồ hôi văng theo cung tròn quanh đầu khi nhân vật chạy nhanh.",
      verified: true,
    },
    {
      timestamp: "2026-12-27T10:36:10.398Z",
      kind: "research",
      summary: "Nghiên cứu xong cách giữ người xem và gợi ý 6 ý tưởng truyện mới.",
      verified: true,
    },
  ],
};

export const INITIAL_TRENDS = {
  version: "v41",
  updatedAt: "2026-12-27T14:25:00.000Z",
  counts: { shortsSignals: 14, vnScienceNews: 8, vnTrends: 2, usTrends: 6, ytPopularVN: 0, ownChannelAnalyzed: 0 },
  winningPatterns: [
    "Chuyện kể 1 biến cố bất ngờ",
    "Giải mã cơ chế / Mẹo bất ngờ",
    "Mở câu hỏi tò mò (Tại sao?)",
  ],
  hotShorts: [
    { channel: "Ricks Clips", title: "The Instinct That Makes You Crash", views: 15000000, viewsText: "15 triệu lượt xem", patternNote: "Chuyện kể 1 biến cố bất ngờ" },
    { channel: "Ricks Clips", title: "How One Cart Stopped an Entire Army", views: 12000000, viewsText: "12 triệu lượt xem", patternNote: "Giải mã cơ chế / Mẹo bất ngờ" },
    { channel: "Zack D. Films", title: "How Spider-Man’s Tray Scene Was Filmed", views: 10000000, viewsText: "10 triệu lượt xem", patternNote: "Giải mã cơ chế / Mẹo bất ngờ" },
    { channel: "Ricks Clips", title: "How Mine Salting Worked", views: 9000000, viewsText: "9 triệu lượt xem", patternNote: "Giải mã cơ chế / Mẹo bất ngờ" },
  ],
  trendingSignals: [
    { source: "sci_vn", title: "AI phát hiện chi tiết bị bỏ qua 58 năm trong ảnh Apollo 8", meta: "Tin khoa học VN", genreHint: "science_mystery" },
    { source: "sci_vn", title: "'Khói đóng băng' chịu nhiệt 1.000 độ C", meta: "Tin khoa học VN", genreHint: "science_mystery" },
    { source: "sci_vn", title: "'Kính hiển vi' tạo tia X sáng gấp 1.000 tỷ lần Mặt Trời", meta: "Tin khoa học VN", genreHint: "science_mystery" },
  ],
  viralIdeaQueue: [
    { genre: "clever_trick", title: "Màn Lách Luật Khiến Cả Tiệm Phải Đứng Hình!", hook: "Một vị khách nghĩ ra mẹo cực dị để khỏi phải trả tiền, ai ngờ chủ tiệm còn cao tay hơn.", score: 92, reason: "Mô-típ từ video 15 triệu lượt xem." },
    { genre: "rule_bent", title: "Luật Lệ Kỳ Lạ: Ai Ngáp Một Cái Mất Ngay 50 Nghìn!", hook: "Sáng nay cả phố bỗng áp dụng một luật kỳ quặc: cứ ngáp là ví tự động bay tiền.", score: 88, reason: "Mở đầu hài hước, dễ hiểu khi tắt tiếng." },
    { genre: "science_mystery", title: "Sự Thật Lạ: 'Khói đóng băng' chịu nhiệt 1.000 độ C", hook: "Có một phát hiện mới nghe như chuyện đùa: 'Khói đóng băng' chịu nhiệt 1.000 độ C.", score: 84, reason: "Bám trực tiếp tin khoa học nổi bật tại Việt Nam." },
  ],
  ownChannelTop: [
    { videoId: "SRfG4_jVd5U", title: "Sẽ Ra Sao Nếu Bạn Có Thể Thở Dưới Nước Mãi Mãi?", genre: "history_weird", views: 1389, likes: 7 },
    { videoId: "9WNbPnt_ydI", title: "Mọi Bóng Đen Đột Ngột Tách Khỏi Chủ Nhân Và Bắt Đầu Làm Theo Ý Mình", genre: "whatif", views: 1285, likes: 8 },
    { videoId: "4ltdSF2SyIw", title: "Chuyện Gì Xảy Ra Khi Mọi Ma Sát Biến Mất Sạch Trong Mười Phút?", genre: "rule_bent", views: 1265, likes: 11 },
    { videoId: "WRm5O28mx44", title: "Bí Ẩn Tàu Ngầm Ma Mắc Kẹt Dưới Lớp Băng Dày Chín Mét", genre: "science_mystery", views: 1243, likes: 6 },
    { videoId: "U7xPranEsUE", title: "Đừng Bấm Tầng 13 Lúc 3 Giờ Sáng — Bạn Có Thấy Bóng Đen Ở Giây Đầu?", genre: "horror", views: 1242, likes: 6 },
  ],
};

export const INITIAL_GROWTH_LOG = {
  version: "v48",
  updatedAt: "2026-12-28T06:28:00.000Z",
  lastRunSummary: "Đã sẵn sàng theo dõi bình luận, lượt xem và thử tiêu đề dự phòng mỗi 2 giờ.",
  medianViews: 1265,
  videosChecked: 0,
  commentsPostedThisRun: 0,
  titlesSwappedThisRun: 0,
  trackedVideos: [],
  entries: [
    {
      at: "2026-12-28T06:28:00.000Z",
      action: "stats_checked",
      summary: "Hệ thống tự đăng bình luận mở màn và tự thử tiêu đề khác khi video ít lượt xem đã sẵn sàng.",
    },
  ],
};
