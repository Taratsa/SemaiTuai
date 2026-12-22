import { locales } from "@better-auth/i18n";

/** Indonesian text per Better Auth error code, over the plugin's (core only) locale. */
export const AUTH_ERRORS_ID: Record<string, string> = {
  ...locales.id,

  // Core
  UNAUTHORIZED: "Silakan masuk untuk melanjutkan",
  INVALID_EMAIL_OR_PASSWORD: "Email atau kata sandi salah",
  INVALID_PASSWORD: "Kata sandi salah",
  SESSION_EXPIRED: "Sesi Anda telah berakhir. Silakan masuk lagi untuk melanjutkan.",
  SESSION_NOT_FRESH: "Silakan masuk lagi untuk melanjutkan",
  CHANGE_EMAIL_DISABLED: "Perubahan email dinonaktifkan",
  CROSS_SITE_NAVIGATION_LOGIN_BLOCKED: "Proses masuk dari situs lain diblokir demi keamanan",
  INVALID_ORIGIN: "Asal permintaan tidak diizinkan",
  MISSING_OR_NULL_ORIGIN: "Asal permintaan tidak diketahui",
  INVALID_CALLBACK_URL: "URL tujuan tidak valid",
  INVALID_REDIRECT_URL: "URL pengalihan tidak valid",
  INVALID_ERROR_CALLBACK_URL: "URL tujuan galat tidak valid",
  INVALID_NEW_USER_CALLBACK_URL: "URL tujuan pengguna baru tidak valid",
  CALLBACK_URL_REQUIRED: "URL tujuan wajib diisi",
  FAILED_TO_CREATE_VERIFICATION: "Gagal membuat verifikasi",
  FIELD_NOT_ALLOWED: "Kolom ini tidak boleh diisi",
  ASYNC_VALIDATION_NOT_SUPPORTED: "Validasi ini tidak didukung",
  VALIDATION_ERROR: "Data yang dikirim tidak valid",
  MISSING_FIELD: "Kolom ini wajib diisi",
  BODY_MUST_BE_AN_OBJECT: "Data yang dikirim tidak valid",
  METHOD_NOT_ALLOWED_DEFER_SESSION_REQUIRED: "Metode permintaan tidak diizinkan",

  // Two-factor
  OTP_NOT_ENABLED: "Kode sekali pakai tidak diaktifkan",
  OTP_NOT_CONFIGURED: "Kode sekali pakai tidak tersedia",
  OTP_HAS_EXPIRED: "Kode sudah kedaluwarsa",
  TOTP_NOT_ENABLED: "Verifikasi dua langkah belum diaktifkan",
  TOTP_ALREADY_ENABLED: "Verifikasi dua langkah sudah aktif",
  TOTP_NOT_CONFIGURED: "Aplikasi autentikator tidak tersedia",
  TWO_FACTOR_NOT_ENABLED: "Verifikasi dua langkah belum diaktifkan",
  BACKUP_CODES_NOT_ENABLED: "Kode cadangan belum diaktifkan",
  INVALID_BACKUP_CODE: "Kode cadangan salah",
  INVALID_CODE: "Kode salah",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Terlalu banyak percobaan. Minta kode baru.",
  ACCOUNT_TEMPORARILY_LOCKED: "Terlalu banyak verifikasi gagal. Akun Anda dikunci sementara. Coba lagi nanti.",
  INVALID_TWO_FACTOR_COOKIE: "Sesi verifikasi dua langkah tidak valid. Silakan masuk lagi.",

  // Admin
  YOU_CANNOT_BAN_YOURSELF: "Anda tidak dapat menonaktifkan akun sendiri",
  YOU_ARE_NOT_ALLOWED_TO_CHANGE_USERS_ROLE: "Anda tidak diizinkan mengubah peran pengguna",
  YOU_ARE_NOT_ALLOWED_TO_CREATE_USERS: "Anda tidak diizinkan membuat pengguna",
  YOU_ARE_NOT_ALLOWED_TO_LIST_USERS: "Anda tidak diizinkan melihat daftar pengguna",
  YOU_ARE_NOT_ALLOWED_TO_LIST_USERS_SESSIONS: "Anda tidak diizinkan melihat sesi pengguna",
  YOU_ARE_NOT_ALLOWED_TO_BAN_USERS: "Anda tidak diizinkan menonaktifkan pengguna",
  YOU_ARE_NOT_ALLOWED_TO_IMPERSONATE_USERS: "Anda tidak diizinkan menyamar sebagai pengguna",
  YOU_ARE_NOT_ALLOWED_TO_REVOKE_USERS_SESSIONS: "Anda tidak diizinkan mengakhiri sesi pengguna",
  YOU_ARE_NOT_ALLOWED_TO_DELETE_USERS: "Anda tidak diizinkan menghapus pengguna",
  YOU_ARE_NOT_ALLOWED_TO_SET_USERS_PASSWORD: "Anda tidak diizinkan mengatur kata sandi pengguna",
  BANNED_USER: "Akun Anda telah dinonaktifkan",
  YOU_ARE_NOT_ALLOWED_TO_GET_USER: "Anda tidak diizinkan melihat pengguna",
  NO_DATA_TO_UPDATE: "Tidak ada data untuk diperbarui",
  YOU_ARE_NOT_ALLOWED_TO_UPDATE_USERS: "Anda tidak diizinkan memperbarui pengguna",
  YOU_CANNOT_REMOVE_YOURSELF: "Anda tidak dapat menghapus akun sendiri",
  YOU_ARE_NOT_ALLOWED_TO_SET_NON_EXISTENT_VALUE: "Peran tersebut tidak tersedia",
  YOU_CANNOT_IMPERSONATE_ADMINS: "Anda tidak dapat menyamar sebagai admin",
  INVALID_ROLE_TYPE: "Jenis peran tidak valid",
  YOU_ARE_NOT_ALLOWED_TO_SET_USERS_EMAIL: "Anda tidak diizinkan mengubah email pengguna",
  YOU_ARE_NOT_ALLOWED_TO_SET_USERS_PHONE_NUMBER: "Anda tidak diizinkan mengubah nomor telepon pengguna",
  PASSWORD_CANNOT_BE_UPDATED_VIA_UPDATE_USER: "Kata sandi harus diubah melalui pengaturan kata sandi",
  USER_ID_CANNOT_BE_UPDATED: "ID pengguna tidak dapat diubah",

};

/** Better Auth errors thrown without a code, keyed by their English message. */
export const CODELESS_AUTH_ERRORS_ID: Record<string, string> = {
  "Too many requests. Please try again later.": "Terlalu banyak permintaan. Coba lagi nanti.",
  "Failed to verify backup code. Please try again.": "Gagal memeriksa kode cadangan. Coba lagi.",
  "Not authenticated": "Silakan masuk untuk melanjutkan",
  "User not found": "Pengguna tidak ditemukan",
};
