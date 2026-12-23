# AppScanner — Mobile Game Market Intelligence

Web app nghiên cứu thị trường **Mobile Games** (Google Play & Apple App Store) chạy miễn phí trên **GitHub Pages + GitHub Actions** (và sẵn sàng mở rộng với **Cloudflare Pages / Workers**).

## Tính năng chính
- **Daily Report**: Báo cáo thị trường tự động mỗi sáng (8:00 GMT+7) gồm KPI, game mới bứt phá, game tăng tốc mạnh nhất, spotlight ngách Blue Ocean và tùy chọn tóm tắt bằng **Gemini / OpenAI API**.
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
4. Workflow `.github/workflows/daily-crawl-and-deploy.yml` sẽ tự động crawl hằng ngày lúc `01:00 UTC` (`08:00` GMT+7) và deploy bản mới lên GitHub Pages.

## Triển khai qua Cloudflare (Tùy chọn)
- **Cloudflare Pages**: Kết nối repo GitHub, đặt Build command = `npm run build`, Output directory = `dist`.
- **Cloudflare Worker**: Thư mục `cloudflare/` chứa sẵn proxy mẫu (`worker.ts`, `wrangler.toml`) để tra cứu live iTunes API nếu cần.
