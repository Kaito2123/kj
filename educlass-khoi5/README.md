# EduClass — Quản lý lớp học thông minh (Khối 5 · TH Võ Thị Sáu)

Gói thư mục hoàn chỉnh quản lý **16 lớp Khối 5 (680 học sinh)**, lọc điểm Excel/Google Forms đa cột Test (7 Chủ đề · 12 Bài Test · Thang 1000), điểm danh hộp tick 35 tuần, điểm cộng thưởng, Thời khóa biểu Live 62 tiết, phân quyền bảo mật 3 cấp (SHA-256) và đồng bộ 8 sheet Google Sheets.

---

## Cấu trúc thư mục đóng gói (`educlass-khoi5/`)

```text
educlass-khoi5/
├── 1_Chay_Ngay_Khong_Can_NodeJS.bat   # Bấm đúp chạy ngay trên mọi máy Windows (không cần Node.js)
├── 2_Chay_Dev_Vite_NodeJS.bat         # Bấm đúp cài thư viện & chạy Vite Dev Server (khi đã có Node.js)
├── 3_Dong_Goi_Production_Vite.bat     # Bấm đúp build thư mục dist/ tối ưu để đưa lên hosting
├── standalone.html                    # Bản chạy độc lập (tự động đồng bộ từ src/App.jsx)
├── serve-standalone.ps1               # Local HTTP Server nhẹ tích hợp sẵn trên Windows
├── index.html                         # Entry HTML cho Vite
├── package.json                       # Khai báo thư viện React 18, Tailwind v4, Recharts, Lucide, SheetJS, Firebase
├── vite.config.js                     # Cấu hình Vite + Tailwind CSS v4
├── vercel.json                        # Cấu hình deploy nhanh lên Vercel
├── .env.example                       # Mẫu cấu hình biến môi trường Firebase
├── .gitignore                         # Cấu hình bỏ qua file tạm khi dùng Git
├── public/
│   └── favicon.svg                    # Biểu tượng EduClass
├── src/
│   ├── App.jsx                        # Toàn bộ mã nguồn 11 phân hệ + Xác thực 3 cấp SHA-256
│   ├── main.jsx                       # Điểm khởi chạy React
│   └── index.css                      # Cấu hình Tailwind CSS v4 & giao diện thanh cuộn
├── scripts/
│   └── sync-standalone.ps1            # Script đồng bộ tự động từ src/App.jsx sang standalone.html
└── google-apps-script/
    └── Code.gs                        # Mã Google Apps Script tạo & đồng bộ đủ 8 Sheet trên Google Sheets
```

---

## Mật khẩu mặc định của 3 cấp phân quyền (Mã hóa SHA-256)

Khi mở ứng dụng hoặc chuyển đổi vai trò, hệ thống bắt buộc nhập đúng mật khẩu của cấp tương ứng:

| Cấp phân quyền | Mật khẩu mặc định | Quyền hạn chính |
| :--- | :--- | :--- |
| **Admin** | `admin@2026` | Toàn quyền hệ thống, đổi mật khẩu cả 3 cấp, khôi phục & đặt lại CSDL |
| **Giáo viên** | `gv@2026` | Nhập điểm Excel, sửa sổ điểm, quản lý học sinh & lớp, điểm danh, TKB |
| **Trợ giảng** | `tg@2026` | Xem bảng điểm, tra cứu học sinh, điểm danh & ghi nhận điểm cộng |

> **Đổi mật khẩu:** Sau khi đăng nhập bằng cấp **Admin**, vào mục **Cài đặt → Quản lý mật khẩu 3 cấp phân quyền** để đặt mật khẩu riêng cho từng cấp.

---

## Hướng dẫn sử dụng nhanh

### Cách 1: Chạy ngay trên máy phòng máy / USB (Không cần cài đặt Node.js)
- Bấm đúp vào **`1_Chay_Ngay_Khong_Can_NodeJS.bat`** (hoặc mở trực tiếp **`standalone.html`** bằng Google Chrome / Microsoft Edge).
- Trình duyệt sẽ tự động mở địa chỉ `http://localhost:5173/`.

### Cách 2: Phát triển & đóng gói chuẩn Vite + React + Tailwind v4
1. Cài đặt Node.js LTS (chỉ làm 1 lần):
   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
2. Bấm đúp **`2_Chay_Dev_Vite_NodeJS.bat`** (hoặc gõ `npm install` rồi `npm run dev`).
3. Để xuất bản web tĩnh (`dist/`) đưa lên Vercel / Netlify / Firebase Hosting: bấm đúp **`3_Dong_Goi_Production_Vite.bat`** (hoặc gõ `npm run build`).
4. Sau khi chỉnh sửa `src/App.jsx`, chạy `npm run sync:standalone` để cập nhật luôn file `standalone.html`.

---

## Lưu trữ dữ liệu & Sao lưu

- **Mặc định (Lưu cục bộ `localStorage`)**: Mọi thay đổi được lưu tự động ngay trên trình duyệt, không bị mất khi tải lại trang (`F5`). Cuối buổi dạy có thể vào **Cài đặt → Sao lưu toàn bộ CSDL (.json)** hoặc **Google Sheets → Tải bộ 8 Sheet (.xlsx)** để lưu dự phòng.
- **Đồng bộ đám mây Firebase (Tùy chọn)**: Đổi tên `.env.example` thành `.env` và điền thông số dự án Firebase của bạn.
