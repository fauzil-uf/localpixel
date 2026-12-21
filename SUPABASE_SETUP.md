# Panduan Setup Supabase untuk LocalPixel

LocalPixel tetap bisa dipakai 100% tanpa Supabase (mode lokal). Ikuti langkah berikut jika ingin mengaktifkan **Sign in**, **Cloud Presets**, **History Sync**, dan **Saved Library (opt-in, 25 MB, expired 7 hari)**.

## 1. Buat Project Supabase
1. Buka [supabase.com](https://supabase.com) → **New Project**.
2. Pilih region **Singapore (`ap-southeast-1`)**.

## 2. Jalankan SQL Migration
1. Di Dashboard Supabase, buka **SQL Editor** → **New query**.
2. Copy dan jalankan isi file `supabase/migrations/0001_init.sql`, lalu lanjutkan `supabase/migrations/0002_harden_rls_and_triggers.sql`.
3. Pastikan 3 tabel (`presets`, `history`, `saved_files`), bucket privat `results`, RLS policies teroptimasi, dan 3 trigger kuota berhasil dibuat.

## 3. Atur Authentication
1. Buka **Authentication → Providers**:
   - Pastikan **Email** aktif (Magic Link).
   - *(Opsional)* Aktifkan **Google** dan masukkan OAuth Client ID/Secret dengan callback `https://<PROJECT_REF>.supabase.co/auth/v1/callback`.
2. Buka **Authentication → URL Configuration**:
   - Set **Site URL** ke domain produksimu (atau `http://localhost:5173` saat dev).
   - Tambahkan `http://localhost:5173/**` dan `https://<domain-kamu>/**` ke **Redirect URLs**.

## 4. Hubungkan ke Aplikasi Frontend
1. Salin `.env.example` menjadi `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Ambil **Project URL** dan **`anon` public key** dari **Project Settings → API**, lalu isi ke `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://xxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
3. Restart `pnpm dev` / rebuild `pnpm build`. Untuk Cloudflare Pages / Netlify / Vercel, tambahkan dua environment variable yang sama di dashboard hosting.

## 5. Deploy Edge Function "Delete Everything" (Opsional tapi Direkomendasikan)
```bash
supabase login
supabase link --project-ref <PROJECT_REF>
supabase functions deploy delete-account
```

## 6. Aktifkan Cron Cleanup Harian di GitHub Actions
Di repository GitHub kamu (**Settings → Secrets and variables → Actions**), tambahkan:
- `SUPABASE_URL` = Project URL kamu
- `SUPABASE_SERVICE_ROLE_KEY` = `service_role` key dari **Project Settings → API** *(hanya di GitHub Secrets, jangan pernah di `.env.local` frontend!)*

Workflow `.github/workflows/purge-expired.yml` akan otomatis berjalan setiap hari jam 10:00 WIB untuk menghapus file yang lewat 7 hari sekaligus mencegah Supabase Free Tier ter-pause.
