# AppScanner — Mobile Game Market Intelligence

Web app nghiên cứu thị trường **Mobile Games** (Google Play & Apple App Store) chạy miễn phí trên **GitHub Pages + GitHub Actions** (và sẵn sàng mở rộng với **Cloudflare Pages / Workers**).

## Tính năng chính
- **Daily Report**: Báo cáo thị trường tự động mỗi sáng (khoảng 8:00 GMT+7) gồm KPI, game mới bứt phá, game tăng tốc mạnh nhất, các ngách có điểm cơ hội cao nhất và tùy chọn tóm tắt bằng **Gemini / OpenAI API**.
- **New Releases**: Theo dõi game mới phát hành (14 / 30 / 60 / 90 ngày) lọc theo OS, thị trường, thể loại và tốc độ tăng rating.
- **Trending & Charts**: Top Free, Top Grossing, Biggest Movers cùng ước tính lượt tải/doanh thu và biểu đồ lịch sử theo ngày.
- **Niche Finder (Blue Ocean Matrix)**: Ma trận 2x2 *Demand vs. Competition*, chỉ số Newcomer %, Indie %, Quality Gap và tổng hợp phàn nàn từ review người chơi.
- **Explorer & Watchlist**: Tìm kiếm toàn bộ dữ liệu, so sánh tối đa 3 game, lưu Watchlist cá nhân và xuất CSV.

## Chạy local
```bash
npm install
npm run crawl:quick   # Crawl nhanh dữ liệu thật từ Google Play & App Store
npm run dev           # Mở dashboard tại http://localhost:5173
```

## Triển khai miễn phí qua GitHub Pages + Actions
1. Push repository lên GitHub.
2. Vào **Settings → Pages → Source** chọn **GitHub Actions**.
3. (Tùy chọn) Vào **Settings → Secrets and variables → Actions** thêm `GEMINI_API_KEY` (hoặc `OPENAI_API_KEY`) để Daily Report tự động có phần nhận định chuyên sâu bằng AI.
4. Workflow `.github/workflows/daily-crawl-and-deploy.yml` sẽ tự động crawl hằng ngày, đặt lịch `17:47 UTC` (`00:47` GMT+7) vì GitHub thường khởi chạy trễ 6–7 tiếng, và deploy bản mới lên GitHub Pages.

## Triển khai qua Cloudflare (Tùy chọn)
- **Cloudflare Pages**: Kết nối repo GitHub, đặt Build command = `npm run build`, Output directory = `dist`.
- **Cloudflare Worker**: Thư mục `cloudflare/` chứa sẵn proxy mẫu (`worker.ts`, `wrangler.toml`) để tra cứu live iTunes API nếu cần.

## Cách ước tính lượt tải & doanh thu
Mọi con số đều là **ước tính**, không phải số liệu chính thức của Store.
- Game có hạng Top Free / Top Grossing: ước tính theo thứ hạng tại từng nước.
- Game không có hạng: ước tính theo tốc độ tăng rating, và không vượt quá mức của hạng #100 tại nước đó.
- Google Play chỉ công bố rating và lượt cài **toàn cầu**, nên game Android không có hạng được nhân với tỉ trọng giả định của từng nước (`ANDROID_GLOBAL_SHARE` trong `scripts/analytics/estimator.ts`).

Riêng game Android còn có **lượt tải thật** (toàn cầu), lấy từ bộ đếm của Google Play và tính trung bình tối đa 7 ngày. Xem ở tab "Tải thật" và "Tăng nhanh" trong trang Xu hướng. Chạy `npm run backfill:installs` để điền số này từ các snapshot đã lưu.

Sau khi đổi công thức, chạy `npm run recalc` để tính lại toàn bộ lịch sử từ `data/snapshots/`.
