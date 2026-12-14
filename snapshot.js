// Dữ liệu ảnh chụp kênh mới nhất (chỉ chứa thông tin công khai của kênh, không chứa mật khẩu hay khóa bí mật)

export const REPO_OWNER = "ngongogiabao11-commits";
export const REPO_NAME = "moi-toi-mot-chuyen-bot";
export const AUTOPILOT_WORKFLOW_FILE = "daily-youtube-autopilot.yml";
export const ENGAGEMENT_WORKFLOW_FILE = "post-publish-engagement.yml";

export const GENRES = [
  { id: "auto", label: "Tự xoay vòng thông minh (7 chủ đề)", short: "Tự chọn", desc: "Máy tự chọn chủ đề mới lạ, không lặp lại" },
  { id: "rule_bent", label: "Thế Giới Lệch Một Luật", short: "Lệch 1 Luật", desc: "Bộ ba Tít – Mây – Nút xử lý quy luật đời thường bị bẻ cong" },
  { id: "history_weird", label: "Lịch Sử Kỳ Dị Có Thật", short: "Lịch Sử Lạ", desc: "Chuyện có thật ngoài đời khó tin như bịa" },
  { id: "whatif", label: "Giả Tưởng Sẽ Ra Sao Nếu", short: "Giả Tưởng", desc: "Kịch bản giả định độc lạ, cuốn hút" },
  { id: "clever_trick", label: "Mánh Khóe & Phản Đòn", short: "Mánh Khóe", desc: "Trí thông minh lách luật lật ngược tình thế hả hê" },
  { id: "science_mystery", label: "Bí Ẩn Khoa Học & Sinh Tồn", short: "Khoa Học", desc: "Hiện tượng kỳ lạ & cách giải mã vật lý cực hay" },
  { id: "scifi", label: "Khoa Học Viễn Tưởng", short: "Viễn Tưởng", desc: "Công nghệ tương lai, du hành thời gian, robot đời thường" },
  { id: "horror", label: "Kinh Dị Bí Ẩn Đêm Khuya", short: "Kinh Dị", desc: "Truyện bí ẩn có cú lật thông minh lúc đêm muộn" },
];

export const IDEA_SUGGESTIONS = [
  {
    genre: "rule_bent",
    text: "Sẽ ra sao nếu mọi đồ vật nhẹ hơn cái cốc bỗng nặng gấp 100 lần trong 10 phút?",
  },
  {
    genre: "whatif",
    text: "Sẽ ra sao nếu mỗi lần bạn nói thật lòng, trên đầu lại hiện ra số tiền bạn đang nghĩ tới?",
  },
  {
    genre: "clever_trick",
    text: "Chủ quán cà phê đặt luật kỳ lạ để đuổi khách ngồi lì, ai ngờ một anh sinh viên lách luật ăn lời ngược",
  },
  {
    genre: "science_mystery",
    text: "Vì sao một ngôi làng trên núi có thể khiến quả bóng lăn ngược lên dốc mà không ai đẩy?",
  },
];

export const INITIAL_CONFIG = {
  enabled: true,
  mode: "auto_24_7",
  productionMode: "continuous_24_7",
  targetBufferVideos: 7,
  videosPerDay: 1,
  publishSlotsVN: ["19:00", "20:30", "11:15"],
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
  autoRetryOnFail: true,
  maxDailyRetries: 3,
  autoCommentAfterPublish: true,
  queue: [],
  updatedAt: "2026-12-14T05:20:00.000Z",
};

export const INITIAL_HISTORY = {
  entries: [
    {
      id: "nh06-tang-13-luc-3-gio-sang",
      slug: "ng-b-m-t-ng-13-l-c-3-gi-s-ng-ho-t-h-nh-kinh-d-3d-shorts",
      title: "Đừng Bấm Tầng 13 Lúc 3 Giờ Sáng — Bạn Có Thấy Bóng Đen Ở Giây Đầu? #shorts",
      genre: "horror",
      source: "gemini-free",
      storyPath: "stories/nh06-tang-13-luc-3-gio-sang-9x16.json",
      videoId: "U7xPranEsUE",
      scheduledAtUTC: "2026-12-09T13:30:00.000Z",
      scheduledAtVN: "2026-12-09T20:30:00+07:00",
      pendingComment:
        "Ai xem hết rồi thử kéo lại đúng giây 0:01 nhìn góc phải phía sau lưng Minh trong thang máy xem có thấy BÓNG ĐEN đứng đợi sẵn từ đầu không?!",
      commentPosted: true,
      commentId: "UgzTZj04PnBMs7q5F4N4AaABAg",
      createdAt: "2026-12-08T15:43:44.754Z",
    },
    {
      id: "e001-moi-nhip-tim-20k",
      slug: "e001-moi-nhip-tim-20k",
      title: "Sẽ Ra Sao Nếu Mỗi Lần Tim Đập, Bạn Lại Có Thêm 20.000 Đồng?",
      genre: "whatif",
      source: "gemini-free",
      storyPath: "stories/e001-moi-nhip-tim-20k.json",
      videoId: "wEBwtzSe_qw",
      scheduledAtUTC: "2026-12-10T13:00:00.000Z",
      scheduledAtVN: "2026-12-10T20:00:00+07:00",
      commentPosted: true,
      createdAt: "2026-12-09T06:00:00.000Z",
    },
    {
      id: "auto-2026-12-10-1796823314677",
      slug: "m-t-m-th-nghi-m-ph-ng-b-n-m-i-t-shorts",
      title: "Mật Mã Thí Nghiệm Phòng Bốn Mươi Tư #shorts",
      genre: "scifi",
      source: "gemini-free",
      storyPath: "stories/auto-2026-12-10-m-t-m-th-nghi-m-ph-ng-b-n-m-i-t-.json",
      videoId: "dJbE_1K8Sac",
      scheduledAtUTC: "2026-12-10T12:00:00Z",
      scheduledAtVN: "2026-12-10T19:00:00+07:00",
      pendingComment:
        "Bạn có kịp phát hiện chi tiết bất thường ngay ở giây đầu tiên không?! Thử kéo lại 0:01 kiểm tra rồi bình luận bên dưới nhé!",
      commentPosted: true,
      createdAt: "2026-12-09T13:35:14.677Z",
      commentId: "Ugwfci0gxeJB_lxRNWh4AaABAg",
    },
    {
      id: "auto-2026-12-14-1797147956815",
      slug: "chuy-n-g-x-y-ra-khi-m-i-ma-s-t-bi-n-m-t-s-ch-trong-m-i-ph-t-",
      title: "Chuyện Gì Xảy Ra Khi Mọi Ma Sát Biến Mất Sạch Trong Mười Phút? #shorts",
      genre: "rule_bent",
      source: "gemini-free",
      storyPath: "stories/auto-2026-12-14-chuy-n-g-x-y-ra-khi-m-i-ma-s-t-b.json",
      videoId: "4ltdSF2SyIw",
      scheduledAtUTC: "2026-12-14T12:00:00Z",
      scheduledAtVN: "2026-12-14T19:00:00+07:00",
      pendingComment:
        "Nếu quy luật này bị lệch thật ngoài đời, bạn sẽ tận dụng giống Tít, cố sửa giống Mây hay cứ kệ như Nút?! Gợi ý quy luật tập sau bên dưới nhé!",
      commentPosted: false,
      createdAt: "2026-12-13T07:45:56.815Z",
    },
    {
      id: "auto-2026-12-15-1797199017307",
      slug: "s-ra-sao-n-u-b-n-c-th-th-d-i-n-c-m-i-m-i-shorts",
      title: "Sẽ Ra Sao Nếu Bạn Có Thể Thở Dưới Nước Mãi Mãi? #shorts",
      genre: "history_weird",
      source: "script-bank-100",
      episodeId: "E031",
      storyPath: "stories/auto-2026-12-15-s-ra-sao-n-u-b-n-c-th-th-d-i-n-c.json",
      videoId: "SRfG4_jVd5U",
      scheduledAtUTC: "2026-12-15T12:00:00Z",
      scheduledAtVN: "2026-12-15T19:00:00+07:00",
      pendingComment:
        "Nếu thở dưới nước mãi mãi, bạn đi tìm kho báu Titanic (A) hay xây nhà dưới đáy biển sống luôn (B)? Comment!",
      commentPosted: false,
      createdAt: "2026-12-13T21:56:57.307Z",
    },
  ],
};
