import React, { useState, useEffect, useMemo } from 'react';
import {
  Home, Users, FolderKanban, FileSpreadsheet, BookOpen, CheckSquare,
  Star, Calendar, BarChart3, Cloud, Settings, Menu, X, ChevronLeft,
  ChevronRight, Search, Plus, Upload, Download, CheckCircle2, AlertTriangle,
  XCircle, ArrowRightLeft, RefreshCw, Check, Info, Sparkles, Lock,
  Copy, Trash2, Bell, Crown, Headphones, GraduationCap, ChevronDown, Pencil, RotateCcw,
  Shield, KeyRound, Eye, EyeOff, LogOut
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, onSnapshot } from 'firebase/firestore';
import * as XLSXModule from 'xlsx';

if (typeof window !== 'undefined' && !window.XLSX && XLSXModule) {
  window.XLSX = XLSXModule.default || XLSXModule;
}

const LOCAL_STORAGE_KEY = 'educlass_khoi5_store_v2';
const AUTH_SESSION_KEY = 'educlass_auth_session_v2';

// ============================================================================
// 0. MÃ HÓA MẬT KHẨU SHA-256 THUẦN JS & CẤU HÌNH 3 CẤP PHÂN QUYỀN
// ============================================================================
function sha256Hex(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const utf8 = unescape(encodeURIComponent(String(ascii)));
  const asciiBitLength = utf8.length * 8;

  let hash = sha256Hex._h || [];
  const k = sha256Hex._k || [];
  let primeCounter = k.length;

  if (!primeCounter) {
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    sha256Hex._h = hash.slice();
    sha256Hex._k = k;
  } else {
    hash = sha256Hex._h.slice();
  }

  let str = utf8 + '\x80';
  while ((str.length % 64) - 56) str += '\x00';
  for (let i = 0; i < str.length; i++) {
    const j = str.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0, 8);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
      hash.length = 8;
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

function hashRolePassword(role, plainPassword) {
  return sha256Hex(`educlass_v2_salt::${role}::${String(plainPassword ?? '')}`);
}

const ROLE_CONFIGS = [
  {
    id: 'Admin',
    title: 'Quản trị viên (Admin)',
    desc: 'Toàn quyền hệ thống, đổi mật khẩu các cấp, sao lưu & khôi phục CSDL.',
    defaultUser: 'GV. Lê Minh Triệu',
    badgeCls: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  {
    id: 'Giáo viên',
    title: 'Giáo viên bộ môn',
    desc: 'Nhập điểm Excel, sửa sổ điểm, quản lý học sinh/lớp, điểm danh & TKB.',
    defaultUser: 'Thầy Hồng Phúc',
    badgeCls: 'bg-blue-100 text-[#1a73e8] border-blue-200',
  },
  {
    id: 'Trợ giảng',
    title: 'Trợ giảng lớp học',
    desc: 'Xem bảng điểm, tra cứu học sinh, điểm danh & ghi nhận điểm cộng.',
    defaultUser: 'Trợ giảng Tin học',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
];

const STAFF_SUGGESTIONS = [
  'GV. Lê Minh Triệu',
  'Thầy Hồng Phúc',
  'Thầy Lộc',
  'Cô Mẫu',
  'Trợ giảng Tin học',
];

function getInitialsFromName(name) {
  const cleaned = String(name || '')
    .replace(/^(GV\.|Thầy|Cô)\s*/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return (cleaned.slice(0, 2) || 'EC').toUpperCase();
}

function buildDefaultRolePasswordHashes() {
  return {
    'Admin': hashRolePassword('Admin', 'admin@2026'),
    'Giáo viên': hashRolePassword('Giáo viên', 'gv@2026'),
    'Trợ giảng': hashRolePassword('Trợ giảng', 'tg@2026'),
  };
}

function verifyRolePassword(store, role, plainPassword) {
  const hashes = store?.settings?.rolePasswordHashes || buildDefaultRolePasswordHashes();
  const expected = hashes[role] || buildDefaultRolePasswordHashes()[role];
  if (!expected) return false;
  return hashRolePassword(role, plainPassword) === expected;
}

function loadSavedAuthSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && ['Admin', 'Giáo viên', 'Trợ giảng'].includes(parsed.role)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// 1. KHỞI TẠO FIREBASE AN TOÀN (HỖ TRỢ BIẾN MÔI TRƯỜNG VITE & BIẾN TOÀN CỤC)
// ============================================================================
let fbApp = null;
let fbAuth = null;
let fbDb = null;

const runtimeEnv = (typeof window !== 'undefined' && window.__EDUCLASS_ENV__) || {};
const appId =
  typeof __app_id !== 'undefined'
    ? __app_id
    : runtimeEnv.VITE_EDUCLASS_APP_ID || 'educlass-khoi5-default';

function resolveFirebaseConfig() {
  if (typeof __firebase_config !== 'undefined' && __firebase_config) {
    return typeof __firebase_config === 'string' ? JSON.parse(__firebase_config) : __firebase_config;
  }
  if (runtimeEnv.VITE_FIREBASE_CONFIG) {
    return JSON.parse(runtimeEnv.VITE_FIREBASE_CONFIG);
  }
  if (runtimeEnv.VITE_FIREBASE_API_KEY && runtimeEnv.VITE_FIREBASE_PROJECT_ID) {
    return {
      apiKey: runtimeEnv.VITE_FIREBASE_API_KEY,
      authDomain: runtimeEnv.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: runtimeEnv.VITE_FIREBASE_PROJECT_ID,
      storageBucket: runtimeEnv.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: runtimeEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: runtimeEnv.VITE_FIREBASE_APP_ID,
    };
  }
  return null;
}

try {
  const firebaseConfig = resolveFirebaseConfig();
  if (firebaseConfig) {
    fbApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    fbAuth = getAuth(fbApp);
    fbDb = getFirestore(fbApp);
  }
} catch (err) {
  console.warn('Firebase chưa được cấu hình, chạy chế độ cục bộ (localStorage):', err);
}

// ============================================================================
// 2. DỮ LIỆU GỐC 16 LỚP KHỐI 5 (5/1 → 5/16 · ĐẦY ĐỦ 680 HỌC SINH)
// ============================================================================
const BASE_ROSTERS_RAW = {
  "5/1":["Nguyễn Đông A","Trần Ngọc Bảo An","Bùi Hoàng Bảo Anh","Nguyễn Minh Anh","Lê Hoàng Thiên Ân","Trịnh Quốc Bảo","Lưu Ngọc Diệp","Cao Đăng Dũng",["Nguyễn Thành Đạt","Đã nghỉ"],"Hoàng Thế Hải","Hà Khang Hào","Dương Khánh Hân","Trần Ngọc Bảo Hân","Đỗ Đăng Hiếu","Hồ Võ Gia Huy","Trần Lâm Gia Huy","Trần Tuấn Khải","Dương Phúc Khang","Cao Văn Khánh","Nguyễn Phúc Khánh","Cao Văn Khôi","Ngô Anh Khôi","Trang Anh Khôi","Trần Đỗ Anh Khôi","Vũ Thảo Linh","Trần Ngọc Nhã Mi","Lâm Bảo Minh","Phạm Anh Minh","Lê Hoàng Nam",["Lê Hồ Phương Nam","Đã nghỉ"],"Nguyễn Trần Thu Ngân","Phạm Bảo Ngọc","Nguyễn Đỗ Thiện Nhân","Phan Vũ Thảo Như","Huỳnh Nhật Phong","Nguyễn Thiện Phúc","Huỳnh Đông Phương","Nguyễn Lê Minh Quân",["Nguyễn Hoàng Hà Quyên","Đã nghỉ (trống STT T12)","—"],["Nguyễn Thị Minh Thư","Đã nghỉ"],"Phan Đình Tiến","Trương Trọng Tín","Vũ Ngọc Bảo Trâm","Nguyễn Anh Tuấn","Nguyễn Vũ Ngọc Tuyền","Nguyễn Xuân An Tường","Lê Phương Uyên","Nguyễn Bảo Na Vy"],
  "5/2":["Hồ Bảo An","Nguyễn Đan Anh","Nguyễn Ngọc Quỳnh Anh","Phạm Nguyễn Hoàng Anh","Cao Gia Ân","Nguyễn Thanh Ân","Vũ Anh Bảo","Bùi An Bình","Nguyễn Thế Danh","Nguyễn Phùng Dũng","Nguyễn Thành Đạt","Lương Thanh Hải","Nguyễn Trần Gia Hân","Lê Đình Gia Huy","Vũ Đức Huy","Nguyễn Gia Khánh","Lê Hoàng Sỹ Khiêm","Vi Huỳnh Anh Khoa","Võ Minh Khôi","Nguyễn Ngọc Minh Khuê","Nguyễn Khánh Ly","Lê Nhật Quang Minh","Lê Ngọc Trà My","Phùng Ngọc Bảo Nghi","Trần Ánh Ngọc","Trương Thảo Nhi","Võ Khánh Như","Nguyễn Tấn Phát","Thạch Thiên Phú","Nguyễn Xuân Phúc","Vũ Hồng Phúc","Nguyễn Hoàng Quân","Nguyễn Việt Minh Quân","Nguyễn Như Quỳnh","Hoàng Thiên","Tạ Minh Thiên","Vũ Quốc Thiên","Phạm Thanh Thư","Nguyễn Trung Tín","Ngô Bảo Trân","Nguyễn Đức Trí","Mai Anh Tuấn","Lê Nguyễn Anh Tùng","Nguyễn Vũ Cát Tường","Lê Trần Nhã Uyên"],
  "5/3":["Lê Huỳnh Khánh An","Trần Lê Thùy An","Đậu Hoàng Vân Anh","Nguyễn Hoàng Tuấn Anh","Nguyễn Phạm Kim Anh","Thái Trâm Anh","Nguyễn Ngọc Gia Ân","Trần Gia Ân","Vũ Hoàng Thiên Bảo","Trương Công Tiến Đạt","Ngô Trí Hải","Lê Ngọc Hân","Trần Nguyễn Bảo Hân","Nguyễn Mai Trọng Hiếu","Lâm Vĩnh Hưng","Lê Nguyên Khang","Phạm Sơn Duy Khang","Phùng Thiện Khiêm","Hồ Nam Khôi","Nguyễn Duy Khôi","Võ Minh Khôi","Nguyễn Khánh Chi Mai","Phạm Hoàng Minh","Đỗ Ngọc Tố My","Phạm Hoàn Mỹ",["Phạm Nguyễn Thành Nhân (x)","Đã nghỉ"],["Trương Yến Nhi (x)","Đã nghỉ"],"Vũ Lam Ngọc Nhi","Hoàng Vĩnh Phúc",["Phạm Thiên Phúc (x)","Đã nghỉ"],"Trần Ngọc Thiên Phúc","Nguyễn Anh Quốc","Phan Sỹ Quốc",["Võ Ngọc Bảo Quyên (x)","Đã nghỉ"],"Nguyễn Ngọc Thiên Thanh","Nguyễn Duy Thắng","Nguyễn Công Gia Thịnh","Nguyễn Yến Trang","Nguyễn Ngọc Bảo Trân","Võ Quốc Trí","Lương Nhã Uyên","Huỳnh Ngọc Ánh Vi","Nguyễn Tú Vy"],
  "5/4":["Nguyễn Lâm Hoàng Anh","Phạm Ngọc Anh","Phạm Ngọc Bảo Anh","Uy Thiên Ân","Nguyễn Hoàng Bách","Nguyễn Hoàng Thiên Bảo","Phạm Hoàng Bảo Châu","Lê Thị Hạnh Dung","Mai Tiến Dũng","Vũ Ngọc Đạo","Huỳnh Khánh Đăng","Lê Ngọc Hân","Ngô Gia Hân","Lê Hùng Huy","Lê Gia Hưng","Cao Đăng Khoa","Lê Đăng Khoa","Lê Minh Khôi","Vũ Nguyễn Anh Khôi","Nguyễn Ngọc Lan","Võ Dương Hồng Lộc","Nguyễn Hoàng Minh","Trương Kim Ngân","Lê Trần Thảo Nguyên","Nguyễn Khoa Nguyên","Phạm Minh Nhật","Nguyễn Ngọc An Nhiên","Nguyễn Xuân Phú","Lãnh Hoàng Minh Phúc","Phùng Minh Phúc","Uy Thiên Phúc","Lê Vũ Nam Phương",["Nguyễn Lê Yến Quỳnh","Đã nghỉ"],"Lê Nguyễn Hạo Thiên","Võ Dương Hoàng Thọ","Huỳnh Ngọc Thiên Tinh","Nguyễn Thị Bảo Trâm","Nguyễn Bạch Hải Triều","Nguyễn Ngọc Nhã Uyên","Lê Bảo Vy","Trần Nguyễn Thúy Vy"],
  "5/5":["Nguyễn Khánh An","Phong Hoài An","Phan Mai Anh","Phạm Hồng Ân","Nguyễn Hoàng Bách","Lê Hải Bình","Đoàn Diệp Chi","Lại Đăng Duy","Nguyễn Lê Linh Đan","Phạm Trường Đạt","Lê Nguyễn Khả Hân","Lê Hồng Khang Hi","Huỳnh Nguyễn Minh Hoàng","Mai Tuấn Huy","Nguyễn Bá Hoàng Khang","Lê Ngọc Đăng Khoa","Trần Bảo Khôi","Phan Chí Kiên","Tiêu Ánh Kim","Nguyễn Đức Lộc","Trương Mẫn","Nguyễn Khải Minh","Nguyễn Ngọc Hải My","Phạm Hồng Phúc Nguyên","Phan Ngọc Thảo Nguyên","Huỳnh Lê An Nhiên","Phạm Phú An Nhiên","Lê Hữu Phát","Ngô Nam Phương","Nguyễn Hoàng Phương Thảo","Phạm Bá Huỳnh Thiên","Nguyễn Trang Phước Thịnh","Tưởng Tấn Toàn","Nguyễn Phương Trang","Trần Tố Uyên"],
  "5/6":["Đỗ Khánh An","Nguyễn Hoàng Anh","Phan Ngọc Bảo Anh","Cao Quốc Bảo","Nguyễn Hoàng Bảo Châu","Lê Tấn Cường","Nguyễn Đình Lê Duy","Nguyễn Vũ Minh Duyên","Lê Nguyễn Hải Đăng","Phùng Di Hân","Trần Lê Minh Hiền","Dương Quang Hiếu","Nguyễn Minh Hiếu","Đào Khả Học","Trần Minh Khang","Lê Khoa","Lê Nguyễn Minh Khôi","Nguyễn Ngọc Bảo Lam","Lê Phúc Lâm","Lê Võ Hoàng Lâm","Trần Phạm Tú Linh","Trần Quốc Khánh Minh","Võ Nguyễn Anh Minh","Mai Phương Nghi","Nguyễn Thị Kim Ngọc","Lưu Phạm Khôi Nguyên","Nguyễn Trương Mẫn Nhi","Phan Trúc Nhi","Nguyễn Tuyết Như","Nguyễn Xuân Quỳnh Như","Trần Đức Phát","Đặng Đình Gia Phúc","Trịnh Nam Phúc","Kiều Hồng Quân","Phạm Trung Quân","Hà Diễm Quỳnh","Huỳnh Ngọc Như Thảo","Trần Thiên","Nguyễn Minh Thư","Trần Ngọc Bảo Trâm","Trần Ngọc Ngân Trâm","Cao Lương Bảo Trí","Nguyễn Minh Triết","Lê Đặng Phương Trinh","Nguyễn Minh Tuyết","Nguyễn Đoàn Như Ý","Vương Ngữ Yên"],
  "5/7":["Nguyễn Minh An","Nguyễn Ngọc Khánh An","Đào Ngọc Minh Anh","Hoàng Thị Phương Anh","Võ Hồ Thiên Ân","Phạm Bảo Châu","Đặng Quỳnh Chi","Nguyễn Ngọc Quỳnh Chi","Trương Khánh Chi","Nguyễn Anh Duy","Lê Thùy Dương","Lê Minh Đạt","Nguyễn Hải Đăng","Lư Khả Hân","Vũ Ngọc Gia Hân","Phạm Hồ Đức Hiếu","Lý Gia Hưng","Huỳnh Võ Minh Khang","Đoàn Trần Ngân Khánh","Nguyễn Đăng Gia Khiêm","Lê Đăng Khôi","Phạm Tuấn Kiệt","Hồ Thái Lâm","Trần Thị Trúc Linh","Lê Nguyễn Hạo Long","Nguyễn Tuệ Minh","Nguyễn Văn Tuấn Minh","Nguyễn Hoàng Kim Ngân","Dương Lê Bảo Ngọc","Phạm Minh Ngọc","Trần Phương Thảo Nguyên","Vũ Bình Nguyên","Lê Trần Trọng Nhân",["Võ Ngọc Tâm Nhi","Đã nghỉ"],"Nguyễn Thanh Phong","Lê Thiên Phúc","Lê Hà Phương","Quách Vũ Mai Phương",["Nguyễn Trung Quân","Đã nghỉ"],"Lưu Nguyễn Ngọc Tâm","Phan Ngọc Phương Thảo",["Nguyễn Ngọc Đức Thịnh","Đã nghỉ"],"Hoàng Minh Thư","Trần Đan Thư","Trương Ngọc Thư","Huỳnh Lê Nhã Uyên","Phan Nhật Khánh Vy","Huỳnh Hoàng Yến"],
  "5/8":["Hồ Đức Phước An",["Lê Nguyễn Nhật An","Đã nghỉ"],"Trương Hoàng Ý An","Huỳnh Phương Anh","Lâm Quốc Bình","Nguyễn Quỳnh Lan Chi",["Phạm Phương Chi","Đã nghỉ"],"Nhữ Minh Chí","Lê Nguyễn Thanh Duy","Nguyễn Thái Thảo Dương","Võ Nguyên Đan","Đinh Gia Hân","Nguyễn Lê Khả Hân","Nguyễn Xuân Hiếu","Nguyễn Gia Hưng","Nguyễn Nhật Mai Ka","Nguyễn Thiện Khang","Nguyễn Ngọc Vân Khánh","Trần Anh Khoa","Phạm Tùng Lâm","Vũ Hoàng Lâm",["Phạm Hải Long","Đã nghỉ"],"Lê Quỳnh Mai","Đồng Hà My","Đặng Nguyễn Nhật Nam","Phan Ngọc Minh Ngân","Lâm Thanh Ngọc","Lê Khánh Ngọc","Nguyễn Thảo Nguyên",["Nguyễn Ngọc An Nhiên (x)","Đã nghỉ"],"Đặng Hồng Gia Phát","Nguyễn Đỗ Nhật Phong","Võ Thị Kim Phúc","Nguyễn Thức Hà Phương","Thiều Đăng Quang","Nguyễn Ngọc Minh Quân","Mai Hoàng Sơn","Nguyễn Thị Thanh Thanh","Nguyễn Huỳnh Minh Thiện","Huỳnh Ngọc Bảo Thư","Đinh Nguyễn Thảo Tiên","Đặng Ngọc Bảo Trân","Nguyễn Đào Phương Uyên","Nguyễn Sỹ Vinh"],
  "5/9":["Cao Phạm Bảo An","Vũ Ngọc Khánh An","Trịnh Quế Anh","Nguyễn Thiên Ân","Nguyễn Quốc Bảo","Mai Quỳnh Chi","Phạm Nhã Chi","Đỗ Minh Cơ","Phạm Huệ Bảo Duy","Phạm Hoàng Đăng","Lê Nguyễn Minh Hằng","Phạm Ngọc Hân","Nguyễn Trọng Hiến","Đoàn Văn Hoàng","Trần Đức Huy","Trần Gia Khang","Văn Hoàng Khang","Võ Thành Khang","Nguyễn Minh Khôi","Nguyễn Nghi Lâm","Nguyễn Phương Linh","Nguyễn Phi Long","Nguyễn Hoàng Tiên Mai","Vũ Tự Minh","Nguyễn Hà My","Võ Nguyễn Thiên Ngân","Nguyễn Thanh Ngọc","Trương Nguyễn Khôi Nguyên","Nguyễn Phạm Quỳnh Như","Ngô Thanh Phong","Đỗ Hoàng Phúc","Trương Công Phúc","Hoàng Nguyễn Hà Phương","Lý Hoàng Quân","Vũ Nguyễn Gia Quý","Nguyễn Đặng Ngọc Quyên","Đặng Hà Thanh","Nguyễn Đức Thiện","Nguyễn Anh Thư","Võ Lê Kim Tiên","Nguyễn Ngọc Bảo Trâm","Lê Nguyễn Bảo Trân","Đinh Đức Trí","Nguyễn Lê Ngọc Tuyền","Nguyễn Hòa Bảo Vy","Nguyễn Ngọc Thiên Ý","Phạm Như Ý"],
  "5/10":["Nguyễn Ngọc Bảo An","Lê Hoàng Anh",["Phan Ngọc Bảo Anh","Đã nghỉ"],"Nguyễn An Bình","Nguyễn Khánh Duy","Hà Vương Thùy Dương","Nguyễn Đình Hải Đăng","Huỳnh Hào","Nguyễn Trần Nhã Hân","Phan Huy Hoàng","Phan Tuấn Hùng",["Nguyễn Lê Gia Huy","Đã nghỉ"],"Nguyễn Bảo Khang","Trần Minh Khang","Nguyễn Anh Khoa","Nguyễn Duy Khôi","Nguyễn Phúc Bảo Lâm",["Bùi Hồng Thiên Minh","Đã nghỉ"],"Phan Bảo Minh","Lê Trần Phương Nghi","Lê Thảo Ngọc","Dương Minh Nguyên","Phạm Khôi Nguyên",["Ngô Gia Phát","Đã nghỉ"],"Ngô Hoàng Phúc","Nguyễn Ngọc Trúc Quỳnh","Thái Như Thảo",["Phạm Hoàng Minh Thiện","Đã nghỉ"],["Phạm Đông Thịnh","Đã nghỉ"],"Vũ Nhất Toàn","Nguyễn Lê Minh Trí","Nguyễn Đặng Thanh Trúc","Vũ Trần Nhã Uyên","Nguyễn Ngọc Khánh Vy","Nguyễn Thế Xương",["Nguyễn Thanh Bình","HS mới"],["Nguyễn Thị Ngọc Ánh","HS mới"]],
  "5/11":["Ngô Quốc Anh","Nguyễn Diệu Anh","Nguyễn Hoàng Anh","Phạm Ngọc Minh Anh","Tống Huỳnh Anh","Nguyễn Hoàng Bách","Lê Nguyên Bảo","Nguyễn Hữu Bình","Nguyễn Sỹ Bình","Lê Ngọc Linh Chi","Nguyễn Dương","Nguyễn Linh Đan","Trần Triệu Duy Hào","Đặng Ngọc Hân","Đinh Sỹ Hùng","Nguyễn Quang Minh Huy","Nguyễn Duy Khang","Trịnh Chu Gia Khang","Nguyễn Bảo Khoa","Nguyễn Duy Khôi","Phùng Minh Kiệt","Phạm Thanh Lâm","Đặng Tuệ Minh","Phan Tuấn Minh","Nguyễn Võ Trà My","Lương Vũ Khánh Ngọc","Trần Bảo Nguyên","Nguyễn Hà Nhân","Đỗ Hoàng Yến Nhi","Nguyễn Tịnh Nhi","Trần Lê An Nhiên","Nguyễn Tiến Phát","Đặng Phạm Thiên Phúc","Nguyễn Lý Hiền Phương","Nguyễn Minh Sang","Thái Thanh Thanh","Mai Thị Minh Thảo","Vũ Ngọc Thanh Thảo","Sơn Nguyễn Hoàng Thiên","Tô Gia Thịnh","Phạm Ngọc Khánh Thy","Lê Thành Trung","Nguyễn Hoàng Anh Tú","Trần Ngọc Khánh Vân","Nguyễn Quốc Vinh","Trần Khánh Xuân",["Nguyễn Vũ Kỳ","HS mới"]],
  "5/12":["Phạm Nguyễn Khánh An","Trần Ngọc Phương Anh","Nguyễn Hoàng Bảo","Trần Nguyên Bình","Nguyễn Khánh Chi","Quách Công Danh","Tô Chính Dương","Nguyễn Ngọc Khánh Đăng","Nguyễn Quỳnh Giao","Nguyễn Ngọc Gia Hân","Hoàng Phi Hùng","Phan Minh Huy","Đỗ Phú Khải","Nguyễn Đăng Khang","Nguyễn Hữu Khang","Vũ Minh Khang","Nguyễn Hữu Minh Khôi","Võ Trần Trúc Lâm","Lại Vũ Phương Minh","Trần Nhật Minh","Phạm Khánh My","Trần Ngọc Phương Nghi","Trần Phương Nghi","Mai Võ Bảo Ngọc","Nguyễn Hồ Thảo Nguyên","Đỗ Dương Thảo Nhi","Nguyễn Huỳnh Uyên Nhi","Nguyễn Đào An Nhiên","Nguyễn Ngọc Ái Như","Nguyễn Sỹ Hoàng Phúc","Nguyễn Thiên Phúc","Tô Ngọc Nhã Phương","Nguyễn Nhật Quang","Phạm Xuân Thái","Thi Quốc Thiên","Lương Hoàng Gia Thịnh","Nguyễn Hoàng Mỹ Trâm","Trần Ngọc Bảo Trân","Nguyễn Phạm Đức Trung","Đỗ Anh Tuấn","Nguyễn Ngọc Đức Tuấn","Châu Nguyễn Nhật Tuệ","Lê Trần Thiên Ý"],
  "5/13":["Nguyễn Đức Anh","Phan Nhật Anh","Trần Duy Ngọc Anh","Nguyễn Quốc Bảo","Huỳnh Ngọc Thảo Chi","Nguyễn Ngọc Linh Chi","Đặng Lê Minh Cường","Vương Ngọc Diệp","Phạm Trần Minh Đức","Nguyễn Dương Nhật Hà","Nguyễn Phạm Gia Hân","Phan Minh Huy","Mai Nguyên Khải","Nguyễn Đinh Hoàng Khang","Nguyễn Huỳnh Minh Khang","Trần Đăng Khoa","Nguyễn Tuấn Khôi","Đào Phương Linh","Võ Minh Long","Trần Hoàng Tuệ Minh","Phạm Nguyễn Khải My","Nguyễn Châu Bảo Ngọc","Đàm Khải Nguyên","Lưu Tuệ Nhân","Nguyễn Dương Thảo Nhi","Nguyễn Tuyết Nhung","Nguyễn Ngọc Bảo Như","Nguyễn Chấn Phong","Nguyễn Thiên Phúc","Phạm Đỗ Thiên Phúc","Vũ Ngọc Như Phương","Nguyễn Thành Tài","Lê Đình Nhã Thanh","Ngô Quang Thiện","Nguyễn Phú Thịnh","Nguyễn Phương Thúy","Phạm Trần Tuyết Trâm","Huỳnh Anh Tuấn","Nguyễn Minh Tuệ","Trần Vũ Uy","Đinh Khánh Vy","Trần Lê Hải Yến","Lê Hoàng Thái Học","Nguyễn Thanh Trúc"],
  "5/14":["Lê Trần Phúc An","Bạch Ngọc Ngân Anh","Nguyễn Lan Anh","Trần Nguyễn Minh Anh","Nguyễn Tuấn Bảo","Nguyễn Quốc Cường","Nguyễn Phan Tâm Di","Đào Minh Đạt","Trần Quỳnh Giang","Phan Ngọc Hân","Nguyễn Cao Vinh Hiển","Bùi Khánh Huy","Trần Quang Khải","Bùi Nhật Khang","Dương Đức Khánh","Trịnh Nguyễn Vân Khánh","Nguyễn Gia Khiêm","Lê Nguyễn Đăng Khoa","Nguyễn Đăng Khôi","Nguyễn Trọng Khôi","Trương Hoàng Long","Cao Nhật Minh","Huỳnh Nhật Minh","Đặng Lê Hà My","Đoàn Mỹ Ngân","Đặng Nguyễn Bảo Ngọc","Nguyễn Thiên Ngọc","Phạm Huỳnh Thảo Nhi","Hoàng Nguyên Duy Phong","Nguyễn Thiên Phúc","Hoàng Mai Phương","Nguyễn Bảo Tường Quân","Nguyễn Minh Quân","Tạ Hà Hiếu Thiện","Hoàng Ngọc Lâm Thư","Lê Khánh Tiến","Trần Ngọc Bảo Trâm","Đỗ Hoàng Minh Trí","Nguyễn Quốc Tuấn","Nguyễn Trần Hoa Cát Tường","Bùi Ngọc Hoàng Uyên","Huỳnh Kiến Văn","Đoàn Ngọc Thanh Vy","Trần Ngọc Bảo Yến"],
  "5/15":["Nguyễn Ngọc Hoài An","Nguyễn Trần Thúy An","Đinh Trâm Anh","Nguyễn Trần Mai Anh","Trần Thục Anh","Trương Thái Anh","Ngô Võ Bảo Châu","Nguyễn Tiến Dũng","Nguyễn Ngọc Linh Đan","Nguyễn Hồng Đức","Nguyễn Hồ Bảo Hân","Lê Hữu Hiển","Nguyễn Hà Phúc Hưng","Trần Chính Hy","Nguyễn Phúc Khang","Lê Châu Lâm","Trần Mai Phương Linh","Nguyễn Hoàng Minh","Nguyễn Ngọc Hải My","Đinh Bảo Nam","Đỗ Bảo Ngọc","Nguyễn Ngọc Yến Nhi","Lương Hoàng Phúc","Phạm Hồng Phúc","Trần Thiên Phúc","Nguyễn Trọng Quân","Trần Xuân Thịnh","Phạm Mai Thy","Phạm Thuỷ Tiên","Nguyễn Ngọc Cát Tường","Hồ Ngọc Nhã Uyên","Vương Nguyễn Hà Vy"],
  "5/16":["Phùng Khánh An","Nguyễn Phúc Tâm Anh","Hồ Lê Khánh Chi","Đặng Đình Dũng","Ngô Khánh Duy","Nguyễn Ngọc Linh Đan","Nguyễn Hữu Hải Đăng","Phạm Hồng Đức","Ngô Khả Hân","Trần Nguyễn Ngọc Hân","Phạm Quốc Huy","Nguyễn Gia Khang","Lê Minh Khôi","Ngô Hoàng Thiên Kim","Lê Thụy Tường Lam","Lê Phúc Lâm","Phạm Anh Minh","Hoàng Khánh My","Lê Ngọc Thảo My","Trần Ngọc Thảo My","Nguyễn Quốc Nam","Tạ Bảo Nguyên","Phan Thiện Nhân","Vũ Ngọc An Nhiên","Phạm Lê Lan Phương","Trần Anh Bảo Phương","Trần Minh Quang","Nguyễn Kiến Quốc","Trần Hoàng Thanh Sơn","Lý Gia Thịnh","Hồ Minh Trí","Nguyễn Gia Tường","Trần Nhã Uyên","Lê Tuấn Nhất Vinh","Nguyễn Hồng Thảo Vy"]
};

const GRADE_ORDER = ['Khối 1', 'Khối 2', 'Khối 3', 'Khối 4', 'Khối 5', 'Khối khác'];

// ============================================================================
// 3. CẤU TRÚC 7 CHỦ ĐỀ — 12 BÀI TEST & THỜI KHÓA BIỂU 62 TIẾT
// ============================================================================
const TOPICS = [
  { id: 1, name: 'Chủ đề 1', short: 'CĐ 1', tests: [
    { id: 'cd1_t1', label: 'Test 1', full: 'Chủ đề 1 — Test 1', short: 'CĐ1-T1', maxScore: 1000 },
    { id: 'cd1_t2', label: 'Test 2', full: 'Chủ đề 1 — Test 2', short: 'CĐ1-T2', maxScore: 1000 },
    { id: 'cd1_t3', label: 'Test 3', full: 'Chủ đề 1 — Test 3', short: 'CĐ1-T3', maxScore: 1000 }
  ]},
  { id: 2, name: 'Chủ đề 2', short: 'CĐ 2', tests: [
    { id: 'cd2_t1', label: 'Test 1', full: 'Chủ đề 2 — Test 1', short: 'CĐ2-T1', maxScore: 1000 },
    { id: 'cd2_t2', label: 'Test 2', full: 'Chủ đề 2 — Test 2', short: 'CĐ2-T2', maxScore: 1000 }
  ]},
  { id: 3, name: 'Chủ đề 3', short: 'CĐ 3', tests: [
    { id: 'cd3_t1', label: 'Test 1', full: 'Chủ đề 3 — Test 1', short: 'CĐ3-T1', maxScore: 1000 }
  ]},
  { id: 4, name: 'Chủ đề 4', short: 'CĐ 4', tests: [
    { id: 'cd4_t1', label: 'Test 1', full: 'Chủ đề 4 — Test 1', short: 'CĐ4-T1', maxScore: 1000 }
  ]},
  { id: 5, name: 'Chủ đề 5', short: 'CĐ 5', tests: [
    { id: 'cd5_t1', label: 'Test 1', full: 'Chủ đề 5 — Test 1', short: 'CĐ5-T1', maxScore: 1000 },
    { id: 'cd5_t2', label: 'Test 2', full: 'Chủ đề 5 — Test 2', short: 'CĐ5-T2', maxScore: 1000 }
  ]},
  { id: 6, name: 'Chủ đề 6', short: 'CĐ 6', tests: [
    { id: 'cd6_t1', label: 'Test 1', full: 'Chủ đề 6 — Test 1', short: 'CĐ6-T1', maxScore: 1000 }
  ]},
  { id: 7, name: 'Chủ đề 7', short: 'CĐ 7', tests: [
    { id: 'cd7_t1', label: 'Test 1', full: 'Chủ đề 7 — Test 1', short: 'CĐ7-T1', maxScore: 1000 },
    { id: 'cd7_t2', label: 'Test 2', full: 'Chủ đề 7 — Test 2', short: 'CĐ7-T2', maxScore: 1000 }
  ]}
];
const ALL_TESTS = TOPICS.flatMap(t => t.tests.map(test => ({ ...test, topicId: t.id, topicName: t.name })));
const TEST_BY_ID = Object.fromEntries(ALL_TESTS.map(t => [t.id, t]));

const TKB_DAYS = [
  { id: 2, label: 'Thứ 2', short: 'T2' },
  { id: 3, label: 'Thứ 3', short: 'T3' },
  { id: 4, label: 'Thứ 4', short: 'T4' },
  { id: 5, label: 'Thứ 5', short: 'T5' },
  { id: 6, label: 'Thứ 6', short: 'T6' }
];

const TKB_SLOTS = [
  { id: 's1', session: 'Sáng', code: '1', label: 'Tiết 1', time: '7h30 - 8h05', startMin: 450, endMin: 485, isBreak: false },
  { id: 's2', session: 'Sáng', code: '2', label: 'Tiết 2', time: '8h10 - 8h45', startMin: 490, endMin: 525, isBreak: false },
  { id: 'bs', session: 'Sáng', code: '30p', label: 'Ra chơi sáng', time: '8h45 - 9h15', startMin: 525, endMin: 555, isBreak: true },
  { id: 's3', session: 'Sáng', code: '3', label: 'Tiết 3', time: '9h20 - 9h55', startMin: 560, endMin: 595, isBreak: false },
  { id: 's4', session: 'Sáng', code: '4', label: 'Tiết 4', time: '10h00 - 10h35', startMin: 600, endMin: 635, isBreak: false },
  { id: 's5', session: 'Sáng', code: 'NG', label: 'Ngoài giờ sáng', time: '10h40 - 11h15', startMin: 640, endMin: 675, isBreak: false, isExtra: true },
  { id: 'c1', session: 'Chiều', code: '(1) 5', label: 'Tiết 5', time: '13h30 - 14h05', startMin: 810, endMin: 845, isBreak: false },
  { id: 'c2', session: 'Chiều', code: '(2) 6', label: 'Tiết 6', time: '14h10 - 14h45', startMin: 850, endMin: 885, isBreak: false },
  { id: 'bc', session: 'Chiều', code: '20p', label: 'Ra chơi chiều', time: '14h45 - 15h05', startMin: 885, endMin: 905, isBreak: true },
  { id: 'c3', session: 'Chiều', code: '(3) 7', label: 'Tiết 7', time: '15h05 - 15h40', startMin: 905, endMin: 940, isBreak: false },
  { id: 'c4', session: 'Chiều', code: '(4) 8', label: 'Ngoài giờ chiều', time: '15h45 - 16h20', startMin: 945, endMin: 980, isBreak: false, isExtra: true }
];

const TEACHER_META = {
  'T. Phúc':  { fullName: 'Thầy Hồng Phúc', roomDesc: 'Phòng máy 3 (trệt)', chipCls: 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200', badgeCls: 'bg-slate-700 text-white' },
  'T. Triệu': { fullName: 'Thầy Triệu', roomDesc: 'Phòng máy 5 (Thư viện, trệt)', chipCls: 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100', badgeCls: 'bg-sky-600 text-white' },
  'T. Lộc':   { fullName: 'Thầy Lộc', roomDesc: 'Phòng máy 2 (trệt)', chipCls: 'bg-violet-50 border-violet-300 text-violet-900 hover:bg-violet-100', badgeCls: 'bg-violet-600 text-white' },
  'C. Mẫu':   { fullName: 'Cô Mẫu', roomDesc: 'Phòng máy 3 (trệt)', chipCls: 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100', badgeCls: 'bg-rose-600 text-white' }
};

const BASE_TIMETABLE_DATA = {
  2: {
    s2: [{ cls: '5/1', room: 'PM3', teacher: 'T. Phúc' }],
    s3: [{ cls: '3/4', room: 'PM3', teacher: 'T. Phúc' }],
    s4: [{ cls: '3/4', room: 'PM3', teacher: 'T. Phúc' }],
    s5: [{ cls: '5/15', room: 'PM3', teacher: 'T. Phúc' }],
    c1: [{ cls: '5/2', room: 'PM5', teacher: 'T. Triệu' }],
    c2: [{ cls: '5/4', room: 'PM5', teacher: 'T. Triệu' }, { cls: '3/3', room: 'PM3', teacher: 'T. Phúc' }],
    c3: [{ cls: '5/11', room: 'PM5', teacher: 'T. Triệu' }, { cls: '3/3', room: 'PM3', teacher: 'T. Phúc' }],
    c4: [{ cls: '5/9', room: 'PM5', teacher: 'T. Triệu' }, { cls: '3/15', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/13', room: 'PM2', teacher: 'T. Lộc' }]
  },
  3: {
    s1: [{ cls: '3/9', room: 'PM3', teacher: 'T. Phúc' }],
    s2: [{ cls: '3/9', room: 'PM3', teacher: 'T. Phúc' }],
    s3: [{ cls: '3/11', room: 'PM3', teacher: 'T. Phúc' }],
    s4: [{ cls: '3/11', room: 'PM3', teacher: 'T. Phúc' }],
    s5: [{ cls: '5/15', room: 'PM3', teacher: 'T. Phúc' }],
    c2: [{ cls: '5/2', room: 'PM5', teacher: 'T. Triệu' }, { cls: '3/6', room: 'PM3', teacher: 'T. Phúc' }],
    c3: [{ cls: '5/5', room: 'PM5', teacher: 'T. Triệu' }, { cls: '3/6', room: 'PM3', teacher: 'T. Phúc' }],
    c4: [{ cls: '5/5', room: 'PM5', teacher: 'T. Triệu' }, { cls: '5/4', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/7', room: 'PM2', teacher: 'T. Lộc' }]
  },
  4: {
    s1: [{ cls: '3/7', room: 'PM3', teacher: 'C. Mẫu' }, { cls: '5/13', room: 'PM5', teacher: 'T. Triệu' }],
    s2: [{ cls: '3/7', room: 'PM3', teacher: 'C. Mẫu' }, { cls: '5/14', room: 'PM5', teacher: 'T. Triệu' }],
    s3: [{ cls: '3/5', room: 'PM3', teacher: 'C. Mẫu' }],
    s4: [{ cls: '3/5', room: 'PM3', teacher: 'C. Mẫu' }],
    c2: [{ cls: '3/13', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/7', room: 'PM5', teacher: 'T. Triệu' }],
    c3: [{ cls: '3/13', room: 'PM3', teacher: 'T. Triệu' }, { cls: '5/12', room: 'PM5', teacher: 'T. Phúc' }],
    c4: [{ cls: '3/14', room: 'PM3', teacher: 'T. Triệu' }, { cls: '5/12', room: 'PM5', teacher: 'T. Phúc' }, { cls: '5/8', room: 'PM2', teacher: 'T. Lộc' }]
  },
  5: {
    s1: [{ cls: '3/8', room: 'PM3', teacher: 'T. Phúc' }],
    s2: [{ cls: '3/8', room: 'PM3', teacher: 'T. Phúc' }],
    s3: [{ cls: '3/2', room: 'PM3', teacher: 'T. Phúc' }],
    s4: [{ cls: '3/2', room: 'PM3', teacher: 'T. Phúc' }],
    s5: [{ cls: '5/16', room: 'PM3', teacher: 'T. Phúc' }],
    c1: [{ cls: '5/3', room: 'PM5', teacher: 'T. Triệu' }],
    c2: [{ cls: '5/8', room: 'PM5', teacher: 'T. Triệu' }],
    c3: [{ cls: '5/6', room: 'PM5', teacher: 'T. Triệu' }],
    c4: [{ cls: '5/3', room: 'PM5', teacher: 'T. Triệu' }, { cls: '3/15', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/9', room: 'PM2', teacher: 'T. Lộc' }]
  },
  6: {
    s1: [{ cls: '3/12', room: 'PM3', teacher: 'C. Mẫu' }],
    s2: [{ cls: '3/12', room: 'PM3', teacher: 'C. Mẫu' }],
    s3: [{ cls: '3/10', room: 'PM3', teacher: 'T. Phúc' }],
    s4: [{ cls: '3/10', room: 'PM3', teacher: 'T. Phúc' }],
    s5: [{ cls: '5/16', room: 'PM3', teacher: 'T. Triệu' }],
    c1: [{ cls: '3/1', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/6', room: 'PM5', teacher: 'T. Triệu' }],
    c2: [{ cls: '3/1', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/1', room: 'PM5', teacher: 'T. Triệu' }],
    c3: [{ cls: '5/11', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/10', room: 'PM5', teacher: 'T. Triệu' }],
    c4: [{ cls: '3/14', room: 'PM3', teacher: 'T. Phúc' }, { cls: '5/10', room: 'PM5', teacher: 'T. Triệu' }, { cls: '5/14', room: 'PM2', teacher: 'T. Lộc' }]
  }
};

// ============================================================================
// 4. TIỆN ÍCH CHUNG & SMART SCORE PARSER
// ============================================================================
const TODAY = new Date().toISOString().split('T')[0];

function formatNow() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function removeVietnameseTones(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().trim();
}

function normalizeName(name) {
  return String(name ?? '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s*\(x\)\s*$/i, '')
    .replace(/\s+/g, ' ');
}

function stripLeadingStt(text) {
  return String(text || '').trim().replace(/^\d{1,3}\s*[.)\-\t:]\s*/, '').replace(/\s+/g, ' ').trim();
}

function inferGradeFromClassName(cls) {
  const m = String(cls || '').trim().match(/^([1-5])(?:\s*[\/._\-a-zA-Z]|$)/);
  if (m) return `Khối ${m[1]}`;
  return 'Khối khác';
}

function detectTopicFromFileName(fileName) {
  const clean = removeVietnameseTones(fileName || '');
  const m = clean.match(/(?:^|[^a-z0-9])(?:cd|chu\s*de)\s*([1-7])(?![0-9])/i);
  if (m) return parseInt(m[1], 10);
  return null;
}

function parseScoreSmart(raw, convertPercent = false) {
  const s = String(raw ?? '').trim();
  if (!s) return { value: null, note: '', needsCheck: false };

  const lower = s.toLowerCase();
  if (['x', 'mm', 'khó', 'khó quá', 'đúng vậy', 'tùy chọn 1', 'm,', 'ui ngon thí', 'đsda', 'là sao hả', 'a', 'sáng tạo nội dung', '-'].includes(lower)) {
    return { value: null, note: `Bỏ qua giá trị rác: "${s}"`, needsCheck: true };
  }
  const mFrac = s.match(/^(\d{1,4})\s*\/\s*1000$/);
  if (mFrac) {
    const val = parseInt(mFrac[1], 10);
    if (val <= 1000) return { value: val, note: `Chuẩn hóa từ "${s}"`, needsCheck: true };
  }
  if (/^\d{6,}$/.test(s)) {
    return { value: null, note: `Bỏ qua mã phòng: "${s}"`, needsCheck: true };
  }
  const mCodeScore = s.match(/^\d{6,}\s+(\d{1,4})\s*(?:%|đ|điểm|diem)?$/i);
  if (mCodeScore) {
    const val = parseInt(mCodeScore[1], 10);
    if (val <= 1000) return { value: val, note: `Bỏ mã phòng, lấy ${val} từ "${s}"`, needsCheck: true };
  }
  const mClean = s.match(/^(\d+)\s*(%|đ|điểm|diem)?$/i);
  if (mClean) {
    const val = parseInt(mClean[1], 10);
    const unit = mClean[2] || '';
    if (val > 1000) return { value: null, note: `Vượt thang 1000: "${s}"`, needsCheck: true };
    if (val === 0) return { value: 0, note: 'Điểm 0 — nên kiểm tra', needsCheck: true };
    if (unit === '%' && val < 100) {
      if (convertPercent) return { value: val * 10, note: `Đã quy đổi "${s}" → ${val * 10}`, needsCheck: true };
      return { value: val, note: `Ghi "${s}" (kiểm tra nếu là ${val * 10})`, needsCheck: true };
    }
    if (unit) return { value: val, note: `Chuẩn hóa từ "${s}"`, needsCheck: val < 100 };
    if (val < 100) return { value: val, note: `Số ${val < 10 ? '1' : '2'} chữ số — nên kiểm tra`, needsCheck: true };
    return { value: val, note: '', needsCheck: false };
  }
  const re34 = /(?:^|[^\d])(\d{3,4})(?!\d)/g;
  const validNums = [];
  let match;
  while ((match = re34.exec(s)) !== null) {
    const num = parseInt(match[1], 10);
    if (num >= 0 && num <= 1000) validNums.push(num);
  }
  if (validNums.length > 0) {
    const chosen = validNums[validNums.length - 1];
    return { value: chosen, note: `Tách điểm từ "${s}"`, needsCheck: true };
  }
  return { value: null, note: `Không phải điểm hợp lệ: "${s}"`, needsCheck: true };
}

function extractNameAndTrailingScore(rawName) {
  const s = String(rawName ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return { name: '', scoreRaw: '' };
  const mSep = s.match(/^(.+?)\s*[:\-–—\s]\s*(\d{3,4})\s*(?:%|đ|điểm|diem)?$/i);
  if (mSep) {
    const nm = mSep[1].trim();
    const num = parseInt(mSep[2], 10);
    if (num <= 1000 && /[a-zA-ZÀ-ỹ]{2,}/.test(nm)) return { name: nm, scoreRaw: mSep[2] };
  }
  const mTight = s.match(/^([^\d]+?)(\d{3,4})\s*(?:%|đ|điểm|diem)?$/i);
  if (mTight) {
    const nm = mTight[1].trim();
    const num = parseInt(mTight[2], 10);
    if (num <= 1000 && /[a-zA-ZÀ-ỹ]{2,}/.test(nm)) return { name: nm, scoreRaw: mTight[2] };
  }
  return { name: s, scoreRaw: '' };
}

function autoDetectColumns(rows, topicId = null, fallbackTestId = 'cd4_t1') {
  const headerRow = rows[0] || [];
  let nameCol = -1, newMemberCol = -1, sttCol = -1, scoreCol = -1;
  const detectedScoreCols = [];
  const topicObj = TOPICS.find(t => t.id === topicId) || TOPICS.find(t => t.tests.some(x => x.id === fallbackTestId)) || TOPICS[0];

  for (let c = 0; c < headerRow.length; c++) {
    const rawHeader = String(headerRow[c] ?? '').trim();
    const h = removeVietnameseTones(rawHeader);
    if (!h) continue;
    if (newMemberCol === -1 && /thanh vien moi|member moi|hs moi/.test(h)) { newMemberCol = c; continue; }
    if (nameCol === -1 && /ho\s*(va\s*)?ten|ten\s*hoc\s*sinh|student|name/.test(h)) { nameCol = c; continue; }
    if (sttCol === -1 && /\bstt\b|so thu tu/.test(h)) { sttCol = c; continue; }
    if (/dau thoi gian|timestamp/.test(h)) continue;

    const mTest = h.match(/(?:^|[^a-z0-9])(?:test|bai|t|diem)\s*([1-3])(?![0-9])/i);
    if (mTest) {
      const tNum = parseInt(mTest[1], 10);
      const targetTest = topicObj.tests[tNum - 1] || topicObj.tests[0];
      detectedScoreCols.push({ colIdx: c, header: rawHeader || `Test ${tNum}`, testId: targetTest.id });
      scoreCol = c;
      continue;
    }

    if (/diem|score|ket qua|point|chu de/.test(h)) {
      detectedScoreCols.push({ colIdx: c, header: rawHeader || 'Điểm', testId: fallbackTestId });
      scoreCol = c;
    }
  }

  if (nameCol === -1) nameCol = 0;
  if (detectedScoreCols.length === 0) {
    const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
    scoreCol = maxCols > 1 ? maxCols - 1 : 0;
    detectedScoreCols.push({
      colIdx: scoreCol,
      header: String(headerRow[scoreCol] || '').trim() || TEST_BY_ID[fallbackTestId]?.label || 'Điểm',
      testId: fallbackTestId
    });
  } else if (detectedScoreCols.length === 1 && !detectedScoreCols[0].testId) {
    detectedScoreCols[0].testId = fallbackTestId;
  }

  return { nameCol, newMemberCol, sttCol, scoreCol, scoreCols: detectedScoreCols };
}

function buildInitialState() {
  const rosters = {};
  const classGrades = {};
  const classMembers = [];
  let counter = 1;

  Object.entries(BASE_ROSTERS_RAW).forEach(([cls, list]) => {
    classGrades[cls] = inferGradeFromClassName(cls);
    rosters[cls] = list.map(entry => {
      const id = `HS${String(counter++).padStart(3, '0')}`;
      const name = Array.isArray(entry) ? String(entry[0] || '').trim() : String(entry || '').trim();
      const status = Array.isArray(entry) ? (entry[1] || '') : '';
      const customStt = Array.isArray(entry) ? (entry[2] || '') : '';
      classMembers.push({ id: `CM_${id}_${cls}`, studentId: id, classId: cls, startDate: '2026-09-07', endDate: null, active: true });
      return { id, name, status, customStt };
    });
  });

  return {
    rosters,
    classGrades,
    classMembers,
    savedDb: {},
    attendance: {},
    attendanceConfig: { startDate: '2026-09-07', totalWeeks: 35, periodsPerWeek: 2 },
    timetable: BASE_TIMETABLE_DATA,
    bonusPoints: [
      { id: 'BP01', studentId: 'HS001', classId: '5/1', points: 2, reason: 'Phát biểu tốt', createdBy: 'Thầy Hồng Phúc', createdAt: formatNow() },
      { id: 'BP02', studentId: 'HS002', classId: '5/1', points: 3, reason: 'Giúp đỡ bạn', createdBy: 'Thầy Hồng Phúc', createdAt: formatNow() },
      { id: 'BP03', studentId: 'HS003', classId: '5/1', points: 1, reason: 'Hoàn thành bài tập', createdBy: 'Thầy Hồng Phúc', createdAt: formatNow() },
    ],
    auditLogs: [
      { id: 'AUD01', user: 'Admin', action: 'Khởi tạo CSDL', target: '16 lớp Khối 5 (680 HS)', time: formatNow(), detail: 'Nạp danh sách gốc 5/1 → 5/16 và TKB 62 tiết TH Võ Thị Sáu.' }
    ],
    syncLogs: [
      { id: 'SYN01', time: formatNow(), status: 'Thành công', records: 680, direction: 'Website -> Google Sheets', message: 'Sẵn sàng đồng bộ đủ 8 sheet.' }
    ],
    settings: {
      academicYear: '2026–2027',
      enableBonusConversion: false,
      showLeaderboard: true,
      presetReasons: [
        { label: 'Phát biểu tốt', points: 2 },
        { label: 'Hoàn thành bài tập', points: 1 },
        { label: 'Giúp đỡ bạn', points: 3 },
        { label: 'Tiến bộ rõ rệt', points: 2 },
        { label: 'Mất trật tự / Thiếu bài', points: -1 },
      ],
      sheetsConfig: {
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/EduClass_VTS_2026/edit',
        syncMode: 'website_master',
      },
      rolePasswordHashes: buildDefaultRolePasswordHashes(),
    }
  };
}

function loadInitialStore() {
  const base = buildInitialState();
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.rosters) return base;
    return {
      ...base,
      ...parsed,
      attendanceConfig: { ...base.attendanceConfig, ...(parsed.attendanceConfig || {}) },
      settings: {
        ...base.settings,
        ...(parsed.settings || {}),
        rolePasswordHashes: {
          ...base.settings.rolePasswordHashes,
          ...(parsed.settings?.rolePasswordHashes || {}),
        },
      },
    };
  } catch (err) {
    console.warn('Không đọc được localStorage, dùng dữ liệu mặc định:', err);
    return base;
  }
}

function parseIsoDateLocal(isoStr) {
  const parts = String(isoStr || '2026-09-07').split('-').map(n => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(isNaN)) return new Date(2026, 8, 7);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}
function addDaysLocal(baseDate, days) {
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
}
function fmtDdMm(d) {
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}
function fmtDdMmYyyy(d) {
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}
function getWeek1Monday(startDate) {
  const d = parseIsoDateLocal(startDate);
  const jsDay = d.getDay();
  return addDaysLocal(d, jsDay === 0 ? -6 : (1 - jsDay));
}
function getWeekDateRange(startDate, weekNum) {
  const mon = addDaysLocal(getWeek1Monday(startDate), (weekNum - 1) * 7);
  const fri = addDaysLocal(mon, 4);
  return { mon, fri, rangeStr: `${fmtDdMm(mon)} – ${fmtDdMm(fri)}/${fri.getFullYear()}`, shortRange: `${fmtDdMm(mon)}–${fmtDdMm(fri)}` };
}
function getCurrentSchoolWeek(cfg) {
  const mon1 = getWeek1Monday(cfg.startDate);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const w = Math.floor((today - mon1) / 86400000 / 7) + 1;
  return Math.min(cfg.totalWeeks, Math.max(1, w));
}

const ATT_STATUS_META = {
  P: { code: 'x', label: 'Có đi học', short: '✓', cellCls: 'bg-emerald-50 text-emerald-700 font-bold' },
  A: { code: 'K', label: 'Vắng KP',   short: '✕', cellCls: 'bg-rose-100 text-rose-700 font-extrabold' },
  E: { code: 'P', label: 'Vắng CP',   short: 'P', cellCls: 'bg-amber-100 text-amber-800 font-bold' },
  L: { code: 'M', label: 'Đi trễ',    short: 'M', cellCls: 'bg-sky-100 text-sky-800 font-bold' }
};
const ATT_CYCLE_ORDER = ['', 'P', 'A', 'E', 'L'];

const BAR_COLORS = ['#1a73e8', '#38bdf8', '#2563eb', '#f59e0b', '#fb923c', '#06b6d4', '#3b82f6'];
const TOPIC_HEADER_BG = [
  'bg-blue-100 text-blue-900',
  'bg-indigo-100 text-indigo-900',
  'bg-purple-100 text-purple-900',
  'bg-cyan-100 text-cyan-900',
  'bg-amber-100 text-amber-900',
  'bg-emerald-100 text-emerald-900',
  'bg-rose-100 text-rose-900',
];

// ============================================================================
// 5. COMPONENT CHÍNH: APP (GIAO DIỆN EDUCLASS NAVY + ROYAL BLUE + PASTEL)
// ============================================================================
export default function App() {
  const [store, setStore] = useState(() => loadInitialStore());
  const [user, setUser] = useState(null);
  const [cloudStatus, setCloudStatus] = useState('offline');
  const [xlsxReady, setXlsxReady] = useState(typeof window !== 'undefined' && !!window.XLSX);

  const [activeTab, setActiveTab] = useState('students');
  const [dbSubTab, setDbSubTab] = useState('ledger');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authSession, setAuthSession] = useState(() => loadSavedAuthSession());
  const [roleSwitchTarget, setRoleSwitchTarget] = useState(null);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [semester, setSemester] = useState('Học kỳ I');
  const [globalSearch, setGlobalSearch] = useState('');

  const currentRole = authSession?.role || 'Trợ giảng';
  const currentUserName = authSession?.displayName || 'GV. Lê Minh Triệu';
  const currentUserInitials = getInitialsFromName(currentUserName);

  const [activeTestId, setActiveTestId] = useState('cd4_t1');
  const [activeClass, setActiveClass] = useState('5/1');
  const [drafts, setDrafts] = useState({});

  const [toasts, setToasts] = useState([]);
  const [confirmDialog, setConfirmDialog] = useState(null);

  const [nowTick, setNowTick] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNowTick(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Tự động lưu bền vững xuống localStorage mỗi khi CSDL thay đổi
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
    } catch (err) {
      console.warn('Lưu localStorage không thành công:', err);
    }
  }, [store]);

  const showToast = (message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3400);
  };

  const askConfirm = (title, message, onConfirm, confirmText = 'Xác nhận', danger = false) => {
    setConfirmDialog({ title, message, onConfirm, confirmText, danger });
  };

  const copyText = async (text, msg) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(msg || 'Đã sao chép vào bộ nhớ tạm!', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'error');
    }
  };

  // Fallback nạp SheetJS từ CDN nếu môi trường chạy trực tiếp chưa có window.XLSX
  useEffect(() => {
    if (window.XLSX) { setXlsxReady(true); return; }
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.async = true;
    script.onload = () => setXlsxReady(true);
    document.head.appendChild(script);
  }, []);

  // Firebase Auth
  useEffect(() => {
    if (!fbAuth) return;
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(fbAuth, __initial_auth_token);
        } else {
          await signInAnonymously(fbAuth);
        }
      } catch (err) {
        console.warn('Auth error:', err);
      }
    };
    initAuth();
    const unsub = onAuthStateChanged(fbAuth, setUser);
    return () => unsub();
  }, []);

  // Firebase Firestore sync
  useEffect(() => {
    if (!fbDb || !user) return;
    setCloudStatus('syncing');
    const colRef = collection(fbDb, 'artifacts', appId, 'users', user.uid, 'educlass_v2');
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        if (!snap.empty) {
          const loaded = {};
          snap.forEach(d => {
            const p = d.data();
            if (p && p.value !== undefined) loaded[d.id] = p.value;
          });
          if (Object.keys(loaded).length > 0) setStore(prev => ({ ...prev, ...loaded }));
        }
        setCloudStatus('synced');
      },
      () => setCloudStatus('offline')
    );
    return () => unsub();
  }, [user]);

  const updateStore = (key, updater, auditEntry = null) => {
    setStore(prev => {
      const nextVal = typeof updater === 'function' ? updater(prev[key]) : updater;
      const nextAuditLogs = auditEntry
        ? [
            {
              id: `AUD_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              user: `${currentUserName} (${currentRole})`,
              action: auditEntry.action || 'Cập nhật',
              target: auditEntry.target || key,
              time: formatNow(),
              detail: auditEntry.detail || ''
            },
            ...(prev.auditLogs || [])
          ].slice(0, 120)
        : prev.auditLogs;

      if (fbDb && user) {
        try {
          setDoc(doc(fbDb, 'artifacts', appId, 'users', user.uid, 'educlass_v2', key), { value: nextVal }).catch(() => {});
          if (auditEntry) {
            setDoc(doc(fbDb, 'artifacts', appId, 'users', user.uid, 'educlass_v2', 'auditLogs'), { value: nextAuditLogs }).catch(() => {});
          }
        } catch (err) {
          console.warn('Firestore write warning:', err);
        }
      }

      return { ...prev, [key]: nextVal, auditLogs: nextAuditLogs };
    });
  };

  const classList = useMemo(() => {
    return Object.keys(store.rosters || {}).sort((a, b) => {
      const gA = GRADE_ORDER.indexOf(store.classGrades?.[a] || inferGradeFromClassName(a));
      const gB = GRADE_ORDER.indexOf(store.classGrades?.[b] || inferGradeFromClassName(b));
      if (gA !== gB) return gA - gB;
      return a.localeCompare(b, 'vi', { numeric: true });
    });
  }, [store.rosters, store.classGrades]);

  const getClassRoster = (cls) => {
    const raw = store.rosters?.[cls] || [];
    let runningStt = 0;
    return raw.map((item, idx) => {
      const isDash = item.customStt === '—';
      if (!isDash) runningStt++;
      return {
        ...item,
        idx,
        stt: isDash ? '—' : String(runningStt),
        status: item.status || '',
        isDropped: Boolean(item.status && item.status.includes('Đã nghỉ'))
      };
    });
  };

  const totalStudents = useMemo(
    () => classList.reduce((sum, c) => sum + (store.rosters?.[c]?.length || 0), 0),
    [classList, store.rosters]
  );

  const savedTestsCount = useMemo(() => {
    let cnt = 0;
    Object.values(store.savedDb || {}).forEach(clsObj => {
      Object.values(clsObj || {}).forEach(rec => {
        if (rec && Object.keys(rec.scores || {}).length > 0) cnt++;
      });
    });
    return cnt;
  }, [store.savedDb]);

  const exportExcelAoa = (sheetsMap, fileName) => {
    if (!window.XLSX) {
      showToast('Thư viện SheetJS chưa tải xong, vui lòng thử lại sau giây lát.', 'warning');
      return;
    }
    try {
      const wb = window.XLSX.utils.book_new();
      Object.entries(sheetsMap).forEach(([name, aoa]) => {
        const ws = window.XLSX.utils.aoa_to_sheet(aoa);
        window.XLSX.utils.book_append_sheet(wb, ws, String(name).slice(0, 31));
      });
      window.XLSX.writeFile(wb, fileName);
      showToast(`Đã xuất file Excel: ${fileName}`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi xuất file Excel.', 'error');
    }
  };

  const processRowsIntoDraft = (cls, sourceName, rawRows, testId, takeHighest = true, convertPct = false, customScoreCols = null) => {
    const rows = rawRows.filter(r => Array.isArray(r) && r.some(c => String(c ?? '').trim() !== ''));
    if (!rows.length) return false;
    const firstRowStr = removeVietnameseTones((rows[0] || []).join(' '));
    const hasHeader = /ho\s*(va\s*)?ten|diem|stt|timestamp|dau thoi gian|score|test\s*[1-3]/.test(firstRowStr);
    const primaryTopicId = TEST_BY_ID[testId]?.topicId || 4;
    const cols = hasHeader
      ? autoDetectColumns(rows, primaryTopicId, testId)
      : {
          nameCol: 0, newMemberCol: -1, sttCol: -1,
          scoreCol: rows[0].length > 1 ? rows[0].length - 1 : -1,
          scoreCols: [{ colIdx: rows[0].length > 1 ? rows[0].length - 1 : 0, header: TEST_BY_ID[testId]?.label || 'Điểm', testId }]
        };
    const scoreCols = customScoreCols || cols.scoreCols;
    const activeScoreCols = scoreCols.filter(sc => sc.testId);
    const startIdx = hasHeader ? 1 : 0;

    const roster = getClassRoster(cls);
    const rosterMap = new Map(roster.map(st => [normalizeName(st.name), st]));
    const validMaps = {};
    const invalidMaps = {};
    activeScoreCols.forEach(sc => {
      validMaps[sc.testId] = new Map();
      invalidMaps[sc.testId] = new Map();
    });
    const unmatched = [];

    for (let r = startIdx; r < rows.length; r++) {
      const row = rows[r];
      let rawName = String(row[cols.nameCol] ?? '').trim();
      const rawNew = cols.newMemberCol >= 0 ? String(row[cols.newMemberCol] ?? '').trim() : '';
      const rawStt = cols.sttCol >= 0 ? String(row[cols.sttCol] ?? '').trim() : '';

      if (['thành viên mới', 'thành viên mới đăng ký', 'thành viên mới đăng ký thêm'].includes(normalizeName(rawName))) {
        if (rawNew) rawName = rawNew;
        else {
          const uScores = {};
          const uRaws = {};
          activeScoreCols.forEach(sc => {
            const rs = String(row[sc.colIdx] ?? '').trim();
            uRaws[sc.testId] = rs;
            uScores[sc.testId] = parseScoreSmart(rs, convertPct).value;
          });
          unmatched.push({ name: 'Thành Viên Mới (trống tên)', sttForm: rawStt || '?', scores: uScores, rawScores: uRaws });
          continue;
        }
      }

      let trailingScore = '';
      if (activeScoreCols.length === 1) {
        const onlyCol = activeScoreCols[0];
        const cellVal = String(row[onlyCol.colIdx] ?? '').trim();
        if (!cellVal || onlyCol.colIdx === cols.nameCol) {
          const ext = extractNameAndTrailingScore(rawName);
          if (ext.scoreRaw) { rawName = ext.name; trailingScore = ext.scoreRaw; }
        } else {
          const ext = extractNameAndTrailingScore(rawName);
          if (ext.scoreRaw && rosterMap.has(normalizeName(ext.name)) && !rosterMap.has(normalizeName(rawName))) rawName = ext.name;
        }
      }

      rawName = stripLeadingStt(rawName);
      if (!rawName) continue;
      const norm = normalizeName(rawName);

      if (!rosterMap.has(norm)) {
        const uScores = {};
        const uRaws = {};
        activeScoreCols.forEach((sc, idx) => {
          const rs = (idx === 0 && trailingScore) ? trailingScore : String(row[sc.colIdx] ?? '').trim();
          uRaws[sc.testId] = rs;
          uScores[sc.testId] = parseScoreSmart(rs, convertPct).value;
        });
        unmatched.push({ name: rawName, sttForm: rawStt || '?', scores: uScores, rawScores: uRaws });
        continue;
      }

      activeScoreCols.forEach((sc, idx) => {
        const rawScore = (idx === 0 && trailingScore) ? trailingScore : String(row[sc.colIdx] ?? '').trim();
        const parsed = parseScoreSmart(rawScore, convertPct);
        if (parsed.value !== null && parsed.value !== undefined) {
          if (!validMaps[sc.testId].has(norm)) validMaps[sc.testId].set(norm, []);
          validMaps[sc.testId].get(norm).push({ value: parsed.value, raw: rawScore, note: parsed.note, needsCheck: parsed.needsCheck });
        } else if (rawScore !== '') {
          if (!invalidMaps[sc.testId].has(norm)) invalidMaps[sc.testId].set(norm, []);
          invalidMaps[sc.testId].get(norm).push(rawScore);
        }
      });
    }

    const entries = roster.map(st => {
      const norm = normalizeName(st.name);
      const scores = {};
      const notes = {};
      const combinedNotes = [];
      let needsCheck = false;
      if (st.status) combinedNotes.push(st.status);

      activeScoreCols.forEach(sc => {
        const tId = sc.testId;
        const tLabel = TEST_BY_ID[tId]?.label || sc.header;
        const valids = validMaps[tId]?.get(norm) || [];
        const invalids = invalidMaps[tId]?.get(norm) || [];
        const tNotes = [];

        if (valids.length > 0) {
          const chosen = takeHighest
            ? valids.reduce((a, b) => (b.value >= a.value ? b : a), valids[0])
            : valids[valids.length - 1];
          scores[tId] = chosen.value;
          if (chosen.note) tNotes.push(chosen.note);
          if (chosen.needsCheck) needsCheck = true;
          const uniq = Array.from(new Set(valids.map(x => x.value)));
          if (uniq.length > 1) {
            needsCheck = true;
            tNotes.push(`Nhiều lần nộp (${valids.map(x => x.value).join('/')}) → lấy ${takeHighest ? 'cao nhất' : 'mới nhất'}`);
          }
        } else {
          scores[tId] = null;
          if (invalids.length > 0) {
            needsCheck = true;
            tNotes.push(`Nhập lỗi: ${Array.from(new Set(invalids)).join(', ')}`);
          }
        }
        notes[tId] = tNotes.join('; ');
        if (tNotes.length > 0) {
          combinedNotes.push(activeScoreCols.length > 1 ? `[${tLabel}] ${tNotes.join('; ')}` : tNotes.join('; '));
        }
      });

      const hasAnyScore = activeScoreCols.some(sc => scores[sc.testId] !== null && scores[sc.testId] !== undefined);
      if (!hasAnyScore && !st.isDropped && combinedNotes.length === 0) {
        combinedNotes.push('Chưa có bài nộp');
      }

      return {
        id: st.id, idx: st.idx, stt: st.stt, name: st.name,
        isDropped: st.isDropped, status: st.status,
        scores, notes, note: combinedNotes.join(' · '), needsCheck
      };
    });

    setDrafts(prev => ({
      ...prev,
      [cls]: {
        sourceName,
        topicId: primaryTopicId,
        rawRows,
        takeHighest,
        convertPct,
        scoreCols,
        entries,
        unmatched,
        updatedAt: formatNow()
      }
    }));
    return true;
  };

  const handleLoadSampleData = () => {
    const sample51 = [
      ['Họ và tên', 'Thành viên mới', 'STT', 'Điểm'],
      ['Nguyễn Đông A 945', '', '1', ''],
      ['Trần Ngọc Bảo An', '', '2', '835%'],
      ['Bùi Hoàng Bảo Anh', '', '3', '1000'],
      ['Nguyễn Minh Anh', '', '4', '725 điểm'],
      ['Lê Hoàng Thiên Ân', '', '5', '68759346'],
      ['Trịnh Quốc Bảo', '', '6', '615'],
      ['Lưu Ngọc Diệp', '', '7', '890'],
      ['Cao Đăng Dũng', '', '8', '505'],
      ['Hồ Võ Gia Huy 1000', '', '15', ''],
      ['Hồ Võ Gia Huy', '', '15', '780'],
      ['Trần Lâm Gia Huy', '', '16', '67%'],
      ['Dương Phúc Khang', '', '18', '945'],
      ['Trang Anh Khôi', '', '23', 'Test 1:835'],
      ['Phạm Anh Minh', '', '28', 'khó quá'],
      ['Thành Viên Mới', 'Lê Hoàng Gia Bảo', '49', '880']
    ];
    const sample510 = [
      ['Họ và tên', 'Thành viên mới', 'STT', 'Điểm'],
      ['Nguyễn Ngọc Bảo An', '', '1', '780'],
      ['Lê Hoàng Anh', '', '2', '725'],
      ['Nguyễn An Bình', '', '4', '725'],
      ['Nguyễn Khánh Duy', '', '5', '890'],
      ['Hà Vương Thùy Dương', '', '6', '1000'],
      ['Nguyễn Đình Hải Đăng', '', '7', '835'],
      ['Huỳnh Hào', '', '8', '789'],
      ['Nguyễn Bảo Khang', '', '13', '945'],
      ['Phạm Khôi Nguyên', '', '23', '890 điểm'],
      ['Thành Viên Mới', 'Nguyễn Thanh Bình', '36', '780'],
      ['Thành Viên Mới', '', '5', '495']
    ];
    setActiveTestId('cd4_t1');
    processRowsIntoDraft('5/1', 'Mau_Lop_5.1_CD4.xlsx', sample51, 'cd4_t1');
    processRowsIntoDraft('5/10', 'Mau_Lop_5.10_CD4.xlsx', sample510, 'cd4_t1');
    setActiveClass('5/1');
    setActiveTab('filter');
    showToast('Đã nạp dữ liệu mẫu cho Lớp 5/1 & 5/10 (Chủ đề 4 — Test 1)!', 'success');
  };

  const persistAuthSession = (session) => {
    setAuthSession(session);
    if (typeof window === 'undefined') return;
    try {
      if (session) window.sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
      else window.sessionStorage.removeItem(AUTH_SESSION_KEY);
    } catch {}
  };

  const appendAuditOnly = (actorLabel, action, target, detail) => {
    setStore(prev => {
      const nextAuditLogs = [
        {
          id: `AUD_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          user: actorLabel,
          action,
          target,
          time: formatNow(),
          detail,
        },
        ...(prev.auditLogs || []),
      ].slice(0, 120);
      if (fbDb && user) {
        setDoc(doc(fbDb, 'artifacts', appId, 'users', user.uid, 'educlass_v2', 'auditLogs'), { value: nextAuditLogs }).catch(() => {});
      }
      return { ...prev, auditLogs: nextAuditLogs };
    });
  };

  const handleLoginAttempt = (role, displayName, plainPassword) => {
    const cleanName = String(displayName || '').trim() || ROLE_CONFIGS.find(r => r.id === role)?.defaultUser || role;
    if (!verifyRolePassword(store, role, plainPassword)) {
      appendAuditOnly(`${cleanName} (${role})`, 'Đăng nhập thất bại', `Cấp ${role}`, 'Nhập sai mật khẩu xác thực.');
      return { ok: false, error: `Mật khẩu không chính xác cho cấp "${role}". Vui lòng kiểm tra lại!` };
    }
    const session = { role, displayName: cleanName, loginAt: formatNow() };
    persistAuthSession(session);
    appendAuditOnly(`${cleanName} (${role})`, 'Đăng nhập hệ thống', `Cấp ${role}`, 'Xác thực mật khẩu thành công.');
    showToast(`Đăng nhập thành công: ${cleanName} (${role})`, 'success');
    return { ok: true };
  };

  const requestRoleSwitch = (targetRole) => {
    setRoleMenuOpen(false);
    if (targetRole === currentRole) {
      showToast(`Bạn đang ở cấp quyền "${targetRole}".`, 'info');
      return;
    }
    setRoleSwitchTarget(targetRole);
  };

  const handleConfirmRoleSwitch = (targetRole, plainPassword) => {
    if (!verifyRolePassword(store, targetRole, plainPassword)) {
      appendAuditOnly(`${currentUserName} (${currentRole})`, 'Chuyển quyền thất bại', `Cấp ${targetRole}`, 'Nhập sai mật khẩu khi yêu cầu chuyển cấp quyền.');
      return { ok: false, error: `Mật khẩu cấp "${targetRole}" không đúng!` };
    }
    const nextSession = {
      role: targetRole,
      displayName: currentUserName,
      loginAt: formatNow(),
    };
    persistAuthSession(nextSession);
    setRoleSwitchTarget(null);
    appendAuditOnly(`${currentUserName} (${targetRole})`, 'Chuyển cấp phân quyền', `${currentRole} → ${targetRole}`, 'Xác thực mật khẩu cấp mới thành công.');
    showToast(`Đã chuyển sang cấp quyền: ${targetRole}`, 'success');
    return { ok: true };
  };

  const handleLogout = () => {
    const actor = `${currentUserName} (${currentRole})`;
    setRoleMenuOpen(false);
    setRoleSwitchTarget(null);
    persistAuthSession(null);
    appendAuditOnly(actor, 'Đăng xuất', 'Khóa phiên làm việc', 'Người dùng đã đăng xuất khỏi hệ thống.');
    showToast('Đã đăng xuất và khóa phiên làm việc.', 'info');
  };

  const canEditGrades = currentRole === 'Admin' || currentRole === 'Giáo viên';
  const canManageClasses = currentRole === 'Admin' || currentRole === 'Giáo viên';
  const canManageSettings = currentRole === 'Admin';
  const draftCount = Object.keys(drafts).length;

  const navItems = [
    { id: 'dashboard', label: 'Tổng quan', icon: Home },
    { id: 'students', label: 'Quản lý học sinh', icon: Users },
    { id: 'classes', label: 'Quản lý lớp học', icon: FolderKanban, badge: `${classList.length}` },
    { id: 'filter', label: 'Nhập điểm Excel', icon: FileSpreadsheet, badge: draftCount > 0 ? `${draftCount}` : null, badgeHot: true },
    { id: 'database', label: 'Bảng điểm', icon: BookOpen },
    { id: 'attendance', label: 'Điểm danh', icon: CheckSquare },
    { id: 'bonus', label: 'Điểm cộng', icon: Star },
    { id: 'timetable', label: 'Thời khóa biểu', icon: Calendar },
    { id: 'reports', label: 'Thống kê báo cáo', icon: BarChart3 },
    { id: 'sheets', label: 'Google Sheets', icon: Cloud },
    { id: 'settings', label: 'Cài đặt', icon: Settings },
  ];

  const activeNavLabel = navItems.find(n => n.id === activeTab)?.label || 'Tổng quan';

  // MÀN HÌNH ĐĂNG NHẬP BẮT BUỘC THEO CẤP PHÂN QUYỀN
  if (!authSession) {
    return (
      <>
        <LoginGateView
          academicYear={store.settings.academicYear}
          totalStudents={totalStudents}
          totalClasses={classList.length}
          onLogin={handleLoginAttempt}
        />
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
          {toasts.map(t => (
            <div key={t.id} className={`pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold bg-white
              ${t.type === 'success' ? 'border-emerald-200 text-emerald-800' :
                t.type === 'error' ? 'border-rose-200 text-rose-800' :
                t.type === 'warning' ? 'border-amber-200 text-amber-800' : 'border-blue-200 text-blue-800'}`}>
              {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
              {t.type === 'error' && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
              {t.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
              {t.type === 'info' && <Info className="w-4 h-4 text-[#1a73e8] shrink-0" />}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#eef4fb] text-slate-800 flex font-sans">
      {mobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* SIDEBAR XANH NAVY ĐẬM */}
      <aside className={`fixed lg:sticky top-0 left-0 z-50 h-screen bg-gradient-to-b from-[#132a4e] via-[#102445] to-[#0c1b36] text-white flex flex-col shrink-0 transition-all duration-200 shadow-xl
        ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        ${sidebarCollapsed ? 'lg:hidden' : 'w-[244px]'}`}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => setActiveTab('dashboard')}>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2b87ff] to-[#155ec4] flex items-center justify-center shadow-md">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white">EduClass</span>
              <p className="text-[10px] text-blue-200/80 leading-none">Quản lý lớp học thông minh</p>
            </div>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden p-1 rounded-lg hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {navItems.map(item => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setActiveTab(item.id); setMobileMenuOpen(false); }}
                className={`w-full px-3.5 py-2.5 rounded-xl text-[13px] font-semibold flex items-center justify-between gap-2 transition ${
                  active
                    ? 'bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] text-white shadow-md shadow-blue-900/40'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-blue-300/80'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    item.badgeHot ? 'bg-amber-400 text-slate-900' : active ? 'bg-white/20 text-white' : 'bg-white/10 text-blue-200'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 space-y-2.5 border-t border-white/10 bg-[#0b1931]/60">
          <div className="bg-white/10 rounded-xl p-3 space-y-1.5 border border-white/10">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Crown className="w-3.5 h-3.5" />
              <span>Học kỳ hiện tại</span>
            </div>
            <p className="text-[11px] text-blue-200">Năm học {store.settings.academicYear}</p>
            <select
              value={semester}
              onChange={e => setSemester(e.target.value)}
              className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-[#0e213f] border border-white/20 text-xs font-semibold text-white outline-none"
            >
              <option value="Học kỳ I">Học kỳ I</option>
              <option value="Học kỳ II">Học kỳ II</option>
              <option value="Cả năm">Cả năm</option>
            </select>
          </div>
          <div className="flex items-center gap-2.5 px-2 py-1 text-blue-200/80">
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4 text-blue-300" />
            </div>
            <div className="text-[11px] leading-tight">
              <p className="font-semibold text-white">Hỗ trợ trực tuyến</p>
              <p className="text-blue-300/80">08:00 - 22:00</p>
            </div>
          </div>
        </div>
      </aside>

      {/* CỘT PHẢI: TOP HEADER TRẮNG + NỘI DUNG */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-blue-100 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => window.innerWidth < 1024 ? setMobileMenuOpen(true) : setSidebarCollapsed(!sidebarCollapsed)}
              className="p-2 rounded-xl bg-blue-50/80 hover:bg-blue-100 text-[#132a4e] transition"
              title="Thu gọn / Mở rộng menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500">
              <Home className="w-3.5 h-3.5 text-[#1a73e8]" />
              <span>›</span>
              <span className="font-semibold text-slate-700">{activeNavLabel}</span>
              {(activeTab === 'students' || activeTab === 'filter' || activeTab === 'database' || activeTab === 'attendance') && (
                <>
                  <span>›</span>
                  <span className="font-bold text-[#1a73e8]">Lớp {activeClass}</span>
                </>
              )}
            </div>
            <div className="relative hidden sm:block ml-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={globalSearch}
                onChange={e => setGlobalSearch(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && globalSearch.trim()) {
                    setDbSubTab('lookup');
                    setActiveTab('database');
                  }
                }}
                placeholder="Tìm kiếm học sinh (Enter)..."
                className="pl-8 pr-3 py-1.5 w-48 lg:w-64 rounded-xl border border-blue-100 bg-[#f5f9ff] text-xs focus:bg-white focus:border-[#1a73e8] outline-none transition"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {canEditGrades && (
              <button
                onClick={handleLoadSampleData}
                className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Dữ liệu mẫu
              </button>
            )}

            <span
              title={cloudStatus === 'synced' ? 'Đã đồng bộ Firebase Firestore' : 'Đang lưu bền vững trên trình duyệt (localStorage)'}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50/80 text-[11px] font-semibold text-slate-600"
            >
              <span className={`w-2 h-2 rounded-full ${cloudStatus === 'synced' ? 'bg-emerald-500' : 'bg-blue-500'}`} />
              {cloudStatus === 'synced' ? 'Cloud Sync' : 'Lưu cục bộ'}
            </span>

            <button
              onClick={() => setActiveTab('filter')}
              className="relative p-2 rounded-xl bg-slate-50 hover:bg-blue-50 text-slate-600 transition"
              title="Thông báo & bản nháp"
            >
              <Bell className="w-4 h-4" />
              {draftCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {draftCount}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                onClick={() => setRoleMenuOpen(!roleMenuOpen)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-blue-50/80 hover:bg-blue-100/80 border border-blue-100 transition"
              >
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1e7cf5] to-[#132a4e] text-white text-xs font-bold flex items-center justify-center">
                  {currentUserInitials}
                </div>
                <div className="text-left hidden sm:block leading-tight">
                  <p className="text-xs font-bold text-[#132a4e] max-w-[130px] truncate">{currentUserName}</p>
                  <p className="text-[10px] text-[#1a73e8] font-semibold flex items-center gap-1">
                    <Shield className="w-2.5 h-2.5" /> {currentRole}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
              {roleMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white rounded-2xl shadow-xl border border-blue-100 p-1.5 z-50 space-y-0.5">
                  <p className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase">Chuyển cấp (Cần mật khẩu)</p>
                  {['Admin', 'Giáo viên', 'Trợ giảng'].map(r => (
                    <button
                      key={r}
                      onClick={() => requestRoleSwitch(r)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between ${
                        currentRole === r ? 'bg-blue-50 text-[#1a73e8]' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{r}</span>
                      {currentRole === r ? (
                        <Check className="w-3.5 h-3.5 text-[#1a73e8]" />
                      ) : (
                        <Lock className="w-3 h-3 text-slate-400" />
                      )}
                    </button>
                  ))}
                  <div className="border-t border-slate-100 my-1 pt-1">
                    <button
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center justify-between"
                    >
                      <span>Đăng xuất / Khóa phiên</span>
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* WORKSPACE CHÍNH */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {activeTab === 'dashboard' && (
            <DashboardView
              store={store}
              classList={classList}
              totalStudents={totalStudents}
              savedTestsCount={savedTestsCount}
              drafts={drafts}
              nowTick={nowTick}
              getClassRoster={getClassRoster}
              onJump={(tab, cls) => { if (cls) setActiveClass(cls); setActiveTab(tab); }}
            />
          )}

          {activeTab === 'students' && (
            <StudentsManagementView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              activeClass={activeClass}
              setActiveClass={setActiveClass}
              canManage={canManageClasses}
              showToast={showToast}
              askConfirm={askConfirm}
              exportExcelAoa={exportExcelAoa}
              xlsxReady={xlsxReady}
            />
          )}

          {activeTab === 'classes' && (
            <RosterManagementView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              activeClass={activeClass}
              setActiveClass={setActiveClass}
              canManage={canManageClasses}
              showToast={showToast}
              askConfirm={askConfirm}
              copyText={copyText}
              exportExcelAoa={exportExcelAoa}
            />
          )}

          {activeTab === 'filter' && (
            <SmartFilterView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              activeClass={activeClass}
              setActiveClass={setActiveClass}
              activeTestId={activeTestId}
              setActiveTestId={setActiveTestId}
              drafts={drafts}
              setDrafts={setDrafts}
              processRowsIntoDraft={processRowsIntoDraft}
              canEdit={canEditGrades}
              showToast={showToast}
              askConfirm={askConfirm}
              copyText={copyText}
              exportExcelAoa={exportExcelAoa}
              xlsxReady={xlsxReady}
            />
          )}

          {activeTab === 'database' && (
            <Database7TopicsView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              activeClass={activeClass}
              setActiveClass={setActiveClass}
              dbSubTab={dbSubTab}
              setDbSubTab={setDbSubTab}
              initialLookup={globalSearch}
              canEdit={canEditGrades}
              showToast={showToast}
              askConfirm={askConfirm}
              copyText={copyText}
              exportExcelAoa={exportExcelAoa}
              onJumpToFilter={(cls, testId) => {
                setActiveClass(cls);
                setActiveTestId(testId);
                setActiveTab('filter');
              }}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceTickView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              activeClass={activeClass}
              setActiveClass={setActiveClass}
              showToast={showToast}
              askConfirm={askConfirm}
              copyText={copyText}
              exportExcelAoa={exportExcelAoa}
            />
          )}

          {activeTab === 'bonus' && (
            <BonusPointsView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              activeClass={activeClass}
              setActiveClass={setActiveClass}
              currentRole={currentRole}
              showToast={showToast}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableLiveView
              store={store}
              updateStore={updateStore}
              nowTick={nowTick}
              classList={classList}
              canManage={canManageClasses}
              showToast={showToast}
              askConfirm={askConfirm}
              exportExcelAoa={exportExcelAoa}
              onOpenClass={(cls) => { setActiveClass(cls); setActiveTab('filter'); showToast(`Đã mở Lớp ${cls} tại Nhập điểm Excel`, 'info'); }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              store={store}
              classList={classList}
              getClassRoster={getClassRoster}
              exportExcelAoa={exportExcelAoa}
            />
          )}

          {activeTab === 'sheets' && (
            <GoogleSheetsView
              store={store}
              updateStore={updateStore}
              classList={classList}
              getClassRoster={getClassRoster}
              canSync={canEditGrades}
              showToast={showToast}
              exportExcelAoa={exportExcelAoa}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              store={store}
              setStore={setStore}
              updateStore={updateStore}
              currentRole={currentRole}
              onRequestRoleSwitch={requestRoleSwitch}
              onLogout={handleLogout}
              canManageSettings={canManageSettings}
              showToast={showToast}
              askConfirm={askConfirm}
              onResetFactory={() => {
                const fresh = buildInitialState();
                // Bảo toàn mật khẩu các cấp hiện tại khi đặt lại danh sách điểm/học sinh
                fresh.settings.rolePasswordHashes = {
                  ...fresh.settings.rolePasswordHashes,
                  ...(store.settings?.rolePasswordHashes || {}),
                };
                setStore(fresh);
                setDrafts({});
                try { window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(fresh)); } catch {}
                showToast('Đã đặt lại toàn bộ CSDL về mặc định (16 lớp · 680 HS)!', 'success');
              }}
            />
          )}
        </main>
      </div>

      {/* MODAL NHẬP MẬT KHẨU KHI CHUYỂN CẤP PHÂN QUYỀN */}
      {roleSwitchTarget && (
        <RoleSwitchPasswordModal
          currentRole={currentRole}
          targetRole={roleSwitchTarget}
          onClose={() => setRoleSwitchTarget(null)}
          onVerify={handleConfirmRoleSwitch}
        />
      )}

      {/* TOASTS */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`pointer-events-auto flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold bg-white
            ${t.type === 'success' ? 'border-emerald-200 text-emerald-800' :
              t.type === 'error' ? 'border-rose-200 text-rose-800' :
              t.type === 'warning' ? 'border-amber-200 text-amber-800' : 'border-blue-200 text-blue-800'}`}>
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
            {t.type === 'error' && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
            {t.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-[#1a73e8] shrink-0" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* CONFIRM MODAL */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-blue-100 space-y-4">
            <h3 className="text-base font-bold text-[#132a4e]">{confirmDialog.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{confirmDialog.message}</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmDialog(null)} className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200">Hủy bỏ</button>
              <button
                onClick={() => { confirmDialog.onConfirm(); setConfirmDialog(null); }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white ${confirmDialog.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#1a73e8] hover:bg-[#155ec4]'}`}
              >
                {confirmDialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 1: TỔNG QUAN HỆ THỐNG (DASHBOARD)
// ============================================================================
function DashboardView({ store, classList, totalStudents, savedTestsCount, drafts, nowTick, getClassRoster, onJump }) {
  const attendanceStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    Object.values(store.attendance || {}).forEach(clsObj => {
      Object.values(clsObj.sessions || {}).forEach(sess => {
        Object.values(sess.records || {}).forEach(code => {
          if (code === 'P' || code === 'L') present++;
          else if (code === 'A' || code === 'E') absent++;
        });
      });
    });
    return { present, absent };
  }, [store.attendance]);

  const topicChartData = useMemo(() => {
    return TOPICS.map((t, idx) => {
      let sum = 0;
      let count = 0;
      t.tests.forEach(test => {
        Object.values(store.savedDb || {}).forEach(clsObj => {
          Object.values(clsObj?.[test.id]?.scores || {}).forEach(sc => {
            const n = Number(sc);
            if (!Number.isNaN(n)) {
              sum += n;
              count++;
            }
          });
        });
      });
      return {
        name: t.short,
        avg: count > 0 ? Math.round(sum / count) : 0,
        count,
        fill: BAR_COLORS[idx % BAR_COLORS.length]
      };
    });
  }, [store.savedDb]);

  const draftClasses = Object.keys(drafts || {});
  const totalSlots = classList.length * ALL_TESTS.length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => onJump('students')}
          className="cursor-pointer bg-gradient-to-br from-[#e7f1ff] to-[#f4f9ff] border border-blue-200/70 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:shadow-md transition"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#1a73e8] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#132a4e] leading-tight">{totalStudents}</p>
            <p className="text-xs font-semibold text-slate-600">Tổng số học sinh</p>
          </div>
        </div>

        <div
          onClick={() => onJump('classes')}
          className="cursor-pointer bg-gradient-to-br from-[#e6faef] to-[#f3fdf8] border border-emerald-200/70 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:shadow-md transition"
        >
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#132a4e] leading-tight">{classList.length}</p>
            <p className="text-xs font-semibold text-slate-600">Tổng số lớp học</p>
          </div>
        </div>

        <div
          onClick={() => onJump('database')}
          className="cursor-pointer bg-gradient-to-br from-[#fff7e6] to-[#fffbf2] border border-amber-200/70 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:shadow-md transition"
        >
          <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#132a4e] leading-tight">
              {savedTestsCount}<span className="text-sm font-bold text-slate-400">/{totalSlots}</span>
            </p>
            <p className="text-xs font-semibold text-slate-600">Bài Test đã lưu CSDL</p>
          </div>
        </div>

        <div
          onClick={() => onJump('attendance')}
          className="cursor-pointer bg-gradient-to-br from-[#ffecee] to-[#fff5f6] border border-rose-200/70 rounded-2xl p-4 flex items-center gap-3.5 shadow-xs hover:shadow-md transition"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <CheckSquare className="w-6 h-6" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#132a4e] leading-tight">
              {attendanceStats.present} <span className="text-xs font-bold text-rose-600">/ {attendanceStats.absent} vắng</span>
            </p>
            <p className="text-xs font-semibold text-slate-600">Lượt điểm danh đã ghi</p>
          </div>
        </div>
      </div>

      {draftClasses.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Đang có {draftClasses.length} lớp có bản nháp nhập điểm Excel chưa lưu vào CSDL ({draftClasses.join(', ')}).</span>
          </div>
          <button
            onClick={() => onJump('filter', draftClasses[0])}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold transition"
          >
            Kiểm tra &amp; Lưu ngay →
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-blue-100/80 shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#132a4e]">Thống kê điểm trung bình theo 7 Chủ đề (Thang 1000)</h2>
              <p className="text-xs text-slate-500">Tự động cập nhật khi bạn lưu điểm từ file Excel hoặc sổ điểm.</p>
            </div>
            <button onClick={() => onJump('filter')} className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#1a73e8] text-xs font-bold hover:bg-blue-100">
              + Nhập điểm Excel
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topicChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis domain={[0, 1000]} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip formatter={(v) => [`${v} điểm`, 'Điểm TB']} />
                <Bar dataKey="avg" radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {topicChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-blue-100/80 shadow-xs p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#132a4e]">Hoạt động gần đây</h2>
              <span className="text-[11px] font-semibold text-slate-400">{nowTick.toLocaleTimeString('vi-VN')}</span>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {(store.auditLogs || []).slice(0, 6).map(log => (
                <div key={log.id} className="p-2.5 rounded-xl bg-[#f7faff] border border-blue-100/70 text-xs">
                  <div className="flex items-center justify-between gap-2 font-bold text-[#132a4e]">
                    <span className="truncate">{log.action}</span>
                    <span className="text-[10px] font-normal text-slate-400 shrink-0">{log.time}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{log.target} — {log.detail}</p>
                </div>
              ))}
            </div>
          </div>
          <button onClick={() => onJump('settings')} className="w-full py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1a73e8] text-xs font-bold transition">
            Xem toàn bộ nhật ký →
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-blue-100/80 shadow-xs p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#132a4e]">Truy cập nhanh các lớp học ({classList.length} lớp)</h2>
          <button onClick={() => onJump('timetable')} className="text-xs font-bold text-[#1a73e8] hover:underline">
            Xem Thời khóa biểu Live →
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5">
          {classList.map(cls => {
            const count = getClassRoster(cls).length;
            const testsDone = ALL_TESTS.filter(t => Object.keys(store.savedDb[cls]?.[t.id]?.scores || {}).length > 0).length;
            return (
              <button
                key={cls}
                onClick={() => onJump('students', cls)}
                className="p-3 rounded-xl border border-blue-100 bg-[#f7faff] hover:bg-[#1a73e8] hover:text-white group transition text-left"
              >
                <p className="text-sm font-extrabold text-[#132a4e] group-hover:text-white">Lớp {cls}</p>
                <p className="text-[11px] text-slate-500 group-hover:text-blue-100">{count} HS · {testsDone}/12 test</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 1B: QUẢN LÝ HỌC SINH
// ============================================================================
function StudentsManagementView({
  store, updateStore, classList, getClassRoster, activeClass, setActiveClass,
  canManage, showToast, askConfirm, exportExcelAoa, xlsxReady
}) {
  const [newGrade, setNewGrade] = useState('Khối 5');
  const [newClassName, setNewClassName] = useState('');
  const [classSearch, setClassSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [studentSearch, setStudentSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [manualModal, setManualModal] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualStatus, setManualStatus] = useState('');
  const [editStudent, setEditStudent] = useState(null);
  const [transferModal, setTransferModal] = useState(false);
  const [transferDest, setTransferDest] = useState('');

  const pageSize = 10;
  const roster = getClassRoster(activeClass);

  const visibleClasses = useMemo(() => {
    return classList.filter(c => {
      const g = store.classGrades?.[c] || inferGradeFromClassName(c);
      if (gradeFilter !== 'ALL' && g !== gradeFilter) return false;
      if (classSearch && !removeVietnameseTones(c).includes(removeVietnameseTones(classSearch))) return false;
      return true;
    });
  }, [classList, store.classGrades, gradeFilter, classSearch]);

  const filteredStudents = useMemo(() => {
    const q = removeVietnameseTones(studentSearch);
    return roster.filter(st => !q || removeVietnameseTones(`${st.id} ${st.name}`).includes(q));
  }, [roster, studentSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedStudents = filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleCreateClass = (e) => {
    e.preventDefault();
    const name = newClassName.trim();
    if (!name) { showToast('Vui lòng nhập tên lớp mới.', 'warning'); return; }
    if (classList.includes(name)) { showToast(`Lớp "${name}" đã tồn tại.`, 'warning'); return; }
    updateStore('rosters', prev => ({ ...prev, [name]: [] }), {
      action: 'Tạo lớp mới', target: `Lớp ${name}`, detail: `${newGrade} · Năm học ${store.settings.academicYear}`
    });
    updateStore('classGrades', prev => ({ ...prev, [name]: newGrade }));
    setActiveClass(name);
    setNewClassName('');
    showToast(`Đã tạo lớp ${name} (${newGrade})!`, 'success');
  };

  const handleAddManualStudent = (e) => {
    e.preventDefault();
    const clean = stripLeadingStt(manualName);
    if (!clean) { showToast('Vui lòng nhập họ tên học sinh.', 'warning'); return; }
    const newId = `HS${String(Date.now()).slice(-4)}`;
    updateStore('rosters', prev => ({
      ...prev,
      [activeClass]: [...(prev[activeClass] || []), { id: newId, name: clean, status: manualStatus, customStt: '' }]
    }), { action: 'Thêm học sinh', target: `${newId} - ${clean}`, detail: `Thêm thủ công vào Lớp ${activeClass}` });
    setManualName('');
    setManualStatus('');
    setManualModal(false);
    showToast(`Đã thêm ${clean} (${newId}) vào Lớp ${activeClass}!`, 'success');
  };

  const handleImportRosterExcel = (e) => {
    const file = e.target.files?.[0];
    if (!file || !window.XLSX) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const wb = window.XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        const names = [];
        rows.forEach((r, idx) => {
          const text = stripLeadingStt(r[1] || r[0] || '');
          if (!text || (idx === 0 && /ho\s*(va\s*)?ten|name/i.test(removeVietnameseTones(text)))) return;
          if (!/^\d+$/.test(text)) names.push(text);
        });
        if (!names.length) { showToast('Không tìm thấy tên học sinh trong file Excel.', 'warning'); return; }
        const existingSet = new Set(roster.map(s => normalizeName(s.name)));
        const fresh = names.filter(n => !existingSet.has(normalizeName(n))).map((name, i) => ({
          id: `HS${String(Date.now() + i).slice(-5)}`, name, status: 'HS mới', customStt: ''
        }));
        if (!fresh.length) { showToast('Tất cả học sinh trong file đã có trong lớp.', 'info'); return; }
        updateStore('rosters', prev => ({ ...prev, [activeClass]: [...(prev[activeClass] || []), ...fresh] }), {
          action: 'Nhập DS học sinh Excel', target: `Lớp ${activeClass}`, detail: `Thêm ${fresh.length} HS từ ${file.name}`
        });
        showToast(`Đã nhập ${fresh.length} học sinh mới vào Lớp ${activeClass}!`, 'success');
      } catch {
        showToast('Lỗi đọc file Excel danh sách học sinh.', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleSaveEditStudent = (e) => {
    e.preventDefault();
    if (!editStudent || !editStudent.name.trim()) return;
    updateStore('rosters', prev => ({
      ...prev,
      [activeClass]: (prev[activeClass] || []).map(s =>
        s.id === editStudent.id ? { ...s, name: editStudent.name.trim(), status: editStudent.status } : s
      )
    }), { action: 'Cập nhật hồ sơ HS', target: `${editStudent.id}`, detail: `${editStudent.name.trim()} (${editStudent.status || 'Đang học'})` });
    setEditStudent(null);
    showToast('Đã cập nhật thông tin học sinh!', 'success');
  };

  const handleBatchTransfer = () => {
    if (!selectedIds.length || !transferDest || transferDest === activeClass) return;
    const moving = (store.rosters[activeClass] || []).filter(s => selectedIds.includes(s.id));
    updateStore('rosters', prev => ({
      ...prev,
      [activeClass]: (prev[activeClass] || []).filter(s => !selectedIds.includes(s.id)),
      [transferDest]: [...(prev[transferDest] || []), ...moving]
    }), {
      action: 'Chuyển lớp hàng loạt',
      target: `${moving.length} HS (${activeClass} → ${transferDest})`,
      detail: 'Bảo toàn Mã HS và lịch sử điểm'
    });
    setSelectedIds([]);
    setTransferModal(false);
    showToast(`Đã chuyển ${moving.length} học sinh sang Lớp ${transferDest}!`, 'success');
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleCreateClass} className="lg:col-span-4 bg-white rounded-2xl border border-blue-100 shadow-xs p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-[#132a4e] font-bold text-sm">
            <FolderKanban className="w-4 h-4 text-[#1a73e8]" />
            <span>Tạo lớp mới</span>
          </div>

          <div className="grid grid-cols-12 items-center gap-2 text-xs">
            <label className="col-span-4 font-semibold text-slate-600">Năm học</label>
            <input
              readOnly
              value={store.settings.academicYear}
              className="col-span-8 px-3 py-2 rounded-xl border border-blue-100 bg-[#f7faff] font-semibold text-slate-700"
            />
          </div>

          <div className="grid grid-cols-12 items-center gap-2 text-xs">
            <label className="col-span-4 font-semibold text-slate-600">Khối</label>
            <select
              value={newGrade}
              onChange={e => setNewGrade(e.target.value)}
              className="col-span-8 px-3 py-2 rounded-xl border border-blue-200 bg-white font-semibold text-slate-700 outline-none focus:border-[#1a73e8]"
            >
              {GRADE_ORDER.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-12 items-center gap-2 text-xs">
            <label className="col-span-4 font-semibold text-slate-600">Tên lớp</label>
            <input
              value={newClassName}
              onChange={e => setNewClassName(e.target.value)}
              placeholder="Ví dụ: 5/17, 4/1..."
              disabled={!canManage}
              className="col-span-8 px-3 py-2 rounded-xl border border-blue-200 bg-white font-semibold text-slate-800 outline-none focus:border-[#1a73e8]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setNewClassName('')}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!canManage}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" /> Tạo lớp
            </button>
          </div>
        </form>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-blue-100 shadow-xs p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#132a4e] font-bold text-sm">
              <Users className="w-4 h-4 text-[#1a73e8]" />
              <span>Danh sách lớp học ({visibleClasses.length})</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  value={classSearch}
                  onChange={e => setClassSearch(e.target.value)}
                  placeholder="Tìm kiếm lớp..."
                  className="pl-8 pr-3 py-1.5 w-36 sm:w-44 rounded-xl border border-blue-100 bg-[#f7faff] text-xs outline-none focus:bg-white focus:border-[#1a73e8]"
                />
              </div>
              <select
                value={gradeFilter}
                onChange={e => setGradeFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-blue-100 bg-[#f7faff] text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Tất cả khối</option>
                {GRADE_ORDER.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
              {canManage && (
                <button
                  onClick={() => setManualModal(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] text-white text-xs font-bold flex items-center gap-1 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm học sinh
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-44 overflow-y-auto pr-1">
            {visibleClasses.map(cls => {
              const active = cls === activeClass;
              const cnt = store.rosters?.[cls]?.length || 0;
              return (
                <button
                  key={cls}
                  onClick={() => { setActiveClass(cls); setPage(1); setSelectedIds([]); }}
                  className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1 relative ${
                    active
                      ? 'bg-gradient-to-br from-[#1e7cf5] to-[#155ec4] text-white border-[#155ec4] shadow-md'
                      : 'bg-[#f5f9ff] hover:bg-blue-50 text-[#132a4e] border-blue-100'
                  }`}
                >
                  <Users className={`w-4 h-4 ${active ? 'text-white' : 'text-[#1a73e8]'}`} />
                  <span className="text-sm font-extrabold leading-tight">{cls}</span>
                  <span className={`text-[11px] font-medium ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                    {cnt} học sinh
                  </span>
                  {active && (
                    <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-white/25 flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 text-white" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-blue-100 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-blue-100 bg-[#f8fbff] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold text-[#132a4e] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#1a73e8]" />
              <span>Danh sách học sinh lớp {activeClass}</span>
              <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#1a73e8] text-[11px] font-bold">{roster.length} HS</span>
            </h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                value={studentSearch}
                onChange={e => { setStudentSearch(e.target.value); setPage(1); }}
                placeholder="Tìm tên hoặc mã HS..."
                className="pl-8 pr-3 py-1 rounded-xl border border-blue-200 bg-white text-xs w-44 outline-none focus:border-[#1a73e8]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <label className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Nhập từ Excel
                <input type="file" accept=".xlsx,.xls,.csv" disabled={!xlsxReady} onChange={handleImportRosterExcel} className="hidden" />
              </label>
            )}
            {canManage && (
              <button
                onClick={() => setManualModal(true)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-[#1a73e8] border border-blue-200 text-xs font-bold flex items-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm thủ công
              </button>
            )}
            {canManage && (
              <button
                onClick={() => {
                  if (!selectedIds.length) { showToast('Hãy tích chọn ít nhất 1 học sinh để chuyển lớp.', 'info'); return; }
                  setTransferDest(classList.find(c => c !== activeClass) || activeClass);
                  setTransferModal(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-slate-700 border border-blue-200 text-xs font-bold flex items-center gap-1 transition"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 text-[#1a73e8]" /> Chuyển lớp {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
              </button>
            )}
            <button
              onClick={() => exportExcelAoa({
                [`Lop_${activeClass.replace('/', '.')}`]: [
                  ['STT', 'Mã HS', 'Họ và tên', 'Lớp', 'Trạng thái'],
                  ...roster.map(s => [s.stt, s.id, s.name, activeClass, s.status || 'Đang học'])
                ]
              }, `Danh_Sach_Lop_${activeClass.replace('/', '.')}.xlsx`)}
              className="px-3 py-1.5 rounded-xl bg-[#1a73e8] text-white text-xs font-bold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Xuất Excel
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f5f9ff] border-b border-blue-100 text-slate-600 font-bold">
              <tr>
                <th className="px-3 py-2.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={pagedStudents.length > 0 && pagedStudents.every(s => selectedIds.includes(s.id))}
                    onChange={e => {
                      if (e.target.checked) setSelectedIds(prev => Array.from(new Set([...prev, ...pagedStudents.map(s => s.id)])));
                      else setSelectedIds(prev => prev.filter(id => !pagedStudents.some(s => s.id === id)));
                    }}
                  />
                </th>
                <th className="px-3 py-2.5 w-14 text-center">STT</th>
                <th className="px-3 py-2.5 w-24">Mã HS</th>
                <th className="px-3 py-2.5 min-w-[200px]">Họ và tên</th>
                <th className="px-3 py-2.5 w-24 text-center">Lớp</th>
                <th className="px-3 py-2.5 w-32 text-center">Trạng thái</th>
                {canManage && <th className="px-3 py-2.5 w-24 text-center">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedStudents.map(st => (
                <tr key={st.id} className="hover:bg-blue-50/30 transition">
                  <td className="px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(st.id)}
                      onChange={() => setSelectedIds(prev => prev.includes(st.id) ? prev.filter(x => x !== st.id) : [...prev, st.id])}
                    />
                  </td>
                  <td className="px-3 py-2.5 text-center font-semibold text-slate-500">{st.stt}</td>
                  <td className="px-3 py-2.5 font-mono font-bold text-[#1a73e8]">{st.id}</td>
                  <td className={`px-3 py-2.5 font-semibold ${st.isDropped ? 'line-through text-slate-400' : 'text-slate-800'}`}>{st.name}</td>
                  <td className="px-3 py-2.5 text-center font-semibold text-slate-600">{activeClass}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      st.isDropped ? 'bg-slate-100 text-slate-500' : st.status === 'HS mới' ? 'bg-blue-100 text-[#1a73e8]' : 'bg-emerald-100 text-emerald-700'
                    }`}>
                      {st.status || 'Đang học'}
                    </span>
                  </td>
                  {canManage && (
                    <td className="px-3 py-2.5 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setEditStudent({ id: st.id, name: st.name, status: st.status })}
                          className="p-1.5 rounded-lg text-[#1a73e8] hover:bg-blue-50"
                          title="Chỉnh sửa"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => askConfirm(
                            `Cho học sinh "${st.name}" ngừng học?`,
                            'Để bảo toàn lịch sử điểm và điểm danh, học sinh sẽ được đánh dấu "Đã nghỉ" thay vì xóa vĩnh viễn.',
                            () => {
                              updateStore('rosters', prev => ({
                                ...prev,
                                [activeClass]: prev[activeClass].map(x => x.id === st.id ? { ...x, status: 'Đã nghỉ' } : x)
                              }), { action: 'Đánh dấu đã nghỉ', target: `${st.id} - ${st.name}`, detail: `Lớp ${activeClass}` });
                              showToast(`Đã đánh dấu "${st.name}" là Đã nghỉ.`, 'info');
                            },
                            'Đánh dấu Đã nghỉ',
                            true
                          )}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                          title="Đánh dấu đã nghỉ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {pagedStudents.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="py-8 text-center text-slate-400">Không tìm thấy học sinh phù hợp.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="p-3.5 border-t border-blue-100 bg-[#f8fbff] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 font-medium">
            Hiển thị {filteredStudents.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredStudents.length)} / {filteredStudents.length} học sinh
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={safePage <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-blue-100 bg-white disabled:opacity-40 hover:bg-blue-50"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).slice(0, 7).map(n => (
              <button
                key={n}
                onClick={() => setPage(n)}
                className={`w-7 h-7 rounded-lg font-bold transition ${
                  n === safePage ? 'bg-[#1a73e8] text-white shadow-xs' : 'bg-white border border-blue-100 text-slate-600 hover:bg-blue-50'
                }`}
              >
                {n}
              </button>
            ))}
            <button
              disabled={safePage >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-blue-100 bg-white disabled:opacity-40 hover:bg-blue-50"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {manualModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleAddManualStudent} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3.5 shadow-2xl border border-blue-100">
            <h3 className="text-sm font-bold text-[#132a4e]">Thêm học sinh vào Lớp {activeClass}</h3>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Họ và tên học sinh</label>
              <input
                autoFocus
                required
                value={manualName}
                onChange={e => setManualName(e.target.value)}
                placeholder="Nguyễn Văn An"
                className="w-full px-3 py-2 rounded-xl border border-blue-200 text-xs outline-none focus:border-[#1a73e8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Trạng thái</label>
              <select
                value={manualStatus}
                onChange={e => setManualStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-blue-200 text-xs bg-white"
              >
                <option value="">Đang học</option>
                <option value="HS mới">HS mới</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setManualModal(false)} className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-semibold">Hủy</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">Lưu học sinh</button>
            </div>
          </form>
        </div>
      )}

      {editStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditStudent} className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3.5 shadow-2xl border border-blue-100">
            <h3 className="text-sm font-bold text-[#132a4e]">Chỉnh sửa học sinh ({editStudent.id})</h3>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Họ và tên</label>
              <input
                required
                value={editStudent.name}
                onChange={e => setEditStudent(p => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-blue-200 text-xs outline-none focus:border-[#1a73e8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Trạng thái</label>
              <select
                value={editStudent.status}
                onChange={e => setEditStudent(p => ({ ...p, status: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-blue-200 text-xs bg-white"
              >
                <option value="">Đang học</option>
                <option value="HS mới">HS mới</option>
                <option value="Đã nghỉ">Đã nghỉ</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditStudent(null)} className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-semibold">Hủy</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">Cập nhật</button>
            </div>
          </form>
        </div>
      )}

      {transferModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3.5 shadow-2xl border border-blue-100">
            <h3 className="text-sm font-bold text-[#132a4e]">Chuyển lớp ({selectedIds.length} học sinh)</h3>
            <p className="text-xs text-slate-600">Mã định danh Student_ID và lịch sử điểm sẽ được bảo toàn khi chuyển lớp.</p>
            <select
              value={transferDest}
              onChange={e => setTransferDest(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-blue-200 text-xs bg-white font-semibold"
            >
              {classList.filter(c => c !== activeClass).map(c => (
                <option key={c} value={c}>Lớp {c}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setTransferModal(false)} className="px-3.5 py-2 rounded-xl bg-slate-100 text-xs font-semibold">Hủy</button>
              <button onClick={handleBatchTransfer} className="px-4 py-2 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">Xác nhận chuyển</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 2: BỘ LỌC & NHẬP ĐIỂM THÔNG MINH (HỖ TRỢ ĐA CỘT TEST CÙNG LÚC)
// ============================================================================
function SmartFilterView({
  store, updateStore, classList, getClassRoster, activeClass, setActiveClass,
  activeTestId, setActiveTestId, drafts, setDrafts, processRowsIntoDraft,
  canEdit, showToast, askConfirm, copyText, exportExcelAoa, xlsxReady
}) {
  const [sourceMode, setSourceMode] = useState('file');
  const [targetClassOpt, setTargetClassOpt] = useState('AUTO');
  const [mergeMode, setMergeMode] = useState('keep_higher');
  const [takeHighest, setTakeHighest] = useState(true);
  const [convertPct, setConvertPct] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const curTest = TEST_BY_ID[activeTestId] || ALL_TESTS[0];
  const curTopic = TOPICS.find(t => t.id === curTest.topicId) || TOPICS[0];

  const detectClassFromNameOrRows = (fileName, rows, nameCol) => {
    const m = String(fileName || '').match(/(?:^|[^\d])([1-5])\s*[./_\-\s](\d{1,2})(?!\d)/);
    if (m) {
      const cand = `${m[1]}/${parseInt(m[2], 10)}`;
      if (classList.includes(cand)) return cand;
    }
    const nameSet = new Set();
    for (let i = 0; i < Math.min(rows.length, 120); i++) {
      const ext = extractNameAndTrailingScore(rows[i]?.[nameCol] || '');
      if (ext.name) nameSet.add(normalizeName(ext.name));
    }
    let bestCls = null, bestHits = 0;
    classList.forEach(cls => {
      let hits = 0;
      getClassRoster(cls).forEach(st => { if (nameSet.has(normalizeName(st.name))) hits++; });
      if (hits > bestHits) { bestHits = hits; bestCls = cls; }
    });
    return bestHits >= 2 ? bestCls : null;
  };

  const handleFiles = (files) => {
    if (!files?.length || !window.XLSX) return;
    let done = 0, firstCls = null, firstTestId = null;
    Promise.all(Array.from(files).map(file => new Promise(res => {
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const wb = window.XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
          const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
          const detectedTopicId = detectTopicFromFileName(file.name);
          const effectiveTestId = detectedTopicId
            ? (TOPICS.find(t => t.id === detectedTopicId)?.tests[0]?.id || activeTestId)
            : activeTestId;
          const cols = autoDetectColumns(rows, detectedTopicId || curTopic.id, effectiveTestId);
          const cls = targetClassOpt === 'AUTO' ? detectClassFromNameOrRows(file.name, rows, cols.nameCol) : targetClassOpt;
          if (!cls) { showToast(`Không nhận diện được lớp của "${file.name}".`, 'warning'); res(); return; }
          if (processRowsIntoDraft(cls, file.name, rows, effectiveTestId, takeHighest, convertPct)) {
            done++;
            if (!firstCls) firstCls = cls;
            if (!firstTestId) firstTestId = effectiveTestId;
          }
        } catch { showToast(`Lỗi đọc file "${file.name}".`, 'error'); }
        res();
      };
      reader.readAsArrayBuffer(file);
    }))).then(() => {
      if (done > 0) {
        if (firstTestId) setActiveTestId(firstTestId);
        setActiveClass(firstCls);
        showToast(`Đã lọc ${done} file (tự động nhận diện đa cột Test) vào bản nháp!`, 'success');
      }
    });
  };

  const handlePasteProcess = () => {
    if (!pasteText.trim()) { showToast('Hãy dán dữ liệu trước khi bấm Lọc.', 'warning'); return; }
    const rows = pasteText.trim().split(/\r?\n/).filter(Boolean).map(l => l.includes('\t') ? l.split('\t') : [l]);
    const cols = autoDetectColumns(rows, curTopic.id, activeTestId);
    const cls = targetClassOpt === 'AUTO' ? (detectClassFromNameOrRows('', rows, cols.nameCol) || activeClass) : targetClassOpt;
    if (processRowsIntoDraft(cls, 'Dán từ Google Sheets', rows, activeTestId, takeHighest, convertPct)) {
      setActiveClass(cls);
      showToast(`Đã lọc dữ liệu dán vào bản nháp Lớp ${cls}!`, 'success');
    }
  };

  const sampleCd5Rows = [
    ['Dấu thời gian', 'Họ Và Tên ', 'Thành Viên Mới Đăng Ký thêm ', 'Số Thứ Tự', 'Test 1', 'Test 2'],
    ['2026-12-19 08:10', 'Hồ Bảo An', '', '1', '890', '945'],
    ['2026-12-19 08:11', 'Nguyễn Đan Anh', '', '2', '780', '835'],
    ['2026-12-19 08:12', 'Lê Đình Gia Huy', '', '14', '670', '0'],
    ['2026-12-19 08:14', 'Vi Huỳnh Anh Khoa', '', '18', '32', '36'],
    ['2026-12-19 08:16', 'Vi Huỳnh Anh Khoa', '', '18', '320', '360'],
    ['2026-12-19 08:19', 'Vi Huỳnh Anh Khoa', '', '18', '320', '360'],
    ['2026-12-19 08:20', 'Thạch Thiên Phú', '', '29', '560', '0'],
    ['2026-12-19 08:21', 'Vũ Hồng Phúc', '', '31', '725', '64'],
    ['2026-12-19 08:25', 'Vũ Hồng Phúc', '', '31', '890', '835'],
    ['2026-12-19 08:26', 'Nguyễn Đức Trí', '', '41', '615', '725'],
    ['2026-12-19 08:28', 'Nguyễn Đức Trí', '', '41', '780', '945'],
    ['2026-12-19 08:30', 'Thành Viên Mới Đăng Ký thêm', 'Trần Hoàng Gia Khang', '46', '850', '900']
  ];

  const handleLoadSampleCd5 = () => {
    setActiveTestId('cd5_t1');
    processRowsIntoDraft('5/2', '5_2 CD  5 (Câu trả lời).xlsx', sampleCd5Rows, 'cd5_t1', takeHighest, convertPct);
    setActiveClass('5/2');
    showToast('Đã nạp mẫu CĐ5 (2 Test: Test 1 & Test 2 · Lớp 5/2)!', 'success');
  };

  const handleDownloadSampleCd5 = () => {
    exportExcelAoa({ 'Cau_tra_loi': sampleCd5Rows }, '5_2 CD  5 (Câu trả lời).xlsx');
  };

  const saveDraftToDb = (cls) => {
    const d = drafts[cls];
    if (!d) { showToast(`Lớp ${cls} chưa có bản nháp.`, 'warning'); return; }
    const mappedCols = (d.scoreCols || []).filter(sc => sc.testId);
    if (!mappedCols.length) { showToast('Chưa có cột Test nào được ánh xạ để lưu.', 'warning'); return; }

    updateStore('savedDb', prev => {
      const clsObj = { ...(prev[cls] || {}) };
      mappedCols.forEach(sc => {
        const tId = sc.testId;
        const existing = clsObj[tId] || { scores: {}, notes: {} };
        const nextScores = { ...(existing.scores || {}) };
        const nextNotes = { ...(existing.notes || {}) };
        d.entries.forEach(en => {
          const val = en.scores?.[tId];
          if (val === null || val === undefined || val === '') return;
          const newVal = Number(val);
          if (Number.isNaN(newVal)) return;
          const oldVal = nextScores[en.id];
          if (mergeMode === 'overwrite' || oldVal === undefined) nextScores[en.id] = newVal;
          else if (mergeMode === 'keep_higher') nextScores[en.id] = Math.max(Number(oldVal), newVal);
          if (en.notes?.[tId]) nextNotes[en.id] = en.notes[tId];
        });
        clsObj[tId] = { scores: nextScores, notes: nextNotes, savedAt: formatNow(), sourceName: d.sourceName };
      });
      return { ...prev, [cls]: clsObj };
    }, {
      action: 'Lưu điểm Excel',
      target: `Lớp ${cls} (${mappedCols.map(c => TEST_BY_ID[c.testId]?.short || c.testId).join(', ')})`,
      detail: `Lưu đồng thời ${mappedCols.length} bài Test từ ${d.sourceName} (Chế độ: ${mergeMode})`
    });

    setDrafts(prev => { const n = { ...prev }; delete n[cls]; return n; });
    showToast(`Đã lưu đồng thời ${mappedCols.length} bài Test cho Lớp ${cls}!`, 'success');
  };

  const roster = getClassRoster(activeClass);
  const draft = drafts[activeClass];
  const displayCols = useMemo(() => {
    if (draft?.scoreCols) {
      const mapped = draft.scoreCols.filter(sc => sc.testId);
      if (mapped.length > 0) return mapped;
    }
    return [{ colIdx: -1, header: curTest.label, testId: activeTestId }];
  }, [draft, activeTestId, curTest.label]);

  const rows = roster.map(st => {
    const dEntry = draft ? draft.entries.find(x => x.id === st.id) : null;
    const dbScores = {};
    const newScores = {};
    const finalScores = {};
    let hasAnyDiff = false;
    const diffNotes = [];

    displayCols.forEach(sc => {
      const tId = sc.testId;
      const dbVal = store.savedDb[activeClass]?.[tId]?.scores?.[st.id];
      dbScores[tId] = dbVal !== undefined ? dbVal : null;
      const nVal = dEntry ? (dEntry.scores?.[tId] ?? null) : null;
      newScores[tId] = nVal;
      finalScores[tId] = draft ? nVal : dbScores[tId];
      if (dbScores[tId] !== null && nVal !== null && Number(dbScores[tId]) !== Number(nVal)) {
        hasAnyDiff = true;
        diffNotes.push(`[${TEST_BY_ID[tId]?.label || tId}] Khác CSDL (${dbScores[tId]} → ${nVal})`);
      }
    });

    const baseNote = dEntry ? dEntry.note : (store.savedDb[activeClass]?.[activeTestId]?.notes?.[st.id] || st.status || '');
    const needsCheck = Boolean((dEntry && dEntry.needsCheck) || hasAnyDiff);
    const hasAnyScore = displayCols.some(sc => finalScores[sc.testId] !== null && finalScores[sc.testId] !== undefined);
    return {
      ...st, dbScores, newScores, finalScores, needsCheck, hasAnyScore,
      note: [baseNote, ...diffNotes].filter(Boolean).join(' · ')
    };
  });

  const cntHas = rows.filter(r => r.hasAnyScore).length;
  const cntMissing = rows.filter(r => !r.hasAnyScore && !r.isDropped).length;
  const cntCheck = rows.filter(r => r.needsCheck).length;

  const filtered = rows.filter(r => {
    if (search && !removeVietnameseTones(r.name).includes(removeVietnameseTones(search))) return false;
    if (statusFilter === 'has') return r.hasAnyScore;
    if (statusFilter === 'missing') return !r.hasAnyScore && !r.isDropped;
    if (statusFilter === 'check') return r.needsCheck;
    return true;
  });

  if (!canEdit) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-blue-100 text-center space-y-2">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="font-bold text-slate-800">Vai trò Trợ giảng không được phép nhập điểm hàng loạt</p>
        <p className="text-xs text-slate-500">Hãy chuyển sang vai trò Admin hoặc Giáo viên ở thanh trên cùng.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-blue-100/80 shadow-xs p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#132a4e]">1. Chọn Chủ đề &amp; Bài kiểm tra (Tự động nhận diện khi tải file)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={handleLoadSampleCd5} className="px-3 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition">
              ✨ Chạy mẫu CĐ5 (2 Test · Lớp 5/2)
            </button>
            <button onClick={handleDownloadSampleCd5} className="px-3 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1a73e8] text-xs font-bold transition">
              📥 Tải file mẫu 2 Test (.xlsx)
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TOPICS.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTestId(t.tests[0].id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                t.id === curTopic.id ? 'bg-[#1a73e8] text-white border-[#1a73e8]' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50'
              }`}
            >
              {t.name} ({t.tests.length} Test)
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          {curTopic.tests.map(test => (
            <button
              key={test.id}
              onClick={() => setActiveTestId(test.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                test.id === activeTestId ? 'bg-blue-50 text-[#1a73e8] border-[#1a73e8] font-bold' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {test.label} ({test.short})
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-blue-100/80 shadow-xs p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#132a4e]">2. Tải file Excel / CSV hoặc Dán Google Sheets (Hỗ trợ đa cột Test 1, Test 2, Test 3)</h2>
          <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            <button onClick={() => setSourceMode('file')} className={`px-3 py-1 rounded-lg ${sourceMode === 'file' ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'}`}>📂 File Excel/CSV</button>
            <button onClick={() => setSourceMode('paste')} className={`px-3 py-1 rounded-lg ${sourceMode === 'paste' ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'}`}>📋 Dán Google Sheets</button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#f7faff] p-3 rounded-xl border border-blue-100 text-xs">
          <div>
            <label className="font-bold text-slate-500 block mb-1">Lớp đích</label>
            <select value={targetClassOpt} onChange={e => setTargetClassOpt(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white font-semibold">
              <option value="AUTO">Tự nhận diện theo tên file (vd: 5_2) / tên HS</option>
              {classList.map(c => <option key={c} value={c}>Lớp {c}</option>)}
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-500 block mb-1">Quy tắc lưu đè CSDL</label>
            <select value={mergeMode} onChange={e => setMergeMode(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-blue-200 bg-white font-semibold">
              <option value="keep_higher">Giữ điểm cao hơn (khuyên dùng)</option>
              <option value="overwrite">Ghi đè bằng điểm mới lọc</option>
              <option value="fill_empty">Chỉ điền vào ô đang trống</option>
            </select>
          </div>
          <div className="flex flex-col justify-center gap-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={takeHighest} onChange={e => setTakeHighest(e.target.checked)} />
              <span>Nộp nhiều lần → lấy điểm cao nhất (độc lập từng Test)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={convertPct} onChange={e => setConvertPct(e.target.checked)} />
              <span>Quy đổi % (&lt;100) sang thang 1000</span>
            </label>
          </div>
        </div>

        {sourceMode === 'file' ? (
          <label
            onDragEnter={e => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
            onDragOver={e => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; setIsDragging(true); }}
            onDragLeave={e => { e.preventDefault(); e.stopPropagation(); if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false); }}
            onDrop={e => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
              if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-5 cursor-pointer transition text-center ${
              isDragging ? 'border-[#1a73e8] bg-blue-100/70 ring-2 ring-blue-300' : 'border-blue-200 hover:border-[#1a73e8] hover:bg-blue-50/40'
            }`}
          >
            <Upload className="w-7 h-7 text-[#1a73e8] mb-1.5 pointer-events-none" />
            <p className="text-xs sm:text-sm font-bold text-[#132a4e] pointer-events-none">
              {isDragging ? '📥 Thả file Excel / CSV vào đây để lọc điểm ngay!' : 'Chọn hoặc kéo thả file Google Forms / Excel (.xlsx, .xls, .csv)'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 pointer-events-none">Tự nhận diện Lớp &amp; Chủ đề từ tên file (vd: <strong>5_2 CD  5 (Câu trả lời).xlsx</strong>), đọc đủ cả Test 1, Test 2, Test 3 và giữ nguyên điểm 0</p>
            <input type="file" accept=".xlsx,.xls,.csv" multiple disabled={!xlsxReady} onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} className="hidden" />
          </label>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={4}
              value={pasteText}
              onChange={e => setPasteText(e.target.value)}
              placeholder="Dán bảng từ Google Sheets (có thể gồm nhiều cột Test 1, Test 2)..."
              className="w-full rounded-xl border border-blue-200 p-3 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setPasteText('')} className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold">Xóa ô dán</button>
              <button onClick={handlePasteProcess} className="px-4 py-1.5 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">⚡ Lọc &amp; Xếp vào lớp</button>
            </div>
          </div>
        )}

        {draft?.scoreCols?.length > 0 && (
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
            <p className="text-xs font-bold text-[#132a4e]">🎯 Ánh xạ cột Test phát hiện từ file "{draft.sourceName}" ({draft.scoreCols.length} cột điểm):</p>
            <div className="flex flex-wrap gap-2">
              {draft.scoreCols.map((sc, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-blue-200 text-xs">
                  <span className="font-bold text-slate-700">Cột "{sc.header}"</span>
                  <span className="text-slate-400">→</span>
                  <select
                    value={sc.testId}
                    onChange={e => {
                      const nextCols = draft.scoreCols.map((x, j) => j === idx ? { ...x, testId: e.target.value } : x);
                      processRowsIntoDraft(activeClass, draft.sourceName, draft.rawRows, activeTestId, takeHighest, convertPct, nextCols);
                    }}
                    className="px-2 py-1 rounded-lg border border-blue-200 font-bold text-[#1a73e8] bg-blue-50/40"
                  >
                    <option value="">(Bỏ qua cột này)</option>
                    {ALL_TESTS.map(t => <option key={t.id} value={t.id}>{t.full}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-blue-100/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-blue-100 bg-[#f8fbff] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#132a4e]">3. Xem trước &amp; Lưu điểm — Lớp <span className="text-[#1a73e8]">{activeClass}</span></h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${draft ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-600'}`}>
                {draft ? `Bản nháp (${displayCols.length} Test): ${draft.sourceName}` : 'Chưa nạp file'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {draft && (
                <button onClick={() => askConfirm(`Bỏ nháp Lớp ${activeClass}?`, 'Các thay đổi chưa lưu sẽ bị xóa.', () => setDrafts(p => { const n = { ...p }; delete n[activeClass]; return n; }), 'Bỏ nháp', true)} className="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                  Bỏ nháp
                </button>
              )}
              {Object.keys(drafts).length > 1 && (
                <button onClick={() => Object.keys(drafts).forEach(saveDraftToDb)} className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-900 text-xs font-bold">
                  Lưu tất cả ({Object.keys(drafts).length} lớp)
                </button>
              )}
              <button onClick={() => saveDraftToDb(activeClass)} className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] text-white text-xs font-bold shadow-xs">
                💾 Lưu {displayCols.length} bài Test vào CSDL
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {classList.map(c => (
              <button
                key={c}
                onClick={() => setActiveClass(c)}
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition flex items-center gap-1 ${
                  c === activeClass ? 'bg-[#1a73e8] text-white border-[#1a73e8]' : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                }`}
              >
                <span>{c}</span>
                {drafts[c] && <span className="w-2 h-2 rounded-full bg-amber-400" />}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 p-3 border-b border-slate-100 text-xs">
          <div className="bg-slate-50 p-2 rounded-xl"><span className="text-slate-400 block text-[10px] font-bold">SĨ SỐ</span><strong className="text-base">{roster.length}</strong></div>
          <div className="bg-emerald-50 p-2 rounded-xl"><span className="text-emerald-700 block text-[10px] font-bold">CÓ ĐIỂM</span><strong className="text-base text-emerald-700">{cntHas}</strong></div>
          <div className="bg-amber-50 p-2 rounded-xl"><span className="text-amber-700 block text-[10px] font-bold">CẦN KIỂM TRA</span><strong className="text-base text-amber-700">{cntCheck}</strong></div>
          {displayCols.map(sc => {
            const vals = rows.map(r => r.finalScores[sc.testId]).filter(v => v !== null && v !== undefined).map(Number);
            const tAvg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
            return (
              <div key={sc.testId} className="bg-blue-50 p-2 rounded-xl">
                <span className="text-[#1a73e8] block text-[10px] font-bold">{TEST_BY_ID[sc.testId]?.short || sc.header} ({vals.length} HS)</span>
                <strong className="text-base text-[#132a4e]">TB: {tAvg}</strong>
              </div>
            );
          })}
        </div>

        <div className="p-3 bg-slate-50/50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-slate-200/70 p-1 rounded-xl text-xs">
              {[
                { id: 'all', label: `Tất cả (${rows.length})` },
                { id: 'has', label: `Có điểm (${cntHas})` },
                { id: 'missing', label: `Chưa có (${cntMissing})` },
                { id: 'check', label: `Cần kiểm tra (${cntCheck})` }
              ].map(f => (
                <button key={f.id} onClick={() => setStatusFilter(f.id)} className={`px-2.5 py-1 rounded-lg font-semibold ${statusFilter === f.id ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'}`}>
                  {f.label}
                </button>
              ))}
            </div>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm tên HS..." className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white w-40" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {displayCols.length > 1 && displayCols.map(sc => (
              <button
                key={sc.testId}
                onClick={() => copyText(rows.map(r => r.finalScores[sc.testId] !== null && r.finalScores[sc.testId] !== undefined ? String(r.finalScores[sc.testId]) : '').join('\n'), `Đã copy cột ${TEST_BY_ID[sc.testId]?.label} Lớp ${activeClass}!`)}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-blue-200 text-[#1a73e8] text-xs font-bold"
              >
                📋 Copy {TEST_BY_ID[sc.testId]?.label || sc.header}
              </button>
            ))}
            <button
              onClick={() => {
                const text = rows.map(r => displayCols.map(sc => (r.finalScores[sc.testId] !== null && r.finalScores[sc.testId] !== undefined) ? String(r.finalScores[sc.testId]) : '').join('\t')).join('\n');
                copyText(text, `Đã copy ${displayCols.length} cột điểm (${rows.length} dòng) Lớp ${activeClass}!`);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#1a73e8] text-white text-xs font-bold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" /> {displayCols.length > 1 ? `Copy tất cả (${displayCols.length} cột)` : 'Copy cột điểm'}
            </button>
            <button
              onClick={() => exportExcelAoa({
                [`Lop_${activeClass.replace('/', '.')}`]: [
                  ['STT', 'Mã HS', 'Họ và tên', ...displayCols.map(sc => TEST_BY_ID[sc.testId]?.full || sc.header), 'Ghi chú'],
                  ...rows.map(r => [r.stt, r.id, r.name, ...displayCols.map(sc => (r.finalScores[sc.testId] !== null && r.finalScores[sc.testId] !== undefined) ? r.finalScores[sc.testId] : ''), r.note])
                ]
              }, `Diem_${activeClass.replace('/', '.')}_${curTopic.short}.xlsx`)}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Xuất Excel
            </button>
          </div>
        </div>

        {draft?.unmatched?.length > 0 && (
          <div className="m-3 p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
            <p className="text-xs font-bold text-amber-900">⚠️ Bài nộp chưa khớp danh sách lớp ({draft.unmatched.length} bài):</p>
            {draft.unmatched.map((u, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-lg border border-amber-200 text-xs">
                <span>
                  <strong>{u.name}</strong> (STT form: {u.sttForm}) —{' '}
                  {displayCols.map(sc => `${TEST_BY_ID[sc.testId]?.label || sc.header}: ${u.scores?.[sc.testId] ?? u.rawScores?.[sc.testId] ?? '—'}`).join(' · ')}
                </span>
                {!u.name.includes('trống tên') && (
                  <button
                    onClick={() => {
                      const newId = `HS${String(Date.now()).slice(-4)}`;
                      updateStore('rosters', prev => ({ ...prev, [activeClass]: [...(prev[activeClass] || []), { id: newId, name: u.name, status: 'HS mới', customStt: '' }] }), {
                        action: 'Thêm HS từ bài nộp', target: `${u.name} (${activeClass})`, detail: 'Thêm 1 chạm từ file điểm'
                      });
                      setDrafts(prev => {
                        const d = prev[activeClass];
                        return {
                          ...prev,
                          [activeClass]: {
                            ...d,
                            entries: [...d.entries, { id: newId, idx: d.entries.length, stt: String(d.entries.length + 1), name: u.name, isDropped: false, status: 'HS mới', scores: u.scores || {}, notes: {}, note: 'HS mới thêm từ bài nộp', needsCheck: false }],
                            unmatched: d.unmatched.filter((_, idx) => idx !== i)
                          }
                        };
                      });
                      showToast(`Đã thêm "${u.name}" vào Lớp ${activeClass}!`, 'success');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                  >
                    + Thêm vào lớp
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f5f9ff] border-b border-blue-100 sticky top-0 text-slate-600 font-bold">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center">STT</th>
                <th className="px-3 py-2.5 w-20">Mã HS</th>
                <th className="px-3 py-2.5 min-w-[180px]">Họ và tên</th>
                {displayCols.map(sc => (
                  <th key={sc.testId} className="px-3 py-2.5 text-center bg-blue-50/80 text-[#1a73e8] min-w-[120px]">
                    {TEST_BY_ID[sc.testId]?.short || sc.header}
                    <span className="block text-[10px] font-normal text-slate-500">Mới (CSDL)</span>
                  </th>
                ))}
                <th className="px-3 py-2.5 min-w-[200px]">Trạng thái đối chiếu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(r => (
                <tr key={r.id} className={r.isDropped ? 'bg-slate-50 opacity-60' : r.needsCheck ? 'bg-amber-50/50' : 'hover:bg-blue-50/20'}>
                  <td className="px-3 py-2 text-center font-semibold text-slate-500">{r.stt}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-[#1a73e8]">{r.id}</td>
                  <td className={`px-3 py-2 font-semibold ${r.isDropped ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                    {r.name}
                    {r.status && <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-700">{r.status}</span>}
                  </td>
                  {displayCols.map(sc => {
                    const tId = sc.testId;
                    const newVal = r.newScores[tId];
                    const dbVal = r.dbScores[tId];
                    return (
                      <td key={tId} className="px-2 py-1.5 text-center bg-blue-50/20">
                        <div className="flex items-center justify-center gap-1.5">
                          <input
                            type="text"
                            defaultValue={newVal !== null && newVal !== undefined ? String(newVal) : ''}
                            key={`${r.id}_${tId}_${newVal}`}
                            onBlur={e => {
                              const valRaw = e.target.value.trim();
                              const parsed = valRaw !== '' ? parseScoreSmart(valRaw, convertPct) : { value: null, note: 'Đã xóa tay', needsCheck: false };
                              setDrafts(prev => {
                                const base = prev[activeClass] || {
                                  sourceName: 'Sửa tay', topicId: curTopic.id, rawRows: [], takeHighest, convertPct,
                                  scoreCols: displayCols, unmatched: [], updatedAt: formatNow(),
                                  entries: rows.map(x => ({ id: x.id, idx: x.idx, stt: x.stt, name: x.name, isDropped: x.isDropped, status: x.status, scores: { ...x.dbScores }, notes: {}, note: x.status || '', needsCheck: false }))
                                };
                                return {
                                  ...prev,
                                  [activeClass]: {
                                    ...base,
                                    entries: base.entries.map(en => en.id === r.id ? {
                                      ...en,
                                      scores: { ...(en.scores || {}), [tId]: parsed.value },
                                      notes: { ...(en.notes || {}), [tId]: parsed.note || 'Đã sửa tay' },
                                      needsCheck: en.needsCheck || parsed.needsCheck
                                    } : en)
                                  }
                                };
                              });
                            }}
                            placeholder="—"
                            className={`w-14 text-center rounded-lg border border-blue-200 py-1 font-extrabold bg-white ${
                              newVal === 0 ? 'text-rose-600' : newVal !== null && newVal >= 800 ? 'text-emerald-700' : 'text-[#132a4e]'
                            }`}
                          />
                          <span className="text-[10px] text-slate-400 font-semibold">({dbVal !== null ? dbVal : '—'})</span>
                        </div>
                      </td>
                    );
                  })}
                  <td className={`px-3 py-2 text-[11px] ${r.needsCheck ? 'text-amber-800 font-semibold' : 'text-slate-500'}`}>{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 3: SỔ ĐIỂM 7 CHỦ ĐỀ, MA TRẬN TIẾN ĐỘ & TRA CỨU HỌC SINH
// ============================================================================
function Database7TopicsView({
  store, updateStore, classList, getClassRoster, activeClass, setActiveClass,
  dbSubTab, setDbSubTab, initialLookup = '', canEdit, showToast, copyText, exportExcelAoa, onJumpToFilter
}) {
  const [lookupQuery, setLookupQuery] = useState(initialLookup);
  useEffect(() => {
    if (initialLookup) setLookupQuery(initialLookup);
  }, [initialLookup]);
  const roster = getClassRoster(activeClass);

  const handleExportClass = (cls) => {
    const r = getClassRoster(cls);
    const aoa = [
      [`BẢNG ĐIỂM 7 CHỦ ĐỀ — LỚP ${cls}`],
      ['STT', 'Mã HS', 'Họ và tên', ...ALL_TESTS.map(t => t.short), 'Điểm TB'],
      ...r.map(st => {
        const vals = [];
        const cols = ALL_TESTS.map(t => {
          const v = store.savedDb[cls]?.[t.id]?.scores?.[st.id];
          if (v !== undefined) { vals.push(Number(v)); return Number(v); }
          return '';
        });
        const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '';
        return [st.stt, st.id, st.name, ...cols, avg];
      })
    ];
    exportExcelAoa({ [`Lop_${cls.replace('/', '.')}`]: aoa }, `So_Diem_7_Chu_De_${cls.replace('/', '.')}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-3 rounded-2xl border border-blue-100 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold gap-1">
          {[
            { id: 'ledger', label: '📑 Sổ điểm 7 Chủ đề (12 Test)' },
            { id: 'matrix', label: '📊 Ma trận tiến độ toàn trường' },
            { id: 'lookup', label: '🔎 Tra cứu nhanh Học sinh' },
          ].map(t => (
            <button key={t.id} onClick={() => setDbSubTab(t.id)} className={`px-3 py-1.5 rounded-lg ${dbSubTab === t.id ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'}`}>
              {t.label}
            </button>
          ))}
        </div>
        <button onClick={() => handleExportClass(activeClass)} className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5">
          <Download className="w-3.5 h-3.5" /> Xuất Excel Lớp {activeClass}
        </button>
      </div>

      {dbSubTab === 'ledger' && (
        <div className="bg-white rounded-2xl border border-blue-100 overflow-hidden shadow-2xs">
          <div className="p-3 border-b border-blue-100 bg-[#f8fbff] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {classList.map(c => (
                <button key={c} onClick={() => setActiveClass(c)} className={`px-2.5 py-1 rounded-xl text-xs font-semibold border ${c === activeClass ? 'bg-[#1a73e8] text-white border-[#1a73e8]' : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'}`}>
                  {c}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                const lines = roster.map(st => ALL_TESTS.map(t => store.savedDb[activeClass]?.[t.id]?.scores?.[st.id] ?? '').join('\t'));
                copyText(lines.join('\n'), `Đã copy cả 12 cột điểm Lớp ${activeClass}!`);
              }}
              className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#1a73e8] border border-blue-200 text-xs font-bold"
            >
              📋 Copy cả 12 cột
            </button>
          </div>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-xs text-center border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#132a4e] text-white">
                  <th rowSpan={2} className="py-2 px-2 sticky left-0 bg-[#132a4e] w-12 border-r border-white/10">STT</th>
                  <th rowSpan={2} className="py-2 px-3 sticky left-12 bg-[#132a4e] text-left min-w-[180px] border-r border-white/10">Họ và tên</th>
                  {TOPICS.map((topic, idx) => (
                    <th key={topic.id} colSpan={topic.tests.length} className={`py-1.5 px-2 text-[11px] font-extrabold border-r border-slate-200 ${TOPIC_HEADER_BG[idx % TOPIC_HEADER_BG.length]}`}>
                      {topic.short}
                    </th>
                  ))}
                  <th rowSpan={2} className="py-2 px-2 min-w-[60px] bg-[#132a4e]">TB</th>
                </tr>
                <tr className="bg-[#1e3a68] text-white text-[11px]">
                  {ALL_TESTS.map(t => <th key={t.id} className="py-1.5 px-1.5 min-w-[58px] border-r border-white/10">{t.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.map(st => {
                  const vals = [];
                  return (
                    <tr key={st.id} className="hover:bg-blue-50/20">
                      <td className="py-1.5 px-2 sticky left-0 bg-white font-semibold text-slate-500 border-r border-slate-100">{st.stt}</td>
                      <td className={`py-1.5 px-3 sticky left-12 bg-white text-left font-medium border-r border-slate-100 whitespace-nowrap ${st.isDropped ? 'line-through text-slate-400' : 'text-slate-800'}`}>{st.name}</td>
                      {ALL_TESTS.map(t => {
                        const v = store.savedDb[activeClass]?.[t.id]?.scores?.[st.id];
                        if (v !== undefined) vals.push(Number(v));
                        return (
                          <td key={t.id} className="p-1 border-r border-slate-100">
                            <input
                              key={`${st.id}_${t.id}_${v ?? ''}`}
                              disabled={!canEdit}
                              defaultValue={v ?? ''}
                              onBlur={e => {
                                const raw = e.target.value.trim();
                                if (raw === String(v ?? '')) return;
                                const num = raw === '' ? undefined : Number(raw);
                                if (num !== undefined && (Number.isNaN(num) || num < 0 || num > 1000)) {
                                  showToast('Điểm phải nằm trong khoảng 0 – 1000.', 'warning');
                                  e.target.value = v ?? '';
                                  return;
                                }
                                updateStore('savedDb', prev => {
                                  const clsObj = { ...(prev[activeClass] || {}) };
                                  const rec = { ...(clsObj[t.id] || { scores: {}, notes: {} }) };
                                  const nextScores = { ...(rec.scores || {}) };
                                  if (num === undefined) delete nextScores[st.id]; else nextScores[st.id] = num;
                                  clsObj[t.id] = { ...rec, scores: nextScores, savedAt: formatNow() };
                                  return { ...prev, [activeClass]: clsObj };
                                });
                              }}
                              className={`w-12 text-center rounded py-0.5 font-bold bg-transparent hover:bg-slate-100 focus:bg-white focus:ring-1 focus:ring-[#1a73e8] ${v !== undefined ? (v >= 800 ? 'text-emerald-700' : v >= 500 ? 'text-amber-700' : 'text-rose-700') : 'text-slate-300'}`}
                            />
                          </td>
                        );
                      })}
                      <td className="py-1.5 px-2 font-extrabold text-[#132a4e] bg-blue-50/40">
                        {vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(0) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {dbSubTab === 'matrix' && (
        <div className="bg-white rounded-2xl border border-blue-100 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-xs text-center border-collapse">
              <thead className="bg-[#132a4e] text-white sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 text-left">Lớp</th>
                  <th className="py-2.5 px-2">Sĩ số</th>
                  {ALL_TESTS.map(t => <th key={t.id} className="py-2.5 px-1.5">{t.short}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classList.map(cls => {
                  const len = store.rosters[cls]?.length || 0;
                  return (
                    <tr key={cls} className="hover:bg-slate-50">
                      <td className="py-2 px-3 text-left font-bold text-[#132a4e]">{cls}</td>
                      <td className="py-2 px-2 font-semibold text-slate-600">{len}</td>
                      {ALL_TESTS.map(t => {
                        const cnt = Object.keys(store.savedDb[cls]?.[t.id]?.scores || {}).length;
                        const pct = len ? Math.round((cnt / len) * 100) : 0;
                        return (
                          <td
                            key={t.id}
                            onClick={() => onJumpToFilter(cls, t.id)}
                            className={`py-2 px-1.5 cursor-pointer border-r border-slate-100 font-bold ${
                              cnt === 0 ? 'text-slate-300 hover:bg-slate-100' : pct >= 80 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {cnt > 0 ? `${cnt}/${len}` : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {dbSubTab === 'lookup' && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-2xl border border-blue-100 flex items-center gap-3 shadow-2xs">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              value={lookupQuery}
              onChange={e => setLookupQuery(e.target.value)}
              placeholder="Gõ tên học sinh (có dấu hoặc không dấu) để tra cứu toàn trường 680 HS..."
              className="flex-1 text-xs outline-none"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {classList.flatMap(cls => getClassRoster(cls).map(st => ({ cls, st })))
              .filter(({ st }) => !lookupQuery || removeVietnameseTones(st.name).includes(removeVietnameseTones(lookupQuery)))
              .slice(0, 36)
              .map(({ cls, st }) => {
                const bonus = store.bonusPoints.filter(b => b.studentId === st.id).reduce((s, b) => s + b.points, 0);
                return (
                  <div key={st.id} className="bg-white p-3.5 rounded-2xl border border-blue-100 space-y-2 shadow-2xs">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-sm font-bold text-slate-800">{st.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{st.id} · Lớp {cls} · STT {st.stt}</p>
                      </div>
                      <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg">Thưởng: {bonus > 0 ? `+${bonus}` : bonus}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {ALL_TESTS.map(t => {
                        const v = store.savedDb[cls]?.[t.id]?.scores?.[st.id];
                        return (
                          <span key={t.id} className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${v !== undefined ? 'bg-blue-50 text-[#132a4e] border border-blue-200' : 'bg-slate-50 text-slate-300'}`}>
                            {t.short}: {v ?? '—'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 4: ĐIỂM DANH HỘP TICK (2 TIẾT/TUẦN × 35 TUẦN)
// ============================================================================
function AttendanceTickView({
  store, updateStore, classList, getClassRoster, activeClass, setActiveClass,
  showToast, copyText, exportExcelAoa
}) {
  const cfg = store.attendanceConfig;
  const [week, setWeek] = useState(() => getCurrentSchoolWeek(cfg));
  const [period, setPeriod] = useState(1);
  const [viewMode, setViewMode] = useState('weekly');
  const [layout, setLayout] = useState('list');
  const [search, setSearch] = useState('');
  const [statusFlt, setStatusFlt] = useState('all');

  const roster = getClassRoster(activeClass);
  const sessKey = `w${week}_p${period}`;
  const sess = store.attendance[activeClass]?.sessions?.[sessKey] || { note: '', savedAt: '', records: {}, reasons: {} };

  const setStudentCode = (studentId, code, reason = undefined) => {
    updateStore('attendance', prev => {
      const clsAtt = { ...(prev[activeClass] || { sessions: {} }) };
      const curSess = { ...(clsAtt.sessions[sessKey] || { note: '', savedAt: '', records: {}, reasons: {} }) };
      const nextRecs = { ...(curSess.records || {}) };
      const nextRsns = { ...(curSess.reasons || {}) };
      if (code !== undefined) {
        if (!code) { delete nextRecs[studentId]; delete nextRsns[studentId]; }
        else { nextRecs[studentId] = code; if (code === 'P') delete nextRsns[studentId]; }
      }
      if (reason !== undefined) {
        if (reason) nextRsns[studentId] = reason; else delete nextRsns[studentId];
      }
      clsAtt.sessions = { ...clsAtt.sessions, [sessKey]: { ...curSess, records: nextRecs, reasons: nextRsns, savedAt: formatNow() } };
      return { ...prev, [activeClass]: clsAtt };
    });
  };

  const tickAllPresent = () => {
    updateStore('attendance', prev => {
      const clsAtt = { ...(prev[activeClass] || { sessions: {} }) };
      const curSess = { ...(clsAtt.sessions[sessKey] || { note: '', savedAt: '', records: {}, reasons: {} }) };
      const nextRecs = { ...(curSess.records || {}) };
      roster.forEach(st => { if (!st.isDropped) nextRecs[st.id] = 'P'; });
      clsAtt.sessions = { ...clsAtt.sessions, [sessKey]: { ...curSess, records: nextRecs, reasons: {}, savedAt: formatNow() } };
      return { ...prev, [activeClass]: clsAtt };
    }, { action: 'Điểm danh nhanh', target: `Lớp ${activeClass} (T${week} - Tiết ${period})`, detail: 'Tick tất cả có đi học' });
    showToast(`Đã tick tất cả Có đi học (Lớp ${activeClass} · Tuần ${week} Tiết ${period})!`, 'success');
  };

  const filtered = roster.filter(st => {
    if (search && !removeVietnameseTones(st.name).includes(removeVietnameseTones(search))) return false;
    const v = sess.records?.[st.id] || '';
    if (statusFlt === 'present') return v === 'P' || v === 'L';
    if (statusFlt === 'absent') return v === 'A' || v === 'E';
    if (statusFlt === 'unmarked') return !st.isDropped && !v;
    return true;
  });

  const rng = getWeekDateRange(cfg.startDate, week);
  const startSchoolStr = fmtDdMmYyyy(parseIsoDateLocal(cfg.startDate));

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-blue-100 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#132a4e]">✅ Điểm danh Hộp Tick — Lớp <span className="text-[#1a73e8]">{activeClass}</span></h2>
            <p className="text-xs text-slate-500">Tuần {week} ({rng.rangeStr}) · Tiết {period}/{cfg.periodsPerWeek} · Khai giảng: {startSchoolStr}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button onClick={() => setViewMode('weekly')} className={`px-3 py-1 rounded-lg ${viewMode === 'weekly' ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'}`}>☑️ Hộp Tick Tuần</button>
              <button onClick={() => setViewMode('matrix')} className={`px-3 py-1 rounded-lg ${viewMode === 'matrix' ? 'bg-white text-[#1a73e8] shadow-2xs' : 'text-slate-600'}`}>📊 Tổng hợp Tuần</button>
            </div>
            <button
              onClick={() => {
                const header = ['STT', 'Mã HS', 'Họ và tên', `T${week}-Tiết${period}`];
                const aoa = [header, ...roster.map(st => [st.stt, st.id, st.name, sess.records?.[st.id] ? ATT_STATUS_META[sess.records[st.id]].code : ''])];
                exportExcelAoa({ [`DD_${activeClass.replace('/', '.')}`]: aoa }, `Diem_Danh_${activeClass.replace('/', '.')}_T${week}.xlsx`);
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Xuất Excel
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {classList.map(c => (
            <button key={c} onClick={() => setActiveClass(c)} className={`px-2.5 py-1 rounded-xl text-xs font-semibold border ${c === activeClass ? 'bg-[#1a73e8] text-white border-[#1a73e8]' : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'}`}>
              {c}
            </button>
          ))}
        </div>
      </div>

      {viewMode === 'weekly' ? (
        <div className="bg-white rounded-2xl border border-blue-100 overflow-hidden shadow-2xs">
          <div className="p-3 bg-[#f8fbff] border-b border-blue-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button disabled={week <= 1} onClick={() => setWeek(w => w - 1)} className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold disabled:opacity-40">◀</button>
                <select value={week} onChange={e => setWeek(Number(e.target.value))} className="px-3 py-1 rounded-lg border border-blue-200 bg-white text-xs font-bold text-[#132a4e]">
                  {Array.from({ length: cfg.totalWeeks }, (_, i) => i + 1).map(w => (
                    <option key={w} value={w}>Tuần {w} ({getWeekDateRange(cfg.startDate, w).shortRange})</option>
                  ))}
                </select>
                <button disabled={week >= cfg.totalWeeks} onClick={() => setWeek(w => w + 1)} className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold disabled:opacity-40">▶</button>
                <div className="inline-flex bg-slate-200/80 p-0.5 rounded-lg text-xs font-bold">
                  {Array.from({ length: cfg.periodsPerWeek }, (_, i) => i + 1).map(p => (
                    <button key={p} onClick={() => setPeriod(p)} className={`px-2.5 py-1 rounded-md ${period === p ? 'bg-[#1a73e8] text-white' : 'text-slate-600'}`}>Tiết {p}</button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={tickAllPresent} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">☑ Tick tất cả có đi học</button>
                <button
                  onClick={() => {
                    const absents = roster.filter(st => sess.records?.[st.id] === 'A' || sess.records?.[st.id] === 'E');
                    if (!absents.length) { showToast('Không có học sinh nào vắng!', 'success'); return; }
                    copyText(`DS Vắng Lớp ${activeClass} (T${week} Tiết ${period}):\n` + absents.map((s, i) => `${i + 1}. ${s.name} (${sess.records[s.id] === 'E' ? 'CP' : 'KP'})`).join('\n'), `Đã copy ${absents.length} HS vắng!`);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#1a73e8] border border-blue-200 text-xs font-bold"
                >
                  📋 Copy DS vắng
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm tên HS..." className="px-3 py-1 text-xs border border-slate-300 rounded-xl bg-white w-44" />
                <div className="inline-flex bg-slate-200/70 p-0.5 rounded-xl text-xs">
                  {[['all', 'Tất cả'], ['present', 'Có mặt'], ['absent', 'Vắng'], ['unmarked', 'Chưa chấm']].map(([id, lb]) => (
                    <button key={id} onClick={() => setStatusFlt(id)} className={`px-2.5 py-1 rounded-lg font-semibold ${statusFlt === id ? 'bg-white text-[#1a73e8]' : 'text-slate-600'}`}>{lb}</button>
                  ))}
                </div>
              </div>
              <div className="inline-flex bg-slate-200/70 p-0.5 rounded-xl text-xs font-semibold">
                <button onClick={() => setLayout('list')} className={`px-2.5 py-1 rounded-lg ${layout === 'list' ? 'bg-white text-[#1a73e8]' : 'text-slate-600'}`}>☰ Danh sách</button>
                <button onClick={() => setLayout('cards')} className={`px-2.5 py-1 rounded-lg ${layout === 'cards' ? 'bg-white text-[#1a73e8]' : 'text-slate-600'}`}>⊞ Thẻ hộp</button>
              </div>
            </div>
          </div>

          {layout === 'list' ? (
            <div className="overflow-x-auto max-h-[500px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-slate-600 font-bold">
                  <tr>
                    <th className="px-3 py-2.5 w-12 text-center">STT</th>
                    <th className="px-3 py-2.5">Họ và tên</th>
                    <th className="px-3 py-2.5 text-center w-36">Tick đi học</th>
                    <th className="px-3 py-2.5 text-center">Trạng thái nhanh</th>
                    <th className="px-3 py-2.5">Lý do vắng / Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map(st => {
                    const v = sess.records?.[st.id] || '';
                    return (
                      <tr key={st.id} className={st.isDropped ? 'bg-slate-50 opacity-60' : v === 'P' ? 'bg-emerald-50/30' : v === 'A' ? 'bg-rose-50/40' : ''}>
                        <td className="px-3 py-2 text-center font-semibold text-slate-500">{st.stt}</td>
                        <td className={`px-3 py-2 font-semibold ${st.isDropped ? 'line-through text-slate-400' : 'text-slate-800'}`}>{st.name}</td>
                        <td className="px-3 py-1.5 text-center">
                          <button
                            onClick={() => setStudentCode(st.id, (v === 'P' || v === 'L') ? 'A' : 'P')}
                            className={`w-9 h-9 rounded-xl border-2 font-extrabold inline-flex items-center justify-center transition ${
                              v === 'P' ? 'bg-emerald-500 border-emerald-600 text-white' :
                              v === 'A' ? 'bg-rose-50 border-rose-500 text-rose-600' :
                              v === 'E' ? 'bg-amber-100 border-amber-500 text-amber-700' :
                              v === 'L' ? 'bg-sky-100 border-sky-500 text-sky-700' :
                              'bg-white border-slate-300 text-slate-300'
                            }`}
                          >
                            {v ? ATT_STATUS_META[v].short : ''}
                          </button>
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          <div className="inline-flex gap-1">
                            {[['E', 'Có phép', 'bg-amber-500'], ['A', 'Vắng KP', 'bg-rose-600'], ['L', 'Trễ', 'bg-sky-600']].map(([code, lb, bg]) => (
                              <button
                                key={code}
                                onClick={() => setStudentCode(st.id, v === code ? '' : code)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-bold ${v === code ? `${bg} text-white border-transparent` : 'bg-white text-slate-600 border-slate-200'}`}
                              >
                                {lb}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            key={`${sessKey}_${st.id}_${sess.reasons?.[st.id] || ''}`}
                            defaultValue={sess.reasons?.[st.id] || ''}
                            onBlur={e => setStudentCode(st.id, undefined, e.target.value.trim())}
                            placeholder="Nhập lý do..."
                            className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 max-h-[520px] overflow-y-auto bg-slate-50/40">
              {filtered.map(st => {
                const v = sess.records?.[st.id] || '';
                return (
                  <div key={st.id} onClick={() => setStudentCode(st.id, (v === 'P' || v === 'L') ? 'A' : 'P')} className={`p-3 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between ${
                    v === 'P' ? 'border-emerald-400 bg-emerald-50/60' : v === 'A' ? 'border-rose-400 bg-rose-50/60' : 'border-slate-200 bg-white'
                  }`}>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500">#{st.stt} · {st.id}</span>
                      <p className="text-xs font-bold text-slate-800">{st.name}</p>
                    </div>
                    <div className={`w-9 h-9 rounded-xl border-2 flex items-center justify-center font-extrabold ${
                      v === 'P' ? 'bg-emerald-500 border-emerald-600 text-white' : v === 'A' ? 'bg-rose-50 border-rose-500 text-rose-600' : 'border-slate-300'
                    }`}>
                      {v ? ATT_STATUS_META[v].short : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-blue-100 overflow-x-auto max-h-[540px] shadow-2xs">
          <table className="w-full text-xs text-center border-collapse">
            <thead className="bg-[#132a4e] text-white sticky top-0">
              <tr>
                <th className="py-2 px-2 sticky left-0 bg-[#132a4e]">STT</th>
                <th className="py-2 px-3 sticky left-10 bg-[#132a4e] text-left min-w-[160px]">Họ và tên</th>
                {Array.from({ length: Math.min(18, cfg.totalWeeks) }, (_, i) => i + 1).map(w => (
                  <th key={w} onClick={() => { setWeek(w); setViewMode('weekly'); }} className="py-2 px-1.5 cursor-pointer hover:bg-[#1a73e8]">T{w}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {roster.map(st => (
                <tr key={st.id}>
                  <td className="py-1.5 px-2 sticky left-0 bg-white font-semibold text-slate-500">{st.stt}</td>
                  <td className="py-1.5 px-3 sticky left-10 bg-white text-left font-medium whitespace-nowrap">{st.name}</td>
                  {Array.from({ length: Math.min(18, cfg.totalWeeks) }, (_, i) => i + 1).map(w => {
                    const v = store.attendance[activeClass]?.sessions?.[`w${w}_p1`]?.records?.[st.id] || '';
                    return (
                      <td
                        key={w}
                        onClick={() => {
                          const next = ATT_CYCLE_ORDER[(ATT_CYCLE_ORDER.indexOf(v) + 1) % ATT_CYCLE_ORDER.length];
                          updateStore('attendance', prev => {
                            const clsAtt = { ...(prev[activeClass] || { sessions: {} }) };
                            const k = `w${w}_p1`;
                            const cs = { ...(clsAtt.sessions[k] || { note: '', savedAt: '', records: {}, reasons: {} }) };
                            const nr = { ...(cs.records || {}) };
                            if (!next) delete nr[st.id]; else nr[st.id] = next;
                            clsAtt.sessions = { ...clsAtt.sessions, [k]: { ...cs, records: nr, savedAt: formatNow() } };
                            return { ...prev, [activeClass]: clsAtt };
                          });
                        }}
                        className={`py-1.5 px-1 cursor-pointer border-r border-slate-100 ${v ? ATT_STATUS_META[v].cellCls : 'text-slate-300'}`}
                      >
                        {v ? ATT_STATUS_META[v].short : '·'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 5: THỜI KHÓA BIỂU REAL-TIME (62 TIẾT TH VÕ THỊ SÁU)
// ============================================================================
function TimetableLiveView({ store, updateStore, nowTick, classList, canManage, showToast, exportExcelAoa, onOpenClass }) {
  const [simEnabled, setSimEnabled] = useState(false);
  const [simDay, setSimDay] = useState(2);
  const [simTime, setSimTime] = useState('14:15');
  const [filterTeacher, setFilterTeacher] = useState('ALL');
  const [filterRoom, setFilterRoom] = useState('ALL');
  const [editTarget, setEditTarget] = useState(null);

  const tkb = store.timetable || BASE_TIMETABLE_DATA;

  const nowInfo = useMemo(() => {
    if (simEnabled) {
      const [hh, mm] = simTime.split(':').map(Number);
      return { dayId: simDay, hour: hh || 0, min: mm || 0, sec: 0, totalMin: (hh || 0) * 60 + (mm || 0), isSim: true };
    }
    const jsDay = nowTick.getDay();
    return { dayId: jsDay >= 1 && jsDay <= 5 ? jsDay + 1 : 0, hour: nowTick.getHours(), min: nowTick.getMinutes(), sec: nowTick.getSeconds(), totalMin: nowTick.getHours() * 60 + nowTick.getMinutes(), isSim: false };
  }, [simEnabled, simDay, simTime, nowTick]);

  const liveSlot = useMemo(() => {
    if (nowInfo.dayId < 2 || nowInfo.dayId > 6) return null;
    return TKB_SLOTS.find(sl => nowInfo.totalMin >= sl.startMin && nowInfo.totalMin < sl.endMin) || null;
  }, [nowInfo]);

  const pad = n => String(n).padStart(2, '0');

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-[#132a4e] to-[#1a73e8] text-white rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-md">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-blue-200 font-bold">Trường TH Võ Thị Sáu · IC3 Năm học {store.settings.academicYear} (62 tiết)</p>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-3xl font-extrabold tabular-nums">{pad(nowInfo.hour)}:{pad(nowInfo.min)}:{pad(nowInfo.sec)}</span>
            <span className="text-xs text-blue-100">{nowInfo.isSim ? `Giả lập Thứ ${nowInfo.dayId}` : (nowInfo.dayId ? `Thứ ${nowInfo.dayId}` : 'Cuối tuần')}</span>
          </div>
          <p className="text-xs text-amber-300 font-semibold mt-1">
            {liveSlot ? (liveSlot.isBreak ? `☕ Đang giờ ${liveSlot.label} (${liveSlot.time})` : `🟢 ĐANG DẠY ${liveSlot.label} (${liveSlot.time})`) : 'Ngoài khung giờ tiết học chính khóa.'}
          </p>
        </div>

        <div className="bg-white/10 border border-white/20 rounded-xl p-3 text-xs space-y-2">
          <label className="flex items-center gap-2 cursor-pointer font-semibold">
            <input type="checkbox" checked={simEnabled} onChange={e => setSimEnabled(e.target.checked)} />
            <span>Giả lập ngày / giờ để xem thử LIVE</span>
          </label>
          {simEnabled && (
            <div className="flex gap-2">
              <select value={simDay} onChange={e => setSimDay(Number(e.target.value))} className="px-2 py-1 rounded-lg text-slate-800 font-bold bg-white">
                {TKB_DAYS.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
              <input type="time" value={simTime} onChange={e => setSimTime(e.target.value)} className="px-2 py-1 rounded-lg text-slate-800 font-bold bg-white" />
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => {
                const aoa = [['Buổi', 'Tiết', 'Giờ', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6'], ...TKB_SLOTS.map(sl => [sl.session, sl.label, sl.time, ...TKB_DAYS.map(d => (tkb[d.id]?.[sl.id] || []).map(e => `${e.cls} (${e.room}-${e.teacher})`).join(' | '))])];
                exportExcelAoa({ 'TKB_VTS': aoa }, 'Thoi_Khoa_Bieu_VTS_2026.xlsx');
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white font-bold"
            >
              📥 Xuất Excel TKB
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white p-3.5 rounded-2xl border border-blue-100 flex flex-wrap items-center gap-3 text-xs shadow-2xs">
        <select value={filterTeacher} onChange={e => setFilterTeacher(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold">
          <option value="ALL">Tất cả Giáo viên</option>
          {Object.keys(TEACHER_META).map(t => <option key={t} value={t}>{TEACHER_META[t].fullName}</option>)}
        </select>
        <select value={filterRoom} onChange={e => setFilterRoom(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold">
          <option value="ALL">Tất cả Phòng máy</option>
          <option value="PM2">PM2</option>
          <option value="PM3">PM3</option>
          <option value="PM5">PM5</option>
        </select>
        <span className="text-slate-500">Bấm tên lớp Khối 5 để nhảy nhanh sang Bộ lọc điểm.</span>
      </div>

      <div className="bg-white rounded-2xl border border-blue-100 overflow-x-auto shadow-2xs">
        <table className="w-full text-xs text-left border-collapse min-w-[820px]">
          <thead className="bg-[#132a4e] text-white">
            <tr>
              <th className="py-2.5 px-3 w-36">Buổi / Tiết</th>
              {TKB_DAYS.map(d => (
                <th key={d.id} className={`py-2.5 px-2.5 text-center ${d.id === nowInfo.dayId ? 'bg-emerald-600' : ''}`}>{d.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {TKB_SLOTS.map(sl => sl.isBreak ? (
              <tr key={sl.id} className="bg-emerald-50/70 text-emerald-800 font-bold">
                <td colSpan={6} className="py-1.5 text-center">☕ {sl.label} ({sl.time})</td>
              </tr>
            ) : (
              <tr key={sl.id}>
                <td className="py-2 px-3 bg-slate-50 border-r border-slate-200">
                  <p className="font-bold text-slate-800">{sl.label}</p>
                  <p className="text-[10px] text-slate-500">{sl.session} · {sl.time}</p>
                </td>
                {TKB_DAYS.map(d => {
                  const entries = (tkb[d.id]?.[sl.id] || []).filter(e =>
                    (filterTeacher === 'ALL' || e.teacher === filterTeacher) &&
                    (filterRoom === 'ALL' || e.room === filterRoom)
                  );
                  const isLive = liveSlot?.id === sl.id && d.id === nowInfo.dayId;
                  return (
                    <td key={d.id} className={`p-2 align-top border-r border-slate-100 relative group ${isLive ? 'bg-emerald-50 ring-2 ring-inset ring-emerald-500' : ''}`}>
                      <div className="space-y-1 min-h-[32px]">
                        {entries.map((e, idx) => (
                          <button
                            key={idx}
                            onClick={() => classList.includes(e.cls) && onOpenClass(e.cls)}
                            className={`w-full text-left px-2 py-1 rounded-lg border text-[11px] flex justify-between ${TEACHER_META[e.teacher]?.chipCls || 'bg-slate-100'}`}
                          >
                            <strong className="font-extrabold">{e.cls}</strong>
                            <span className="text-[10px] opacity-80">{e.room} · {e.teacher}</span>
                          </button>
                        ))}
                      </div>
                      {canManage && (
                        <button
                          onClick={() => setEditTarget({ day: d.id, slotId: sl.id, rows: (tkb[d.id]?.[sl.id] || []).map(x => ({ ...x })) })}
                          className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 p-1 rounded bg-white border border-slate-200 text-[10px]"
                        >
                          ✏️
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl">
            <h3 className="font-bold text-sm">Chỉnh sửa Thứ {editTarget.day} — {TKB_SLOTS.find(s => s.id === editTarget.slotId)?.label}</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {editTarget.rows.map((r, i) => (
                <div key={i} className="grid grid-cols-12 gap-1.5 text-xs">
                  <input value={r.cls} onChange={e => setEditTarget(p => ({ ...p, rows: p.rows.map((x, j) => j === i ? { ...x, cls: e.target.value } : x) }))} placeholder="Lớp" className="col-span-4 px-2 py-1 border rounded-lg font-bold" />
                  <select value={r.room} onChange={e => setEditTarget(p => ({ ...p, rows: p.rows.map((x, j) => j === i ? { ...x, room: e.target.value } : x) }))} className="col-span-3 px-1 py-1 border rounded-lg">
                    {['PM2', 'PM3', 'PM5'].map(rm => <option key={rm} value={rm}>{rm}</option>)}
                  </select>
                  <select value={r.teacher} onChange={e => setEditTarget(p => ({ ...p, rows: p.rows.map((x, j) => j === i ? { ...x, teacher: e.target.value } : x) }))} className="col-span-4 px-1 py-1 border rounded-lg">
                    {Object.keys(TEACHER_META).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <button onClick={() => setEditTarget(p => ({ ...p, rows: p.rows.filter((_, j) => j !== i) }))} className="col-span-1 text-rose-600 font-bold">×</button>
                </div>
              ))}
            </div>
            <div className="flex justify-between pt-2">
              <button onClick={() => setEditTarget(p => ({ ...p, rows: [...p.rows, { cls: '', room: 'PM3', teacher: 'T. Phúc' }] }))} className="px-3 py-1.5 rounded-xl bg-blue-50 text-[#1a73e8] text-xs font-bold">+ Thêm lớp</button>
              <div className="flex gap-2">
                <button onClick={() => setEditTarget(null)} className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs">Đóng</button>
                <button
                  onClick={() => {
                    updateStore('timetable', prev => {
                      const next = JSON.parse(JSON.stringify(prev || BASE_TIMETABLE_DATA));
                      if (!next[editTarget.day]) next[editTarget.day] = {};
                      next[editTarget.day][editTarget.slotId] = editTarget.rows.filter(x => x.cls.trim());
                      return next;
                    }, { action: 'Sửa TKB', target: `Thứ ${editTarget.day} - ${editTarget.slotId}`, detail: 'Cập nhật tiết học' });
                    setEditTarget(null);
                    showToast('Đã lưu thay đổi tiết học!', 'success');
                  }}
                  className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  Lưu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 6: QUẢN LÝ HỌC SINH & LỚP HỌC (THEO KHỐI + CHUYỂN LỚP + NHẬP NHANH)
// ============================================================================
function RosterManagementView({ store, updateStore, classList, getClassRoster, activeClass, setActiveClass, canManage, showToast, copyText, exportExcelAoa }) {
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('Khối 5');
  const [manualText, setManualText] = useState('');
  const [search, setSearch] = useState('');
  const [transferTarget, setTransferTarget] = useState(null);

  const roster = getClassRoster(activeClass);
  const filtered = roster.filter(st => !search || removeVietnameseTones(st.name + st.id).includes(removeVietnameseTones(search)));

  const handleCreateClass = () => {
    const name = newClassName.trim();
    if (!name || classList.includes(name)) { showToast('Tên lớp trống hoặc đã tồn tại.', 'warning'); return; }
    updateStore('rosters', prev => ({ ...prev, [name]: [] }), { action: 'Tạo lớp mới', target: name, detail: newClassGrade });
    updateStore('classGrades', prev => ({ ...prev, [name]: newClassGrade }));
    setActiveClass(name);
    setNewClassName('');
    showToast(`Đã tạo lớp ${name} (${newClassGrade})!`, 'success');
  };

  const handleAddBulkStudents = () => {
    const lines = manualText.split(/\r?\n/).map(l => stripLeadingStt(l)).filter(Boolean);
    if (!lines.length) { showToast('Hãy nhập ít nhất 1 tên học sinh.', 'warning'); return; }
    const newItems = lines.map((name, i) => ({ id: `HS${String(Date.now() + i).slice(-5)}`, name, status: 'HS mới', customStt: '' }));
    updateStore('rosters', prev => ({ ...prev, [activeClass]: [...(prev[activeClass] || []), ...newItems] }), {
      action: 'Thêm học sinh', target: `Lớp ${activeClass}`, detail: `Thêm ${newItems.length} học sinh mới`
    });
    setManualText('');
    showToast(`Đã thêm ${newItems.length} học sinh vào Lớp ${activeClass}!`, 'success');
  };

  const handleTransferStudent = () => {
    if (!transferTarget || !transferTarget.toClass || transferTarget.toClass === activeClass) return;
    const { student, toClass } = transferTarget;
    updateStore('rosters', prev => ({
      ...prev,
      [activeClass]: (prev[activeClass] || []).filter(s => s.id !== student.id),
      [toClass]: [...(prev[toClass] || []), { id: student.id, name: student.name, status: student.status, customStt: '' }]
    }), {
      action: 'Chuyển lớp', target: `${student.id} - ${student.name}`, detail: `Chuyển từ ${activeClass} sang ${toClass} (giữ nguyên mã HS)`
    });
    setTransferTarget(null);
    showToast(`Đã chuyển ${student.name} (${student.id}) sang Lớp ${toClass}!`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-blue-100 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#132a4e]">👥 Quản lý Học sinh &amp; Lớp học ({classList.length} lớp)</h2>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <select value={newClassGrade} onChange={e => setNewClassGrade(e.target.value)} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-semibold">
                {GRADE_ORDER.map(g => <option key={g} value={g}>{g}</option>)}
              </select>
              <input value={newClassName} onChange={e => setNewClassName(e.target.value)} placeholder="Tên lớp mới (vd: 4/1)" className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl w-40" />
              <button onClick={handleCreateClass} className="px-3.5 py-1.5 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">+ Tạo lớp</button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {classList.map(c => (
            <button key={c} onClick={() => setActiveClass(c)} className={`px-2.5 py-1 rounded-xl text-xs font-semibold border ${c === activeClass ? 'bg-[#1a73e8] text-white border-[#1a73e8]' : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'}`}>
              {c} ({store.rosters[c]?.length || 0})
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {canManage && (
          <div className="lg:col-span-4 bg-white p-4 rounded-2xl border border-blue-100 space-y-3 h-fit shadow-2xs">
            <h3 className="font-bold text-sm text-[#132a4e]">➕ Thêm nhanh HS vào Lớp {activeClass}</h3>
            <p className="text-[11px] text-slate-500">Gõ hoặc dán nhiều dòng từ Word/Zalo/Sheets (mỗi dòng 1 tên, tự bỏ STT đứng đầu và cấp Mã HS cố định).</p>
            <textarea
              rows={6}
              value={manualText}
              onChange={e => setManualText(e.target.value)}
              placeholder={"1. Nguyễn Văn A\n2. Trần Thị B\n..."}
              className="w-full p-2.5 text-xs border border-slate-300 rounded-xl"
            />
            <button onClick={handleAddBulkStudents} className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
              💾 Thêm vào Lớp {activeClass}
            </button>
          </div>
        )}

        <div className={`${canManage ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white rounded-2xl border border-blue-100 overflow-hidden shadow-2xs`}>
          <div className="p-3 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 bg-[#f8fbff]">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm Mã HS hoặc Họ tên..." className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white w-56" />
            <div className="flex gap-2">
              <button onClick={() => copyText(roster.map(s => `${s.stt}\t${s.id}\t${s.name}`).join('\n'), `Đã copy DS Lớp ${activeClass}!`)} className="px-3 py-1.5 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">📋 Copy DS</button>
              <button onClick={() => exportExcelAoa({ 'Danh_Sach': [['STT', 'Mã HS', 'Họ và tên', 'Trạng thái'], ...roster.map(s => [s.stt, s.id, s.name, s.status])] }, `DS_Lop_${activeClass.replace('/', '.')}.xlsx`)} className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold">📥 Excel</button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-slate-600 font-bold">
                <tr>
                  <th className="px-3 py-2 w-12 text-center">STT</th>
                  <th className="px-3 py-2 w-20">Mã HS</th>
                  <th className="px-3 py-2">Họ và tên</th>
                  <th className="px-3 py-2 text-center">Trạng thái</th>
                  {canManage && <th className="px-3 py-2 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(st => (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-center font-semibold text-slate-500">{st.stt}</td>
                    <td className="px-3 py-2 font-mono font-bold text-[#1a73e8]">{st.id}</td>
                    <td className={`px-3 py-2 font-semibold ${st.isDropped ? 'line-through text-slate-400' : 'text-slate-800'}`}>{st.name}</td>
                    <td className="px-3 py-2 text-center">
                      <select
                        disabled={!canManage}
                        value={st.status}
                        onChange={e => updateStore('rosters', prev => ({ ...prev, [activeClass]: prev[activeClass].map(x => x.id === st.id ? { ...x, status: e.target.value } : x) }))}
                        className="px-2 py-0.5 rounded-lg border border-slate-200 text-[11px] font-semibold bg-white"
                      >
                        <option value="">Đang học</option>
                        <option value="HS mới">HS mới</option>
                        <option value="Đã nghỉ">Đã nghỉ</option>
                      </select>
                    </td>
                    {canManage && (
                      <td className="px-3 py-2 text-right">
                        <button
                          onClick={() => setTransferTarget({ student: st, toClass: classList.find(c => c !== activeClass) || activeClass })}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-[#1a73e8]"
                          title="Chuyển lớp (giữ nguyên Mã HS)"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {transferTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-3 shadow-xl">
            <h3 className="font-bold text-sm">Chuyển lớp học sinh</h3>
            <p className="text-xs text-slate-600">Chuyển <strong>{transferTarget.student.name} ({transferTarget.student.id})</strong> sang lớp mới:</p>
            <select value={transferTarget.toClass} onChange={e => setTransferTarget(p => ({ ...p, toClass: e.target.value }))} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white">
              {classList.filter(c => c !== activeClass).map(c => <option key={c} value={c}>Lớp {c}</option>)}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setTransferTarget(null)} className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs">Hủy</button>
              <button onClick={handleTransferStudent} className="px-4 py-1.5 rounded-xl bg-[#1a73e8] text-white text-xs font-bold">Xác nhận</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 7: ĐIỂM CỘNG & ĐIỂM THƯỞNG
// ============================================================================
function BonusPointsView({ store, updateStore, classList, getClassRoster, activeClass, setActiveClass, currentRole, showToast }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [points, setPoints] = useState(2);
  const [reason, setReason] = useState('Phát biểu tốt');
  const [showBoard, setShowBoard] = useState(store.settings.showLeaderboard);

  const roster = getClassRoster(activeClass);
  const leaderboard = useMemo(() => {
    return roster.map(st => ({
      ...st,
      total: store.bonusPoints.filter(b => b.studentId === st.id).reduce((s, b) => s + b.points, 0)
    })).sort((a, b) => b.total - a.total);
  }, [roster, store.bonusPoints]);

  const handleApply = (e) => {
    e.preventDefault();
    if (!selectedIds.length) { showToast('Hãy chọn ít nhất 1 học sinh.', 'warning'); return; }
    if (points < 0 && !reason.trim()) { showToast('Khi trừ điểm bắt buộc nhập lý do!', 'error'); return; }
    const recs = selectedIds.map(sid => ({
      id: `BP_${Date.now()}_${sid}`,
      studentId: sid,
      classId: activeClass,
      points: Number(points),
      reason: reason.trim(),
      createdBy: currentRole,
      createdAt: formatNow()
    }));
    updateStore('bonusPoints', prev => [...recs, ...prev], {
      action: points >= 0 ? 'Cộng điểm thưởng' : 'Trừ điểm thưởng',
      target: `${selectedIds.length} HS (Lớp ${activeClass})`,
      detail: `${points > 0 ? '+' : ''}${points} điểm — ${reason}`
    });
    setSelectedIds([]);
    showToast(`Đã ghi nhận ${points > 0 ? '+' : ''}${points} điểm cho ${recs.length} học sinh!`, 'success');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <form onSubmit={handleApply} className="bg-white p-4 rounded-2xl border border-blue-100 space-y-3 h-fit shadow-2xs">
        <h3 className="font-bold text-sm text-[#132a4e]">🏆 Cộng / Trừ điểm thưởng</h3>
        <select value={activeClass} onChange={e => { setActiveClass(e.target.value); setSelectedIds([]); }} className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white font-bold">
          {classList.map(c => <option key={c} value={c}>Lớp {c}</option>)}
        </select>

        <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
          {roster.map(st => (
            <label key={st.id} className="flex items-center gap-2 p-1 rounded hover:bg-slate-50 text-xs cursor-pointer">
              <input type="checkbox" checked={selectedIds.includes(st.id)} onChange={() => setSelectedIds(p => p.includes(st.id) ? p.filter(x => x !== st.id) : [...p, st.id])} />
              <span className="font-mono text-[#1a73e8] font-semibold">{st.id}</span>
              <span>{st.name}</span>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-1">
          {store.settings.presetReasons.map((pr, i) => (
            <button key={i} type="button" onClick={() => { setReason(pr.label); setPoints(pr.points); }} className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-[11px] font-medium">
              {pr.label} ({pr.points > 0 ? `+${pr.points}` : pr.points})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <input type="number" value={points} onChange={e => setPoints(Number(e.target.value))} className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl font-bold" />
          <input required value={reason} onChange={e => setReason(e.target.value)} placeholder="Lý do..." className="col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl" />
        </div>
        <button type="submit" className={`w-full py-2 rounded-xl text-white text-xs font-bold ${points >= 0 ? 'bg-[#1a73e8]' : 'bg-rose-600'}`}>
          {points >= 0 ? `Cộng +${points} điểm thưởng` : `Trừ ${points} điểm`}
        </button>
      </form>

      <div className="lg:col-span-2 space-y-4">
        <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-2xs">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-bold text-sm text-[#132a4e]">Bảng xếp hạng Lớp {activeClass}</h3>
            <button onClick={() => setShowBoard(!showBoard)} className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 font-semibold">{showBoard ? 'Ẩn BXH' : 'Hiện BXH'}</button>
          </div>
          {showBoard && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {leaderboard.slice(0, 10).map((st, i) => (
                <div key={st.id} className="p-2.5 rounded-xl bg-[#f8fbff] border border-blue-100/70 flex justify-between items-center text-xs">
                  <span><strong className="text-[#1a73e8] mr-1.5">#{i + 1}</strong>{st.name}</span>
                  <span className="font-bold text-emerald-700">{st.total > 0 ? `+${st.total}` : st.total}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 8: THỐNG KÊ - BÁO CÁO
// ============================================================================
function ReportsView({ store, classList, getClassRoster, exportExcelAoa }) {
  const dist = useMemo(() => {
    const b = [
      { name: 'Xuất sắc (≥800)', value: 0, color: '#10B981' },
      { name: 'Khá (650–799)', value: 0, color: '#1a73e8' },
      { name: 'Đạt (500–649)', value: 0, color: '#F59E0B' },
      { name: 'Cần cố gắng (<500)', value: 0, color: '#EF4444' },
    ];
    Object.values(store.savedDb).forEach(clsObj => {
      Object.values(clsObj || {}).forEach(rec => {
        Object.values(rec.scores || {}).forEach(v => {
          const n = Number(v);
          if (n >= 800) b[0].value++;
          else if (n >= 650) b[1].value++;
          else if (n >= 500) b[2].value++;
          else b[3].value++;
        });
      });
    });
    return b;
  }, [store.savedDb]);

  const totalScores = dist.reduce((s, d) => s + d.value, 0);

  return (
    <div className="bg-white p-5 rounded-2xl border border-blue-100 space-y-4 shadow-2xs">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#132a4e]">📊 Thống kê phân bố điểm toàn trường (Thang 1000)</h2>
          <p className="text-xs text-slate-500">Tổng số lượt điểm đã ghi nhận trong CSDL: <strong>{totalScores}</strong></p>
        </div>
        <button
          onClick={() => {
            const aoa = [['Lớp', 'Sĩ số', ...ALL_TESTS.map(t => t.short)], ...classList.map(c => [c, getClassRoster(c).length, ...ALL_TESTS.map(t => Object.keys(store.savedDb[c]?.[t.id]?.scores || {}).length)])];
            exportExcelAoa({ 'Tong_Hop_Truong': aoa }, `Bao_Cao_Tong_Hop_${TODAY}.xlsx`);
          }}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" /> Xuất Báo cáo Excel
        </button>
      </div>
      {totalScores === 0 ? (
        <div className="h-72 flex flex-col items-center justify-center text-slate-400 text-xs space-y-1 border border-dashed border-blue-100 rounded-xl bg-[#f8fbff]">
          <BarChart3 className="w-8 h-8 text-blue-300" />
          <p className="font-semibold text-slate-600">Chưa có điểm nào được lưu vào CSDL</p>
          <p>Hãy bấm nút <strong>Dữ liệu mẫu</strong> ở góc trên rồi bấm <strong>Lưu vào CSDL</strong> để xem biểu đồ phân bố.</p>
        </div>
      ) : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={dist} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={95} label>
                {dist.map((e, i) => <Cell key={i} fill={e.color} />)}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 9: GOOGLE SHEETS (8 SHEET CHUẨN ĐẶC TẢ)
// ============================================================================
function GoogleSheetsView({ store, updateStore, classList, getClassRoster, canSync, showToast, exportExcelAoa }) {
  const [activeSheet, setActiveSheet] = useState('HOC_SINH');
  const [syncing, setSyncing] = useState(false);

  const eightSheets = useMemo(() => {
    const hs = classList.flatMap(c => getClassRoster(c).map(s => [s.id, s.name, c, s.status || 'Đang học']));
    const lop = classList.map(c => [c, store.classGrades[c] || 'Khối 5', store.rosters[c]?.length || 0, store.settings.academicYear]);
    const tv = store.classMembers.slice(0, 100).map(m => [m.studentId, m.classId, m.startDate, m.endDate || '']);
    const bd = [];
    Object.entries(store.savedDb).forEach(([cls, tests]) => {
      Object.entries(tests || {}).forEach(([tid, rec]) => {
        Object.entries(rec.scores || {}).forEach(([sid, sc]) => bd.push([sid, cls, tid, sc, rec.savedAt]));
      });
    });
    const dd = [];
    Object.entries(store.attendance).forEach(([cls, obj]) => {
      Object.entries(obj.sessions || {}).forEach(([sk, s]) => {
        Object.entries(s.records || {}).forEach(([sid, code]) => dd.push([sid, cls, sk, code, s.reasons?.[sid] || '']));
      });
    });
    const dc = store.bonusPoints.map(b => [b.studentId, b.classId, b.points, b.reason, b.createdBy, b.createdAt]);
    const ls = store.auditLogs.map(l => [l.user, l.action, l.target, l.time, l.detail]);
    const sl = store.syncLogs.map(s => [s.time, s.status, s.records, s.direction, s.message]);

    return {
      HOC_SINH: [['Mã HS', 'Họ và tên', 'Lớp', 'Trạng thái'], ...hs],
      LOP_HOC: [['Tên lớp', 'Khối', 'Sĩ số', 'Năm học'], ...lop],
      THANH_VIEN_LOP: [['Mã HS', 'Lớp', 'Ngày BĐ', 'Ngày KT'], ...tv],
      BANG_DIEM: [['Mã HS', 'Lớp', 'Bài Test', 'Điểm', 'Ngày lưu'], ...bd],
      DIEM_DANH: [['Mã HS', 'Lớp', 'Tuần/Tiết', 'Trạng thái', 'Lý do'], ...dd],
      DIEM_CONG: [['Mã HS', 'Lớp', 'Điểm', 'Lý do', 'Người ghi', 'Thời gian'], ...dc],
      LICH_SU: [['Người thao tác', 'Hành động', 'Đối tượng', 'Thời gian', 'Chi tiết'], ...ls],
      SYNC_LOGS: [['Thời điểm', 'Trạng thái', 'Số bản ghi', 'Hướng', 'Ghi chú'], ...sl],
    };
  }, [store, classList]);

  const handleSync = () => {
    setSyncing(true);
    setTimeout(() => {
      const total = Object.values(eightSheets).reduce((s, a) => s + a.length - 1, 0);
      updateStore('syncLogs', prev => [{ id: `SYN_${Date.now()}`, time: formatNow(), status: 'Thành công', records: total, direction: 'Website -> Google Sheets', message: 'Đồng bộ đủ 8 sheet thành công.' }, ...prev]);
      setSyncing(false);
      showToast(`Đã đồng bộ ${total} bản ghi lên Google Sheets!`, 'success');
    }, 600);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-2xl border border-blue-100 flex flex-wrap justify-between items-center gap-3 shadow-2xs">
        <div>
          <h2 className="text-sm font-bold text-[#132a4e]">🔗 Đồng bộ Google Sheets (8 Sheet chuẩn đặc tả)</h2>
          <p className="text-xs text-slate-500">Website là nguồn dữ liệu chuẩn; hỗ trợ tải bộ 8 sheet (.xlsx) để nạp trực tiếp vào Google Sheets.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => exportExcelAoa(eightSheets, `EduClass_8_Sheets_${TODAY}.xlsx`)} className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">📥 Tải bộ 8 Sheet (.xlsx)</button>
          {canSync && (
            <button disabled={syncing} onClick={handleSync} className="px-4 py-2 rounded-xl bg-[#1a73e8] text-white text-xs font-bold flex items-center gap-1.5">
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} /> Đồng bộ ngay
            </button>
          )}
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-blue-100 space-y-3 shadow-2xs">
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(eightSheets).map(k => (
            <button key={k} onClick={() => setActiveSheet(k)} className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold ${activeSheet === k ? 'bg-[#1a73e8] text-white' : 'bg-slate-100 text-slate-600 hover:bg-blue-50'}`}>
              {k} ({eightSheets[k].length - 1})
            </button>
          ))}
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 font-bold text-slate-600">
              <tr>{eightSheets[activeSheet][0].map((h, i) => <th key={i} className="px-3 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {eightSheets[activeSheet].slice(1, 20).map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className="px-3 py-1.5 whitespace-nowrap">{String(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PHÂN HỆ 10: CÀI ĐẶT HỆ THỐNG, ĐỔI MẬT KHẨU 3 CẤP, NHẬT KÝ & SAO LƯU JSON
// ============================================================================
function SettingsView({
  store, setStore, updateStore, currentRole, onRequestRoleSwitch, onLogout,
  canManageSettings, showToast, askConfirm, onResetFactory
}) {
  const [adminCurrentPw, setAdminCurrentPw] = useState('');
  const [pwTargetRole, setPwTargetRole] = useState('Giáo viên');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);

  const handleChangeRolePassword = (e) => {
    e.preventDefault();
    if (!canManageSettings) {
      showToast('Chỉ cấp Admin mới có quyền đổi mật khẩu các cấp.', 'error');
      return;
    }
    if (!verifyRolePassword(store, 'Admin', adminCurrentPw)) {
      showToast('Mật khẩu Admin hiện tại không chính xác!', 'error');
      return;
    }
    if (newPw.length < 4) {
      showToast('Mật khẩu mới phải có ít nhất 4 ký tự.', 'warning');
      return;
    }
    if (newPw !== confirmPw) {
      showToast('Mật khẩu mới và xác nhận mật khẩu không khớp!', 'error');
      return;
    }
    const nextHash = hashRolePassword(pwTargetRole, newPw);
    updateStore(
      'settings',
      prev => ({
        ...prev,
        rolePasswordHashes: {
          ...(prev?.rolePasswordHashes || buildDefaultRolePasswordHashes()),
          [pwTargetRole]: nextHash,
        },
      }),
      {
        action: 'Đổi mật khẩu phân quyền',
        target: `Cấp ${pwTargetRole}`,
        detail: `Quản trị viên đã cập nhật mật khẩu đăng nhập cho cấp ${pwTargetRole}.`,
      }
    );
    setAdminCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    showToast(`Đã cập nhật mật khẩu mới cho cấp "${pwTargetRole}"!`, 'success');
  };

  const handleResetPasswordsToDefault = () => {
    if (!canManageSettings) return;
    askConfirm(
      'Khôi phục mật khẩu mặc định cho cả 3 cấp?',
      'Mật khẩu của Admin, Giáo viên và Trợ giảng sẽ trở về mật khẩu mặc định ban đầu của hệ thống.',
      () => {
        updateStore(
          'settings',
          prev => ({
            ...prev,
            rolePasswordHashes: buildDefaultRolePasswordHashes(),
          }),
          {
            action: 'Khôi phục mật khẩu mặc định',
            target: '3 cấp phân quyền',
            detail: 'Đã đặt lại mật khẩu mặc định cho Admin, Giáo viên, Trợ giảng.',
          }
        );
        showToast('Đã khôi phục mật khẩu mặc định cho cả 3 cấp!', 'info');
      },
      'Khôi phục mật khẩu',
      true
    );
  };

  const handleBackup = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EduClass_Backup_${TODAY}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tải file sao lưu JSON!', 'success');
  };

  const handleRestore = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed.rosters) throw new Error('File không đúng định dạng EduClass');
        askConfirm('Khôi phục dữ liệu?', 'Toàn bộ dữ liệu hiện tại sẽ được thay thế bằng bản sao lưu này.', () => {
          const merged = {
            ...parsed,
            settings: {
              ...(parsed.settings || {}),
              rolePasswordHashes: {
                ...buildDefaultRolePasswordHashes(),
                ...(store.settings?.rolePasswordHashes || {}),
                ...(parsed.settings?.rolePasswordHashes || {}),
              },
            },
          };
          setStore(merged);
          showToast('Khôi phục dữ liệu thành công!', 'success');
        }, 'Khôi phục', true);
      } catch (err) {
        showToast('Lỗi đọc file JSON: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-2xl border border-blue-100 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#132a4e]">⚙️ Cấp phân quyền hiện tại &amp; Chuyển quyền bảo mật</h2>
            <p className="text-xs text-slate-500">Mọi thao tác chuyển sang cấp quyền khác đều bắt buộc xác thực đúng mật khẩu của cấp đó.</p>
          </div>
          <button
            onClick={onLogout}
            className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Đăng xuất / Khóa phiên
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {ROLE_CONFIGS.map(rc => {
            const active = currentRole === rc.id;
            return (
              <button
                key={rc.id}
                onClick={() => onRequestRoleSwitch(rc.id)}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between gap-2 ${
                  active ? 'border-[#1a73e8] bg-blue-50/70 ring-1 ring-[#1a73e8]/30' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-xs text-[#132a4e] flex items-center gap-1.5">
                    <Shield className={`w-3.5 h-3.5 ${active ? 'text-[#1a73e8]' : 'text-slate-400'}`} />
                    {rc.id}
                  </span>
                  {active ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#1a73e8] text-white text-[10px] font-bold">Đang đăng nhập</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      <Lock className="w-2.5 h-2.5" /> Cần mật khẩu
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">{rc.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100">
          <button onClick={handleBackup} className="px-4 py-2 rounded-xl bg-[#1a73e8] text-white text-xs font-bold flex items-center gap-1.5">
            <Download className="w-4 h-4" /> Sao lưu toàn bộ CSDL (.json)
          </button>
          {canManageSettings && (
            <label className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" /> Khôi phục từ file (.json)
              <input type="file" accept=".json" onChange={handleRestore} className="hidden" />
            </label>
          )}
          {canManageSettings && onResetFactory && (
            <button
              onClick={() => askConfirm(
                'Đặt lại dữ liệu gốc (16 lớp · 680 HS)?',
                'Toàn bộ điểm đã lưu, điểm danh và thay đổi tạm trên trình duyệt sẽ trở về trạng thái ban đầu. Hãy tải file Sao lưu (.json) trước nếu cần giữ lại.',
                onResetFactory,
                'Đặt lại mặc định',
                true
              )}
              className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> Đặt lại dữ liệu gốc
            </button>
          )}
        </div>
      </div>

      {/* QUẢN LÝ MẬT KHẨU CÁC CẤP (CHỈ ADMIN) */}
      <div className="bg-white p-5 rounded-2xl border border-blue-100 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1a73e8]" />
            <h3 className="text-sm font-bold text-[#132a4e]">Quản lý mật khẩu 3 cấp phân quyền (Mã hóa SHA-256)</h3>
          </div>
          {canManageSettings && (
            <button
              type="button"
              onClick={handleResetPasswordsToDefault}
              className="text-xs font-semibold text-slate-500 hover:text-rose-600 underline"
            >
              Khôi phục mật khẩu mặc định
            </button>
          )}
        </div>

        {canManageSettings ? (
          <form onSubmit={handleChangeRolePassword} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-[#f8fbff] p-4 rounded-xl border border-blue-100 text-xs">
            <div className="md:col-span-3 space-y-1">
              <label className="font-bold text-slate-600 block">Cấp cần đổi mật khẩu</label>
              <select
                value={pwTargetRole}
                onChange={e => setPwTargetRole(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-white font-bold text-[#132a4e] outline-none focus:border-[#1a73e8]"
              >
                <option value="Admin">Admin (Quản trị viên)</option>
                <option value="Giáo viên">Giáo viên</option>
                <option value="Trợ giảng">Trợ giảng</option>
              </select>
            </div>
            <div className="md:col-span-3 space-y-1">
              <label className="font-bold text-slate-600 block">Mật khẩu Admin hiện tại</label>
              <input
                type={showChangePw ? 'text' : 'password'}
                required
                value={adminCurrentPw}
                onChange={e => setAdminCurrentPw(e.target.value)}
                placeholder="Xác thực quyền Admin..."
                className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-white outline-none focus:border-[#1a73e8]"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="font-bold text-slate-600 block">Mật khẩu mới</label>
              <input
                type={showChangePw ? 'text' : 'password'}
                required
                minLength={4}
                value={newPw}
                onChange={e => setNewPw(e.target.value)}
                placeholder="Tối thiểu 4 ký tự"
                className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-white outline-none focus:border-[#1a73e8]"
              />
            </div>
            <div className="md:col-span-2 space-y-1">
              <label className="font-bold text-slate-600 block">Nhập lại mật khẩu mới</label>
              <div className="relative">
                <input
                  type={showChangePw ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={confirmPw}
                  onChange={e => setConfirmPw(e.target.value)}
                  placeholder="Xác nhận lại"
                  className="w-full pl-3 pr-8 py-2 rounded-xl border border-blue-200 bg-white outline-none focus:border-[#1a73e8]"
                />
                <button
                  type="button"
                  onClick={() => setShowChangePw(v => !v)}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-700"
                  title={showChangePw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showChangePw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] text-white font-bold shadow-2xs hover:opacity-95 transition"
              >
                Lưu mật khẩu
              </button>
            </div>
          </form>
        ) : (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-slate-600">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Bạn đang đăng nhập ở cấp <strong>{currentRole}</strong>. Chỉ cấp <strong>Admin</strong> mới được phép thay đổi mật khẩu các cấp hoặc đặt lại CSDL.</span>
            </div>
            <button
              onClick={() => onRequestRoleSwitch('Admin')}
              className="px-3 py-1.5 rounded-xl bg-[#1a73e8] text-white font-bold shrink-0"
            >
              Đăng nhập Admin
            </button>
          </div>
        )}
      </div>

      <div className="bg-white p-5 rounded-2xl border border-blue-100 space-y-3 shadow-2xs">
        <h3 className="text-sm font-bold text-[#132a4e]">Nhật ký thao tác hệ thống (Audit_Logs)</h3>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {store.auditLogs.map(l => (
            <div key={l.id} className="p-2.5 rounded-xl bg-[#f8fbff] border border-blue-100/70 text-xs">
              <div className="flex justify-between font-bold text-[#132a4e]">
                <span>{l.action} · {l.target}</span>
                <span className="text-slate-400 font-normal">{l.time}</span>
              </div>
              <p className="text-slate-600 mt-0.5">{l.detail} — <span className="text-[#1a73e8] font-semibold">{l.user}</span></p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// PHÂN HỆ XÁC THỰC: MÀN HÌNH ĐĂNG NHẬP 3 CẤP & MODAL CHUYỂN QUYỀN BẢO MẬT
// ============================================================================
function LoginGateView({ academicYear, totalStudents, totalClasses, onLogin }) {
  const [selectedRole, setSelectedRole] = useState('Admin');
  const [displayName, setDisplayName] = useState('GV. Lê Minh Triệu');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [failCount, setFailCount] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!lockedUntil) return;
    const timer = setInterval(() => {
      const cur = Date.now();
      setNowMs(cur);
      if (cur >= lockedUntil) {
        setLockedUntil(0);
        setFailCount(0);
        setErrorMsg('');
      }
    }, 500);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  const remainSec = lockedUntil > nowMs ? Math.ceil((lockedUntil - nowMs) / 1000) : 0;

  const handleSelectRole = (roleId) => {
    setSelectedRole(roleId);
    const meta = ROLE_CONFIGS.find(r => r.id === roleId);
    if (meta) setDisplayName(meta.defaultUser);
    setPassword('');
    setErrorMsg('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (remainSec > 0) return;
    if (!password) {
      setErrorMsg('Vui lòng nhập mật khẩu để đăng nhập!');
      return;
    }
    const res = onLogin(selectedRole, displayName, password);
    if (!res.ok) {
      const nextFails = failCount + 1;
      setFailCount(nextFails);
      setPassword('');
      if (nextFails >= 5) {
        const until = Date.now() + 15000;
        setLockedUntil(until);
        setNowMs(Date.now());
        setErrorMsg('Nhập sai quá 5 lần liên tiếp. Tạm khóa thử lại trong 15 giây!');
      } else {
        setErrorMsg(res.error);
      }
    }
  };

  const activeMeta = ROLE_CONFIGS.find(r => r.id === selectedRole) || ROLE_CONFIGS[0];

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0c1b36] via-[#132a4e] to-[#1a4b8c] flex items-center justify-center p-4 font-sans">
      <div className="max-w-4xl w-full bg-white rounded-3xl shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 border border-white/20">
        {/* Cột trái giới thiệu hệ thống */}
        <div className="lg:col-span-5 bg-gradient-to-b from-[#132a4e] via-[#102445] to-[#0c1b36] text-white p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2b87ff] to-[#155ec4] flex items-center justify-center shadow-lg">
                <GraduationCap className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">EduClass</h1>
                <p className="text-xs text-blue-200/85">Trường TH Võ Thị Sáu · Năm học {academicYear}</p>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <p className="text-sm font-bold text-blue-100">Hệ thống quản lý lớp học &amp; đánh giá IC3</p>
              <p className="text-xs text-blue-200/80 leading-relaxed">
                Dữ liệu được bảo vệ theo 3 cấp phân quyền độc lập. Vui lòng chọn đúng cấp tài khoản và nhập mật khẩu tương ứng để truy cập.
              </p>
            </div>

            <div className="space-y-2 pt-2">
              {ROLE_CONFIGS.map(rc => (
                <div
                  key={rc.id}
                  onClick={() => handleSelectRole(rc.id)}
                  className={`p-3 rounded-2xl border cursor-pointer transition ${
                    selectedRole === rc.id
                      ? 'bg-white/15 border-blue-400 shadow-md'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-amber-300" />
                      {rc.title}
                    </span>
                    {selectedRole === rc.id && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <p className="text-[11px] text-blue-200/80 mt-1 leading-snug">{rc.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10 text-xs">
            <div className="bg-white/10 rounded-xl p-2.5">
              <span className="text-[10px] text-blue-200 block">Quy mô quản lý</span>
              <strong className="text-sm font-extrabold">{totalClasses} lớp · {totalStudents} HS</strong>
            </div>
            <div className="bg-white/10 rounded-xl p-2.5">
              <span className="text-[10px] text-blue-200 block">Cơ chế bảo mật</span>
              <strong className="text-sm font-extrabold">SHA-256 · 3 cấp</strong>
            </div>
          </div>
        </div>

        {/* Cột phải Form đăng nhập */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center space-y-5 bg-white">
          <div className="space-y-1">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${activeMeta.badgeCls}`}>
              <Lock className="w-3.5 h-3.5" /> Xác thực cấp: {selectedRole}
            </span>
            <h2 className="text-xl font-extrabold text-[#132a4e] pt-1">Đăng nhập hệ thống EduClass</h2>
            <p className="text-xs text-slate-500">Chọn cấp quyền và nhập đúng mật khẩu của cấp đó để mở khóa phiên làm việc.</p>
          </div>

          {/* Nút chọn nhanh 3 cấp trên mobile/form */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">1. Cấp phân quyền</label>
            <div className="grid grid-cols-3 gap-2">
              {ROLE_CONFIGS.map(rc => (
                <button
                  key={rc.id}
                  type="button"
                  onClick={() => handleSelectRole(rc.id)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    selectedRole === rc.id
                      ? 'bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] text-white border-[#155ec4] shadow-sm'
                      : 'bg-[#f5f9ff] text-slate-700 border-blue-100 hover:bg-blue-50'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>{rc.id}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">2. Họ tên người trực / Giáo viên</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                placeholder="Nhập tên giáo viên / trợ giảng..."
                className="px-3.5 py-2.5 rounded-xl border border-blue-200 text-xs font-semibold text-slate-800 outline-none focus:border-[#1a73e8]"
              />
              <select
                value={STAFF_SUGGESTIONS.includes(displayName) ? displayName : ''}
                onChange={e => { if (e.target.value) setDisplayName(e.target.value); }}
                className="px-3 py-2.5 rounded-xl border border-blue-100 bg-[#f7faff] text-xs font-semibold text-slate-700 outline-none focus:border-[#1a73e8]"
              >
                <option value="">— Chọn nhanh giáo viên —</option>
                {STAFF_SUGGESTIONS.map(name => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block" htmlFor="educlass-login-password">
              3. Mật khẩu cấp {selectedRole}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                id="educlass-login-password"
                autoFocus
                type={showPw ? 'text' : 'password'}
                disabled={remainSec > 0}
                value={password}
                onChange={e => { setPassword(e.target.value); if (errorMsg) setErrorMsg(''); }}
                placeholder={`Nhập mật khẩu của cấp ${selectedRole}...`}
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-blue-200 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-[#1a73e8] focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPw(v => !v)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                title={showPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{remainSec > 0 ? `Tạm khóa đăng nhập do nhập sai nhiều lần (${remainSec}s)...` : errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={remainSec > 0}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] hover:opacity-95 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <Lock className="w-4 h-4" />
            <span>{remainSec > 0 ? `Thử lại sau ${remainSec} giây` : `Đăng nhập với quyền ${selectedRole}`}</span>
          </button>

          <p className="text-[11px] text-slate-400 text-center">
            Quản trị viên (Admin) có thể thay đổi mật khẩu riêng cho từng cấp tại mục <strong>Cài đặt</strong> sau khi đăng nhập.
          </p>
        </form>
      </div>
    </div>
  );
}

function RoleSwitchPasswordModal({ currentRole, targetRole, onClose, onVerify }) {
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!password) {
      setErrorMsg(`Vui lòng nhập mật khẩu của cấp "${targetRole}"!`);
      return;
    }
    const res = onVerify(targetRole, password);
    if (!res.ok) {
      setErrorMsg(res.error);
      setPassword('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-blue-100 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1a73e8] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#132a4e]">Xác thực chuyển cấp phân quyền</h3>
              <p className="text-[11px] text-slate-500">Chuyển từ <strong>{currentRole}</strong> sang <strong className="text-[#1a73e8]">{targetRole}</strong></p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">Nhập mật khẩu cấp {targetRole}</label>
          <div className="relative">
            <input
              autoFocus
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={e => { setPassword(e.target.value); if (errorMsg) setErrorMsg(''); }}
              placeholder={`Mật khẩu xác thực cấp ${targetRole}...`}
              className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-blue-200 text-xs font-semibold outline-none focus:border-[#1a73e8]"
            />
            <button
              type="button"
              onClick={() => setShowPw(v => !v)}
              className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">
            Hủy bỏ
          </button>
          <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1e7cf5] to-[#155ec4] text-white text-xs font-bold flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" /> Xác nhận chuyển quyền
          </button>
        </div>
      </form>
    </div>
  );
}
