# SPEC.md — Sabil: Topluluk Tabanlı Namaz Yeri Haritası

> **NOTA — Em Itabira (2026-12-08):** este SPEC descreve o projeto original Sabil (mapa de locais de oração, em turco/francês/inglês, hospedado na Cloudflare). O código foi adaptado para o **Em Itabira** — mapa de comércios e prestadores de Itabira, MG, em pt-BR por padrão, hospedado na Vercel — mas este documento **ainda não foi reescrito**. A adaptação está no plano do projeto (`PLANO_EXECUCAO.md`, na pasta do goal) e na migration `20261208090000_em_itabira.sql`. Não use este SPEC como referência para categorias, campos, idiomas ou deploy do Em Itabira.


> **Uygulama adı:** **Sabil** (kodda `APP_NAME` sabitinden okunur).
> **Slogan:** FR **« Sabil — une halte pour la prière »** · TR **"Sabil — namaz için bir mola"** · EN **"Sabil — a stop for prayer"**
> **Mağaza başlıkları (≤ 30 karakter):** "Sabil – Lieux de prière" · "Sabil – Namaz yerleri" · "Sabil – Prayer places"
> **Belge sürümü:** 0.4 — 1 Aralık 2026 (Faz 7 kararları işlendi)
> **Hedef okuyucu:** Claude Code (uygulamayı geliştirecek yapay zekâ) ve proje sahibi.

---

## 0. Bu doküman nasıl kullanılır?

1. Boş bir klasör aç, içine bu `SPEC.md` ve `CLAUDE.md` dosyalarını koy.
2. Terminalde o klasörde `claude` komutunu çalıştır.
3. İlk mesaj olarak şunu yaz: **"SPEC.md ve CLAUDE.md'yi oku. Faz 0'dan başla. Her fazın sonunda dur, bana neyi nasıl test edeceğimi anlat ve onayımı bekle."**
4. Fazlar (Bölüm 14) sırayla ilerler. Bir faz bitmeden sonrakine geçilmez.
5. Bu doküman canlıdır: karar değişirse önce burası güncellenir, sonra kod.

---

## 1. Vizyon ve ilkeler

### 1.1 Sorun
Avrupa'da yaşayan veya seyahat eden Müslümanlar namaz vakti girdiğinde kılacak uygun bir yer bulmakta zorlanıyor. Mevcut uygulamalar çoğunlukla yalnızca resmî camileri gösteriyor. Restoran içi mescitler, AVM sessiz odaları, kampüs odaları ve dinlenme tesisleri gibi küçük noktalar ise görünmüyor. Gidilen yerde abdest imkânı, kadınlar bölümü olup olmadığı ve yerin açık olup olmadığı da bilinmiyor.

### 1.2 Çözüm
Namaz kılınabilecek **her** noktayı tek bir haritada toplayan, topluluk tarafından eklenip doğrulanan, her cihazda (telefon, tablet, bilgisayar) çalışan bir **web uygulaması (PWA)**. Aynı kod daha sonra App Store / Play Store uygulamasına dönüştürülecek.

### 1.2.1 İsmin anlamı (Hakkında sayfasında anlatılacak)
- **Sabil / sebil:** *İbnü's-sebîl* (yolcu). Osmanlı ve İslam şehirlerinde, yoldan geçenlere vakıf olarak su veren çeşmelerin adı.
- Esin kaynağı olan hadis (Tirmizî, İbn Mâce): *"Benim dünyayla ne işim var? Ben dünyada, bir ağacın altında gölgelenip sonra onu bırakıp yoluna devam eden bir yolcu gibiyim."*
- Sabil, yoldaki her Müslümana o kısa molayı, yani namaz için bir gölgeyi bulmasında yardım etmek ister.
- ✅ Hadis metni ve kaynakları proje sahibi tarafından teyit edildi (30 Kasım 2026). Arapça aslı: «مَا لِي وَلِلدُّنْيَا، مَا أَنَا فِي الدُّنْيَا إِلَّا كَرَاكِبٍ اسْتَظَلَّ تَحْتَ شَجَرَةٍ ثُمَّ رَاحَ وَتَرَكَهَا» (Tirmizî, Zühd 44, no. 2377; İbn Mâce, Zühd 3, no. 4109). Metinler `messages/*.json` içinde, kod dışında tutulur.

### 1.3 Değişmez ilkeler (vakıf ruhu)
Bu ilkeler her teknik kararda önceliklidir:
- **Ücretsiz ve reklamsız.** Hiçbir özellik ücretli olmayacak. Reklam, sponsorlu listeleme ya da ücretli öne çıkarma olmayacak.
- **Veri satılmaz, paylaşılmaz.** Üçüncü taraf reklam veya takip SDK'sı (Google Analytics, Facebook Pixel vb.) **kesinlikle kullanılmaz**. Tek istisna (karar: 2 Aralık 2026): giriş e-postalarını gönderen servisin (Brevo) açılma/tıklama kaydı. Bu veri kullanılmaz ve gizlilik sayfasında açıkça yazılır (bkz. 16.7).
- **Minimum veri.** Haritayı görmek için hesap gerekmez. Kullanıcının konumu sunucuda **saklanmaz** ve loglanmaz.
- **Sürdürülebilirlik.** Gönüllülerle yürüyeceği için az bakım isteyen, az parçalı ve ücretsiz katmanlarda çalışabilen bir mimari seçilir.
- **Açıklık.** Kod açık kaynak olacak, lisans **AGPL-3.0** (bkz. 16.3).

### 1.4 Pilot
İlk bölge **Strasbourg (Fransa)**. Varsayılan harita merkezi: `48.5734, 7.7521`, zoom 13. Sınırın hemen karşısındaki Kehl (Almanya) de doğal olarak kapsamda. Topluluk Strasbourg'da başlar, ama veri olarak anakara Fransa'nın tamamı OpenStreetMap'ten içe aktarılır (karar: 1 Aralık 2026, bkz. Faz 8).

---

## 2. Teknoloji yığını

| Katman | Seçim | Not |
|---|---|---|
| Çatı | **Next.js 15+ (App Router) + TypeScript (strict)**, **statik dışa aktarım (`output: 'export'`)** | Ücretsiz Cloudflare Pages'ta sınırsız, sunucusuz yayın (bkz. 2.1) |
| Stil | **Tailwind CSS** + **shadcn/ui** bileşenleri | Mobil öncelikli |
| Harita | **MapLibre GL JS** (`react-map-gl/maplibre`) + **OpenFreeMap** vektör karoları | API anahtarı yok, ücretsiz. Karo URL'si `.env`'den okunur ki ileride değiştirilebilsin |
| Veritabanı | **Supabase** (PostgreSQL + **PostGIS**), **AB bölgesi (Frankfurt)** | GDPR |
| Kimlik doğrulama | Supabase Auth: **e-posta sihirli bağlantı (magic link) + 6 haneli kod**, **Google**, **Apple** (Faz 9) | Şifre yok |
| Dosya depolama | Supabase Storage | Fotoğraflar |
| Çok dillilik | **next-intl** | FR (varsayılan), TR, EN. RTL'ye hazır yapı (ileride Arapça) |
| Namaz vakitleri | **adhan** (npm, adhan-js) | Tamamen cihazda hesaplanır, sunucu yok |
| PWA / çevrimdışı | **Serwist** (`@serwist/next`) + **IndexedDB** (`idb-keyval` veya `dexie`) | |
| Form ve doğrulama | **react-hook-form** + **zod** | Aynı zod şemaları sunucuda da kullanılır |
| Sunucu durumu | **TanStack Query** | Önbellek, çevrimdışı uyum |
| Test | **Vitest** (birim), **Playwright** (uçtan uca, mobil görünüm dahil) | |
| Sunucu tarafı işler | **Supabase Edge Functions** + veritabanı fonksiyonları (RPC) | Fotoğraf onayı/taşıma, hız sınırları vb. (Next.js sunucusu yok) |
| E-posta (giriş bağlantıları) | **Brevo** ücretsiz SMTP, Supabase Auth'a bağlanır | Supabase'in yerleşik e-postası canlı kullanım için yetersiz |
| Yayın | **Cloudflare Pages (ücretsiz plan)**, proje sahibinin mevcut alan adıyla; CI: **GitHub Actions** | |
| Mağaza sürümü (Faz 9) | **Capacitor** | |
| Analitik | **Yok** (MVP). İleride gerekirse yalnızca çerezsiz, kendi sunucumuzda Umami/Plausible | |

### 2.1 Yayın mimarisi (maliyet: 0 €)
- **Neden statik?** Cloudflare Workers ücretsiz planında istek başına 10 ms CPU ve 3 MB kod sınırı var. Next.js'in sunucu tarafı render'ı bu sınırları aşabilir. Statik dosyalar ise Cloudflare Pages'ta sınırsız ve ücretsiz sunulur.
- **Veri akışı:** Tarayıcı verileri doğrudan Supabase'den çeker (anon anahtar + RLS). Yeni eklenen bir yer **anında** haritada görünür.
- **SEO sayfaları:** Şehir sayfaları derleme sırasında üretilir (`generateStaticParams`). **Mekân sayfaları tek tek üretilmez** (karar: 1 Aralık 2026): binlerce yerle statik dışa aktarım Cloudflare Pages'in 20.000 dosya sınırını aşar. Her mekân adresi `404.html` geri dönüşüyle tarayıcıda açılır; yerler haritada, aramada ve şehir sayfalarında bulunur. Bunun bedeli: mekân sayfaları Google'da tek tek çıkmaz.
- **Gece derlemesi:** GitHub Actions zamanlanmış iş akışı (her gece 03:00 Europe/Paris) Cloudflare Pages *deploy hook*'unu tetikler. Böylece yeni şehir sayfaları ve sitemap en geç 1 gün içinde Google'a yansır.
- **Henüz derlenmemiş yeni mekânlar:** `/{locale}/place/{id}-{slug}` adresi için statik dosya yoksa Cloudflare Pages `404.html` sunar. Bu sayfa URL'yi okur; adres bir mekân deseniyse aynı mekân bileşenini istemcide çizer (gerçek 404 ise normal "bulunamadı" ekranını gösterir). Paylaşılan bağlantılar böylece her zaman çalışır.
- **Statik dışa aktarımın kısıtları:** Next.js API rotaları, Server Actions, middleware ve ISR **kullanılmaz**. Dil yönlendirmesi `/{locale}` önekiyle statik yapılır; kök `/` adresi tarayıcı diline göre istemci tarafında yönlendirir. Sunucu gerektiren her şey Supabase'de çalışır.
- **Supabase duraklatma riski:** Ücretsiz projeler 7 gün hareketsiz kalırsa duraklatılır. Pilotun ilk haftalarında bunu önlemek için gece derlemesi Supabase'den veri çektiği için yeterli etkinlik oluşturur. Ayrıca README'de "Supabase panosundan nasıl yeniden başlatılır" notu bulunur.
- **Ücretli plana geçiş eşikleri (bilgi için):** Veritabanı > 400 MB, aylık trafik > 4 GB, ya da yedek ihtiyacı doğduğunda Supabase Pro ($25/ay) değerlendirilir.

**Kurallar:**
- Paket yöneticisi `pnpm`.
- Gizli anahtarlar yalnızca `.env.local` dosyasında durur. Örnekleri `.env.example` dosyasında gösterilir. `SUPABASE_SERVICE_ROLE_KEY` **asla** istemci koduna girmez.
- İstemci, Supabase'in herkese açık **publishable** anahtarını kullanır: `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Veritabanı değişiklikleri yalnızca `supabase/migrations/` içindeki SQL migration dosyalarıyla yapılır.

---

## 3. Kullanıcı rolleri ve yetkiler

| Rol | Nasıl olunur | Yapabildikleri |
|---|---|---|
| **Ziyaretçi** | Hesapsız | Harita, liste, mekân kartı, namaz vakitleri, yol tarifi bağlantısı, dil seçimi |
| **Üye** (`member`) | Giriş yaparak | + Yer ekleme, doğrulama ("hâlâ uygun"), puanlama, fotoğraf yükleme (moderasyonlu), düzenleme **önerisi**, şikayet/bildirim |
| **Güvenilir üye** (`trusted`) | Otomatik: ≥ 10 kabul edilmiş katkı **ve** hesap ≥ 30 günlük **ve** son 90 günde reddedilen katkı oranı < %20 | + Düzenlemeleri doğrudan yayına girer (geçmişe kaydedilir), eklediği yer 1 doğrulama sayılır |
| **Moderatör** (`moderator`) | Admin atar (Yönetim ekranı). Varsayılan olarak **her yerde** yetkilidir; istenirse SQL ile bir veya birden fazla bölgeye sınırlanabilir | Fotoğraf onay/ret, yer onayı, şikayet çözme, düzenleme onayı, yeri kapatma/gizleme, kullanıcıyı geçici susturma |
| **Admin** (`admin`) | Proje sahibi | Her şey + moderatör atama, bölge tanımlama, kalıcı silme, kullanıcı engelleme |

- Rol, `profiles.role` alanında tutulur. "Güvenilir" seviyesi bir veritabanı fonksiyonu ile hesaplanır ve günlük çalışan bir işle (Supabase `pg_cron`) güncellenir.
- Moderatör bölgeleri `moderator_regions` tablosunda, PostGIS poligonu olarak tutulur.
- **Karar (1 Aralık 2026):** Moderatörler güvenilen kişiler olduğu ve seyahat edebileceği için bölgeye bağlı değildir. Hiç bölgesi olmayan moderatör her yerde işlem yapar. Bölge bağlantısı olan moderatör yalnızca o bölgelerde işlem yapar (proje büyürse diye korunur, ekranı yoktur, SQL ile yapılır).

---

## 4. Mekân kartı: alanlar

Her mekân için toplanan bilgiler. **Kalın** olanlar ekleme sırasında zorunludur.

| Alan | Değerler | Not |
|---|---|---|
| **Ad** | Metin, 2–120 karakter | Ör. "Restaurant Le Bosphore – mescit" |
| **Kategori** | Bkz. 4.1 | |
| **Konum** | Enlem/boylam | Haritada iğne sürüklenerek seçilir; varsayılan kullanıcının konumu |
| Adres | Metin | Konumdan otomatik doldurma önerilir (bkz. 9.4), elle düzeltilebilir |
| **Abdest imkânı** | `full` (abdesthane var) / `sink_only` (sadece lavabo) / `none` (yok) / `unknown` | |
| **Kadınlar bölümü** | `separate` (ayrı bölüm) / `shared` (ortak alan, kadınlar da kılabilir) / `none` (yok) / `unknown` | |
| Kapasite | `xs` 1–5 / `s` 6–15 / `m` 16–50 / `l` 51–200 / `xl` 200+ / `unknown` | Aynı anda yaklaşık kaç kişi |
| Açılış saatleri | `always` (7/24) / `custom` (gün gün) / `unknown` | Gün gün: her gün için 0..n zaman aralığı, "kapalı" seçeneği |
| Giriş tarifi | Metin, ≤ 500 karakter, çok dilli olabilir | Ör. "Restoranın alt katı, sağdaki kapı. Garsona sorun." |
| Fotoğraflar | 0..n | Moderasyonlu (Bölüm 7) |
| Puanlar | Temizlik, erişilebilirlik, kendini güvende hissetme: 1–5 | Ortalama + oy sayısı gösterilir |
| Cuma namazı | (v2'ye bırakıldı) | |
| Notlar | Metin, ≤ 1000 karakter | Ek bilgiler |

### 4.1 Kategoriler (`place_category`)

| Kod | FR | TR | EN | Simge önerisi |
|---|---|---|---|---|
| `mosque` | Mosquée | Cami | Mosque | kubbe |
| `musalla` | Salle de prière / association | Mescit / dernek | Prayer hall / association | seccade |
| `restaurant_cafe` | Restaurant / café | Restoran / kafe | Restaurant / café | çatal-bıçak |
| `shop_mall` | Magasin / centre commercial | Mağaza / AVM | Shop / mall | alışveriş çantası |
| `university_school` | Université / école | Üniversite / okul | University / school | kep |
| `workplace` | Lieu de travail | İş yeri | Workplace | çanta |
| `rest_area` | Aire d'autoroute | Dinlenme tesisi | Rest area | yol |
| `transport_hub` | Gare / aéroport | İstasyon / havalimanı | Station / airport | tren/uçak |
| `hospital` | Hôpital | Hastane | Hospital | artı |
| `multifaith_room` | Salle multiconfessionnelle / salle de recueillement | Çok inançlı / sessiz oda | Multi-faith / quiet room | sessizlik |
| `other` | Autre | Diğer | Other | nokta |

> **Kural (topluluk kuralları sayfasında da yazılacak):** Özel evler eklenemez. Tüm konumlar herkese açık olduğu için bu kural güvenlik açısından zorunludur. Ekleme formunda "Burası özel bir ev değildir" onay kutusu bulunur.

---

## 5. Veri modeli (Supabase / PostgreSQL + PostGIS)

Claude Code bu modeli `supabase/migrations/` altında migration olarak yazar. İsimler İngilizce, `snake_case`. Tüm tablolarda `created_at timestamptz default now()` bulunur, gerekli yerlerde `updated_at` de eklenir.

```sql
-- Uzantılar
create extension if not exists postgis;
create extension if not exists pg_cron;   -- günlük işler için

-- Enum'lar
create type place_category as enum ('mosque','musalla','restaurant_cafe','shop_mall',
  'university_school','workplace','rest_area','transport_hub','hospital','multifaith_room','other');
create type wudu_type      as enum ('full','sink_only','none','unknown');
create type women_type     as enum ('separate','shared','none','unknown');
create type capacity_type  as enum ('xs','s','m','l','xl','unknown');
create type hours_type     as enum ('always','custom','unknown');
create type place_status   as enum ('unverified','verified','maybe_closed','closed','hidden');
create type user_role      as enum ('member','trusted','moderator','admin');
create type moderation_status as enum ('pending','approved','rejected');
```

### 5.1 Tablolar

**`profiles`**: `auth.users` ile 1-1 ilişkili
- `id uuid pk references auth.users on delete cascade`
- `display_name text` (zorunlu değil; boşsa "Gönüllü #1234" gösterilir)
- `role user_role default 'member'`
- `preferred_locale text default 'fr'`
- `accepted_contributions int default 0`, `rejected_contributions int default 0`
- `muted_until timestamptz null`

**`places`**
- `id uuid pk default gen_random_uuid()`
- `slug text` (addan türetilir, URL için)
- `name text not null`
- `category place_category not null`
- `location geography(Point,4326) not null` + **GIST index**
- `address text`, `city text`, `country_code char(2)`
- `wudu wudu_type default 'unknown'`, `women_section women_type default 'unknown'`, `capacity capacity_type default 'unknown'`
- `hours_type hours_type default 'unknown'`
- `directions jsonb` → `{ "fr": "...", "tr": "...", "en": "..." }` (en az bir dil)
- `notes text`
- `status place_status default 'unverified'`
- `confirm_count int default 0` (geçerli doğrulama sayısı, önbellek alanı)
- `last_confirmed_at timestamptz`
- `created_by uuid references profiles`
- `avg_cleanliness numeric(2,1)`, `avg_accessibility numeric(2,1)`, `avg_safety numeric(2,1)`, `rating_count int default 0` (önbellek alanları, trigger ile güncellenir)
- `updated_at timestamptz`

**`place_hours`**: `hours_type = 'custom'` olduğunda kullanılır
- `id`, `place_id fk`, `weekday smallint` (0=Pazartesi … 6=Pazar), `opens time`, `closes time`
- Bir günde birden fazla aralık olabilir. O gün hiç kayıt yoksa yer o gün kapalı demektir. Gece yarısını aşan aralıklar (`closes < opens`) desteklenir.
- Saat dilimi: mekânın saat dilimi. MVP'de `Europe/Paris` varsayılır. `places.timezone text default 'Europe/Paris'` alanı eklenir.

**`confirmations`**: "Burası hâlâ uygun" / "Artık uygun değil"
- `id`, `place_id fk`, `user_id fk`, `is_still_valid boolean`, `created_at`
- Aynı kullanıcı aynı yeri **30 günde bir** doğrulayabilir (unique kısıtı + kontrol).

**`ratings`**
- `place_id`, `user_id`, `cleanliness smallint check 1..5`, `accessibility smallint`, `safety smallint`, `updated_at`
- `primary key (place_id, user_id)`: kullanıcı puanını sonradan güncelleyebilir.

**`photos`**
- `id`, `place_id fk`, `user_id fk`, `storage_path text`, `width int`, `height int`
- `status moderation_status default 'pending'`, `reviewed_by uuid`, `reviewed_at`, `reject_reason text`

**`edit_suggestions`**: üyelerin düzenleme önerileri
- `id`, `place_id fk`, `user_id fk`, `changes jsonb` (yalnızca değişen alanlar), `status moderation_status default 'pending'`, `reviewed_by`, `reviewed_at`

**`place_revisions`**: her değişikliğin geçmişi (geri alma için)
- `id`, `place_id`, `changed_by`, `before jsonb`, `after jsonb`, `source text` (`create` / `trusted_edit` / `suggestion_approved` / `moderator`), `created_at`

**`reports`**: şikayet ve bildirimler
- `id`, `place_id fk null`, `photo_id fk null`, `user_id fk`
- `reason text` (`closed_permanently`, `wrong_location`, `wrong_info`, `private_home`, `inappropriate_photo`, `spam`, `other`)
- `details text`, `status moderation_status default 'pending'`, `resolved_by`, `resolved_at`

**`moderation_log`**: her moderasyon eylemi (bkz. 8.7)
- `id`, `moderator_id`, `action text`, `target_table text`, `target_id uuid`, `details jsonb`, `created_at`

**`moderator_regions`**
- `id`, `name text` (ör. "Strasbourg Eurométropole"), `area geography(MultiPolygon,4326)`
- `moderator_regions_users(region_id, user_id)`

### 5.2 Veritabanı fonksiyonları (RPC)

- `places_in_bbox(min_lng, min_lat, max_lng, max_lat, categories place_category[] default null, filters jsonb default null)`: harita görünümü için. En fazla 500 sonuç döner. Hafif alanları döndürür: id, slug, name, category, lng, lat, status, wudu, women_section.
- `nearby_places(lat, lng, radius_m int default 3000, result_limit int default 50, ...)`: mesafeye göre sıralar ve her sonuç için `distance_m` döner. (`limit` SQL'de ayrılmış kelime olduğu için parametre adı `result_limit`.) **Ana ekran listesi bu RPC'yi kullanmaz**, bkz. 8.2.
- `place_detail(id)`: tüm alanlar + onaylı fotoğraflar + saatler.
- `place_static_paths()`: derleme sırasında üretilecek mekân sayfalarının listesi (gizli olanlar hariç). Mekân sayfaları artık derlenmediği için kullanılmıyor (veritabanında duruyor).
- `place_is_open(place, at)` / `place_is_stale(place, at)`: "şu an açık" ve "180 günden eski" hesapları. Aynı kurallar istemcide `src/lib/places/hours.ts` içinde de vardır ve ikisi aynı senaryolarla test edilir.
- `confirm_place(place_id, is_still_valid)`: doğrulama kurallarını uygular (Bölüm 6).
- `recompute_trust_levels()`: günlük `pg_cron` işi.
- `mark_stale_places()`: günlük `pg_cron` işi (Bölüm 6.3).

**Gizlilik notu:** RPC'lere gelen koordinatlar hiçbir tabloya yazılmaz. Supabase/PostgREST istek loglarında konum parametresi tutulmamasına dikkat edilir. Bunun için istemci, `places_in_bbox` çağrısında bbox'ı 3 ondalık basamağa yuvarlar (~100 m).

### 5.3 Row Level Security (RLS): **tüm tablolarda açık**
- `places`: `status <> 'hidden'` olanları herkes okuyabilir. Ekleme yalnızca giriş yapmış ve `muted_until` geçmiş kullanıcılara açıktır. Güncelleme yalnızca `trusted`, `moderator` ve `admin` rollerine açıktır (moderatör kendi bölgesinde).
- `photos`: `approved` olanları herkes okur. Kişi kendi `pending` fotoğraflarını görebilir, moderatör bölgesindekileri görür.
- `edit_suggestions`, `reports`: sahibi ve ilgili moderatör/admin görür.
- `profiles`: herkes yalnızca `display_name` alanını görebilir (bir view ile). Diğer alanları yalnızca sahibi ve admin görür.
- RLS kuralları için **pgTAP** veya Supabase test araçlarıyla otomatik testler yazılır.

---

## 6. Doğrulama ve güncel tutma mantığı

### 6.1 Yeni yer ekleme
1. Üye yeri ekler → `status = 'unverified'`. Yer **haritada hemen görünür**, ama soluk iğne ve "Doğrulanmamış" etiketiyle.
2. Ekleyen kişi `trusted` veya üstüyse ekleme 1 doğrulama sayılır.
3. Mükerrer kontrolü: Kaydetmeden önce 50 m içinde aynı kategoride bir yer varsa kullanıcıya "Bu yer zaten ekli mi?" listesi gösterilir.

### 6.2 Doğrulanmış duruma geçiş
- **3 farklı kullanıcıdan** `is_still_valid = true` gelirse (ekleyen hariç; güvenilir ekleyen 1 sayılır) → `verified`.
- **Veya** bölge moderatörü/admin "Onayla" derse → doğrudan `verified`.
- Her olumlu doğrulamada `last_confirmed_at` güncellenir.

### 6.3 Eskime ve kapanma
- `last_confirmed_at` (yoksa `created_at`) **180 günden eskiyse**, kartta "Uzun süredir doğrulanmadı" uyarısı görünür ve iğne soluklaşır. Durum değişmez, bu yalnızca bir arayüz gösterimidir.
- Son 60 gün içinde **2 farklı kullanıcı** "Artık uygun değil" derse veya `closed_permanently` şikayeti gelirse → `maybe_closed`. Kartta turuncu "Kapanmış olabilir" uyarısı çıkar ve moderatör kuyruğuna düşer.
- `maybe_closed` durumundaki bir yer için sonradan 2 olumlu doğrulama gelirse yeniden `verified` olur.
- Moderatör → `closed` (haritada varsayılan olarak gizlenir, ama "Kapanmış yerleri göster" filtresiyle görünür) veya `hidden` (kimse görmez; spam ya da özel ev durumları için).

### 6.4 Tek dokunuşla doğrulama
- Mekân kartında her zaman görünen iki buton: **"✅ Hâlâ uygun"** / **"❌ Artık uygun değil"**.
- (v1.1) Kullanıcı karttaki "Yol tarifi" butonuna bastıktan 20+ dakika sonra uygulamayı tekrar açarsa, üstte nazik bir şerit çıkar: "X'e gittiniz mi? Hâlâ uygun mu?" Bu bilgi yalnızca cihazda tutulur, sunucuya gönderilmez.

### 6.5 Düzenleme
- `member`: değişiklik `edit_suggestions` tablosuna **öneri** olarak gider. Moderatör onaylar veya o yeri doğrulamış 2 güvenilir üye onaylarsa uygulanır.
- `trusted` ve üstü: değişiklik doğrudan uygulanır. Önceki hâli `place_revisions` tablosuna yazılır ve moderatör tek tıkla geri alabilir.

### 6.5.1 Uygulama notları (Faz 3)
- Ekleyen kişi kendi yerini **onaylayamaz**, ama "artık uygun değil" diyebilir (kapandığını en iyi o bilir).
- "Kabul edilmiş katkı" = eklediği ve şu an `verified` olan yerler + onaylanan düzenleme önerileri (Faz 4'ten itibaren onaylanan fotoğraflar da).
- Güvenilir üye seviyesi günlük işle hem verilir hem geri alınır; `moderator` ve `admin` rollerine dokunulmaz.
- Öneriye oy verebilmek için o yeri "hâlâ uygun" diye doğrulamış güvenilir üye olmak gerekir. 2 onay uygular, 2 ret reddeder.
- Revizyonları geri alma düğmesi Faz 4'teki moderasyon panelinde gelir; geçmiş (`place_revisions`) şimdiden tutulur.
- Hesap silinince oylar ve puanlar da silinir (ortalamalar yeniden hesaplanır), yerlerin durumu değişmez.

### 6.6 Kötüye kullanım önlemleri
- Hız sınırları: kullanıcı başına günde en fazla 10 yeni yer, 20 fotoğraf, 50 doğrulama. Hesabı 24 saatten yeni olan kullanıcılar için günde en fazla 3 yer.
- Fotoğraflar **asla** onaysız yayınlanmaz.
- Metin alanlarında bağlantı (URL) engellenir (spam önlemi).

---

## 7. Fotoğraflar

- Yükleme yalnızca üyeler içindir. Yükleme ekranında şu uyarı yer alır: **"Lütfen insan yüzü, kişisel bilgi veya plaka içeren fotoğraf yüklemeyin."**
- **İstemci tarafında**, fotoğraf yüklenmeden önce:
  - En uzun kenar 1600 px'e küçültülür ve WebP'ye (kalite 0.8) dönüştürülür.
  - **EXIF/GPS meta verileri tamamen silinir** (canvas'a çizip yeniden kodlamak yeterlidir). Bu zorunludur ve test edilir.
  - Bir thumbnail (400 px) da üretilir.
- Depolama: `place-photos/pending/{place_id}/{uuid}.webp` → onaylanınca `place-photos/public/...` konumuna taşınır. `pending` klasörü herkese kapalıdır.
- Mekân başına en fazla 10 onaylı fotoğraf tutulur. Moderatör sıralamayı ve kapak fotoğrafını seçer.

**Uygulama notları (Faz 4):**
- `pending/` ve `public/` klasörleri yerine **iki ayrı bucket** kullanılır: `photos-pending` (kapalı) ve `photos-public` (açık). Supabase bir bucket'ı bütünüyle açık veya kapalı yapar; tek açık bucket'ta bekleyen fotoğraflar da adresle erişilebilir olurdu. Yol: `{place_id}/{user_id}/{photo_id}.webp`.
- Safari canvas'tan WebP üretemediği için orada JPEG'e düşülür. Fotoğraf yine yeniden kodlanır, meta veri kalmaz.
- Moderatör kapak fotoğrafını seçer ve fotoğrafları "öne al / sona al" butonlarıyla sıralar (sürükle-bırak yerine: tek elle ve ekran okuyucuyla daha kolay).
- Sihirbazda seçilen fotoğraflar taslağa kaydedilmez; yer kaydedilince gönderilir.
- Onaylanan fotoğraflar "kabul edilmiş katkı" sayılır, reddedilenler "reddedilen".
- Moderatör atama ve bölge tanımlama şimdilik SQL ile yapılır (`docs/MODERATION.md`); **admin ekranı Faz 7'de** (canlıya geçerken) yapılır. → Faz 7'de yapıldı: `/{locale}/admin` moderatör atar/kaldırır; bölge ekranı yok (bkz. 3).

---

## 8. Ekranlar ve sayfalar

Tasarım **mobil önceliklidir** (360 px genişlikten başlar). Masaüstünde harita + yan panel düzeni kullanılır.

### 8.1 URL yapısı (her şey dil önekli)
| URL | Sayfa | Render |
|---|---|---|
| `/{locale}` | Ana ekran: harita + alt çekmece (liste) | İstemci |
| `/{locale}/place/{id}-{slug}` | Mekân detay sayfası | 404 geri dönüşüyle tarayıcıda çizilir (bkz. 2.1). Paylaşılabilir; Google'da tek tek çıkmaz |
| `/{locale}/city/{city-slug}` | Şehir sayfası (ör. `strasbourg`): kategori bazında liste + mini harita | SSG (gece derlemesi), SEO |
| `/{locale}/add` | Yer ekleme sihirbazı | Giriş gerekir |
| `/{locale}/place/{id}/edit` | Düzenleme / öneri | Giriş gerekir |
| `/{locale}/prayer-times` | Günün vakitleri + ayarlar | İstemci |
| `/{locale}/profile` | Katkılarım, ayarlar, hesabı sil | Giriş gerekir |
| `/{locale}/moderation` | Moderasyon paneli (sekmeler: Fotoğraflar, Şikayetler, Öneriler, Doğrulanmamış yerler, Kapanmış olabilir) | Moderatör/admin |
| `/{locale}/admin` | Yönetim: moderatör atama/kaldırma (e-postayla) | Yalnızca admin |
| `/{locale}/about` | Proje hakkında, vakıf ilkeleri, iletişim | Statik |
| `/{locale}/guidelines` | Topluluk kuralları | Statik |
| `/{locale}/privacy` | Gizlilik politikası (GDPR) | Statik |
| `/{locale}/login` | Sihirli bağlantı / Google / Apple ile giriş | |

Ek SEO gereksinimleri: `sitemap.xml` (statik sayfalar ve şehir sayfaları × diller), `hreflang` etiketleri ve Open Graph görselleri. Mekân sayfalarındaki JSON-LD, sayfalar artık derlenmediği için kaldırıldı (karar: 1 Aralık 2026).

### 8.2 Ana ekran (harita)
- Üstte: arama kutusu (yer adı veya adres) + filtre butonu + dil seçici.
- Harita: kategoriye göre simgeli iğneler. Uzaklaşınca **kümeleme** (clustering) devreye girer.
  - `verified` → dolu renk, `unverified` → soluk + küçük "?" rozeti, `maybe_closed` → turuncu, eskimiş → yarı saydam.
- "Konumum" butonu. Konum izni verilmezse Strasbourg merkezine düşülür ve kullanıcı nazikçe bilgilendirilir.
- Alt çekmece (bottom sheet): yukarı çekilince **en yakın yerlerin listesi** açılır (mesafe, kategori, abdest/kadınlar simgeleri, açık/kapalı rozeti).
  - **Gizlilik kararı (Faz 1, onaylandı):** Liste, haritada görünen alanın verisinden (`places_in_bbox`) oluşur ve **tarayıcıda** kullanıcının konumuna (yoksa harita merkezine) göre sıralanır. Kullanıcının konumu hiçbir zaman sunucuya gönderilmez.
  - Konum izni yalnızca "Konumum" butonuna basılınca istenir. İzin daha önce verilmişse harita açılışta kullanıcının konumuna gider.
- Arama kutusu (yer adı veya adres, Nominatim/Photon, bkz. 9.4) **Faz 2**'de, yer ekleme sihirbazıyla birlikte gelir.
- Üst şerit: **"Sonraki vakit: İkindi – 14:52 (38 dk kaldı)"**. Dokununca vakitler sayfası açılır.
- Sağ altta yüzen **"+ Yer ekle"** butonu.

### 8.3 Filtreler
- Kategori (çoklu seçim)
- **Şu an açık**
- **Vakit çıkmadan ulaşılabilir**: yürüme süresi, mevcut vaktin bitişine kadar kalan süreden kısa olan yerler. Yürüme süresi = kuş uçuşu mesafe × 1,3 ÷ 4,8 km/s. MVP'de rota API'si kullanılmaz.
- **Abdesthane var** (`full`), **Abdest imkânı var** (`full` veya `sink_only`)
- **Kadınlar için uygun** (`separate` veya `shared`)
- Yalnızca doğrulanmışlar
- Kapanmış yerleri göster
- Filtre durumu URL query parametresinde tutulur (paylaşılabilir olsun diye) ve cihazda hatırlanır.

### 8.4 Mekân kartı (alt çekmece / detay sayfası)
Kartın en üstünde kullanıcıyı sürprizden kurtaracak **rozet satırı** yer alır:
`[Kategori] [Açık – 22:00'ye kadar] [Abdesthane ✓] [Kadınlar bölümü ✓] [~15 kişi]`

Ardından sırasıyla:
1. Ad, adres, mesafe
2. Durum: "✅ Doğrulandı · 12 gün önce" veya "⚠️ Doğrulanmamış" / "Kapanmış olabilir"
3. Fotoğraf galerisi (kaydırmalı)
4. **Giriş tarifi** (kullanıcının dilinde, yoksa mevcut dilde + "çeviri yok" notu)
5. Saatler (bugün vurgulanmış)
6. Puanlar (3 ölçüt, yıldız + sayı)
7. Butonlar: **Yol tarifi** (cihaza göre Apple Maps / Google Maps / OSM'ye derin bağlantı), **Paylaş** (Web Share API), **Hâlâ uygun ✅ / Artık değil ❌**, **Puan ver**, **Fotoğraf ekle**, **Düzenle**, **Bildir**
8. Alt bilgi: "Ekleyen: Gönüllü · Son güncelleme: …"

### 8.5 Yer ekleme sihirbazı (en fazla 4 adım, mobilde tek elle kullanılabilir)
1. **Konum:** Harita kullanıcının konumunda açılır, iğne sürüklenir. Mükerrer kontrolü (6.1) burada yapılır.
2. **Temel bilgiler:** Ad, kategori (büyük simgeli kartlar), "özel ev değildir" onayı.
3. **Olanaklar:** Abdest, kadınlar bölümü, kapasite (büyük seçim butonları; "Bilmiyorum" her zaman seçenek), saatler (7/24 / gün gün / bilmiyorum).
4. **Tarif ve fotoğraf (isteğe bağlı):** Giriş tarifi, fotoğraf (Faz 4). "Kaydet" → teşekkür ekranı: "Allah razı olsun! Yer haritada şimdiden 'doğrulanmamış' olarak görünüyor. Başkaları onayladıkça doğrulanacak." (Bildirim olmadığı için "haber vereceğiz" sözü verilmez; karar: 30 Kasım 2026.)
- Taslak her adımda IndexedDB'ye kaydedilir. Bağlantı koparsa veri kaybolmaz ve çevrimiçi olunca gönderilir (Bölüm 10).

### 8.6 Profil
- Katkılarım (eklediğim yerler, fotoğraflarım ve durumları), toplam katkı sayısı. **Genel sıralama veya lider tablosu yoktur** (riya hissi uyandırmamak için).
- Ayarlar: görünen ad, dil, vakit hesaplama yöntemi, tema (açık/koyu/sistem).
- **Hesabımı sil:** Kişisel veri silinir. Eklenen yerler kalır ama "Gönüllü" olarak anonimleşir.
- **Verilerimi indir:** JSON dışa aktarma (GDPR veri taşınabilirliği).

### 8.7 Moderasyon paneli
- Sekmeli kuyruklar. Her öğe için tek tıkla Onayla / Reddet (+ sebep) seçenekleri.
- Moderatör tüm öğeleri görür (bölgeye sınırlanmışsa yalnızca o bölgedekileri, bkz. 3).
- Her moderasyon eylemi bir `moderation_log` tablosuna yazılır (kim, ne, ne zaman).
- Mobilde de kullanılabilir olmalıdır (gönüllüler telefonla moderasyon yapacak).

---

## 9. Namaz vakitleri

### 9.1 Hesaplama
- `adhan` kütüphanesi ile **tamamen cihazda** hesaplanır. Konum yoksa son seçilen şehir veya Strasbourg kullanılır.
- Ayarlardan seçilebilir yöntemler:
  - **UOIF (Fecr ve Yatsı 12°)**: Fransa için **varsayılan** (karar: 30 Kasım 2026, bkz. 16.4)
  - **Grande Mosquée de Paris (18° / 17°)**
  - **Diyanet (Türkiye)**
  - **Muslim World League**
  - **Özel açı** (ileri düzey)
- İkindi hesabı: Şâfiî/Mâlikî/Hanbelî (standart) veya Hanefî. Varsayılan standart, ayarlardan değiştirilebilir.
- **Yüksek enlem kuralı:** Strasbourg (48,6° K) yazın Yatsı ve Sabah sorunları yaşar. Varsayılan **şafak açısı (twilight angle)** kuralıdır; ayarlardan değiştirilebilir ("otomatik" = `HighLatitudeRule.recommended`, gecenin yarısı, gecenin yedide biri).
  - Neden `recommended` değil (Faz 5): Strasbourg için "gecenin yedide biri"ni seçer ve Haziran'da UOIF yatsısını gerçek 12° vaktinden **27 dakika önce** (22:42 yerine 23:09) gösterir. Şafak açısı, güneşin o açıya ulaştığı günlerde gerçek vakti verir ve referansla (aladhan.com, UOIF) birebir uyar. Testlerde belgelenmiştir.
- Bildirim ve ezan sesi **yoktur** (MVP kapsam dışı).

### 9.2 Gösterim
- Ana ekran şeridi: sonraki vakit + geri sayım.
- Ayarlar ve seçilen konum (şehir listesi veya cihaz konumu, ~100 m yuvarlanmış) **yalnızca cihazda** (localStorage) tutulur, sunucuya gönderilmez. Profil sayfasında ayrı bir vakit ayarı yoktur; tek yer vakitler sayfasıdır.
- Vakitler sayfası: bugünün 6 vakti (İmsak/Sabah, Güneş, Öğle, İkindi, Akşam, Yatsı), Hicri tarih, **kıble yönü** (pusula + harita üzerinde çizgi). Pusula `DeviceOrientationEvent` ile çalışır; iOS'ta izin istenir.
- Uyarı metni: "Vakitler hesaplamadır; yerel caminizin takvimi farklı olabilir."

### 9.3 "Vakit çıkmadan ulaşılabilir" filtresi
- Bkz. 8.3. Mevcut vakit bitimine 10 dakikadan az kaldıysa filtre otomatik önerilir.

### 9.4 Adres arama ve ters coğrafi kodlama
- Arama ve koordinattan adres bulma için **Nominatim** (OSM) veya **Photon** kullanılır. Kullanım kurallarına uyulur: saniyede en fazla 1 istek, anlamlı `User-Agent` / `Referer`, sonuçların önbelleğe alınması.
- Bu servise yalnızca arama metni veya kullanıcının **eklediği yerin** koordinatı gönderilir. Kullanıcının kendi konumu gönderilmez.

---

## 10. PWA ve çevrimdışı

- `manifest.webmanifest`: ad, kısa ad, simgeler (192/512/maskable), `display: standalone`, tema rengi, dil başına `start_url`.
- Ana ekrana ekleme daveti: 2. ziyaretten sonra, kapatılabilir ve rahatsız etmeyen bir şerit olarak gösterilir. iOS için "Paylaş → Ana Ekrana Ekle" talimatı verilir.
- **Service worker (Serwist):**
  - Uygulama kabuğu (HTML/JS/CSS/fontlar): önbellek öncelikli.
  - Mekân verileri (`places_in_bbox`, `place_detail`): ağ öncelikli, başarısız olursa önbellekten.
  - Fotoğraflar: önbellek öncelikli, en fazla 200 görsel / 50 MB.
  - Harita karoları: görüntülenen karolar önbelleğe alınır (en fazla ~2.000 karo). Çevrimdışıyken harita kısmen boş görünebilir, **liste görünümü her zaman çalışır**.
- **IndexedDB:** Son görüntülenen bölgedeki mekânlar (son 3 bölge), favoriler ve bekleyen gönderimler (yeni yer, doğrulama, puan) tutulur. Bekleyen gönderimler çevrimiçi olunca sırayla gönderilir; Background Sync desteklenmiyorsa uygulama açılışında denenir.
- Çevrimdışıyken üstte "Çevrimdışı – kayıtlı veriler gösteriliyor (son güncelleme: …)" şeridi görünür.
- Namaz vakitleri zaten cihazda hesaplandığı için çevrimdışı tam çalışır.

**Uygulama notları (Faz 6):**
- Service worker, `next build` sonrası Serwist CLI ile üretilir (`serwist.config.mjs`); Turbopack ve statik dışa aktarımla en sağlam yol budur.
- **Mekân verileri** service worker önbelleğinde değil, **IndexedDB**'de tutulur: Supabase RPC çağrıları POST isteğidir ve tarayıcı önbelleği POST saklayamaz. Son 3 harita alanı ve en son açılan 100 mekân kartı saklanır; çevrimdışıyken ekrandaki filtreler bu verilere cihazda uygulanır.
- Önbellekte olmayan sayfalar çevrimdışıyken `404.html` ile açılır; bu sayfa mekân adreslerini IndexedDB'deki veriden çizer.
- Bekleyen gönderimler (yeni yer, doğrulama, puan) uygulama açılınca ve bağlantı gelince sırayla gönderilir. **Background Sync kullanılmaz**: service worker giriş oturumuna erişemez. Sunucunun reddettiği bir gönderim (ör. günlük sınır) kuyruktan çıkarılır ve kullanıcıya gösterilir.
- Çevrimdışı eklenen yerin **fotoğrafları kuyruğa alınmaz** (dosyalar); kullanıcıya sonra eklemesi söylenir.
- "Favoriler" SPEC'in başka bir yerinde tanımlı olmadığı için yapılmadı; istenirse ayrı bir özellik olarak eklenir.
- Simgeler `scripts/gen-icons.mjs` ile üretilir (beyaz harita iğnesi + su damlası: sebil = çeşme). Her dil için ayrı manifest vardır (`start_url` = `/{dil}`).

---

## 11. Çok dillilik

- Diller: **fr** (varsayılan), **tr**, **en**. Dil seçimi tarayıcı diline göre otomatik yapılır ve elle değiştirilebilir (çerez/yerel depolama).
- Tüm arayüz metinleri `messages/{fr,tr,en}.json` dosyalarında tutulur. **Kodda sabit metin olmaz.** Lint kuralı veya test ile kontrol edilir.
- Kategori ve enum adları çeviri dosyalarından gelir.
- Kullanıcı içeriği (ad, tarif) çevrilmez. Tarif alanı çok dillidir ve ekleyen kişi birden fazla dilde yazabilir.
- CSS'de `margin-left` yerine `ms-*`/`me-*` gibi **mantıksal özellikler** kullanılır (ileride Arapça RTL için hazırlık).
- Tarih ve saatler `Intl` ile yerel biçimde gösterilir (FR/TR: 24 saat).

---

## 12. Gizlilik, güvenlik, GDPR

- **Hukuki dayanak:** Dinî inanç GDPR madde 9'da özel nitelikli veri sayılır. Uygulamayı kullanmak bu bilgiyi dolaylı olarak açığa vurabilir. Bu yüzden:
  - Hesap için yalnızca e-posta (veya Google/Apple kimliği) ve isteğe bağlı görünen ad toplanır.
  - Konum **sunucuda saklanmaz**, loglanmaz, üçüncü taraflara gönderilmez.
  - Analitik, reklam ve takip araçları bulunmaz. Yalnızca zorunlu çerezler (oturum, dil) kullanılır. Bu nedenle çerez onay bandına gerek kalmaz, ama gizlilik sayfasında açıklanır.
- Veriler AB'de (Supabase Frankfurt) tutulur.
- Hesap silme ve veri indirme özellikleri sunulur (8.6).
- Fotoğraflardan EXIF silinir (Bölüm 7).
- Güvenlik başlıkları: CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (konum yalnızca kendi alan adı için).
- Yalnızca servis anahtarı gerektiren işler (ör. fotoğrafı `public` klasörüne taşıma) Supabase **Edge Function** içinde, rol kontrolüyle yapılır. Hız sınırları da istemcide değil, veritabanında (RLS / trigger / RPC) uygulanır, çünkü istemci kodu atlatılabilir.
- Güvenlik başlıkları Cloudflare Pages `_headers` dosyasıyla verilir.
- Gizlilik politikası metni Claude Code tarafından yazıldı ve 2 Aralık 2026'da kodun davranışıyla karşılaştırılıp düzeltildi. Proje sahibinin kararıyla hukukçu incelemesi olmadan yayınlanır; "taslak" notu kaldırıldı. Metin hukuki onay almış sayılmaz. Veri akışı değişirse metin de güncellenir.

---

## 13. Tasarım yönergeleri

- **Sakin, güven veren, sade.** Klişe süslemelerden (yeşil-altın cami silueti, hilal deseni) kaçınılır. Modern ve temiz bir harita uygulaması hissi verilir.
- Renk: tek vurgu rengi (ör. derin yeşil-mavi `#0F766E` civarı), nötr griler. Durum renkleri: doğrulandı = yeşil, doğrulanmamış = gri, kapanmış olabilir = turuncu.
- Yazı tipi: **Inter** veya sistem yazı tipi (Türkçe ve Fransızca karakterleri tam desteklemeli; `ş ğ ı İ é è ç œ`).
- Logo yazısı ("Sabil"): **Readex Pro** 600, Kufi geleneğinden geometrik bir yazı tipi (karar: 1 Aralık 2026). Yalnızca logo için ve tek ağırlıkta yüklenir (`next/font`, kendi sunucumuzdan). Sekme simgeleri (`icon.svg`, `favicon.ico`, `apple-icon.png`) `scripts/gen-icons.mjs` ile üretilir.
- Dokunma hedefleri ≥ 44×44 px. Tek elle kullanım için önemli butonlar ekranın alt yarısında olur.
- Açık/koyu tema.
- Erişilebilirlik: WCAG 2.2 AA kontrast, ekran okuyucu etiketleri, klavye ile tam kullanım (masaüstü), harita iğneleri için liste alternatifi.
- Boş durumlar ve hatalar dostça yazılır. Ör. yakında yer yoksa: "Yakında kayıtlı yer yok. Bildiğin bir yer var mı? Ekle, başkalarına da faydası olsun."
- Performans hedefleri (mobil Lighthouse; karar: 1 Aralık 2026):
  - **İçerik sayfaları** (Hakkında, Kurallar, Gizlilik, mekân, namaz vakitleri): Performans ≥ 85.
  - **Haritalı sayfalar** (ana ekran `/{locale}`, şehir sayfası): Performans ≥ 60 ve LCP < 2,5 s. Haritanın kendisi (MapLibre, WebGL) yükleme sırasında ana iş parçacığını kaçınılmaz olarak meşgul ediyor; haritayı dokunana kadar açmamak ekranı bozacağı için bu sayfaların hedefi ayrı tutulur.
  - Tüm sayfalar: Erişilebilirlik ≥ 95, PWA kriterleri tam.
  - Uygulama notu: Harita ekranı statik bir iskeletle (`HomeShell`) açılır, MapLibre ilk çizimden sonra yüklenir, harita telif satırı haritadan bağımsız çizilir (ilk çizimde görünür). Canlı ölçüm (1 Aralık 2026): Gizlilik 100, Hakkında 90; harita ekranı 44 → 60 (LCP 7,3 s → 1,8–2,0 s); şehir sayfası 69 (LCP 1,1 s); namaz vakitleri 60 (LCP 4,4 s). Sonra küçük haritalar (kıble, şehir) `LazyMount` ile ekrana girince yüklenir; yerel ölçüm: namaz vakitleri 43 → 97, şehir 70. Erişilebilirlik ve SEO 100. "En iyi uygulamalar" puanını (77) Cloudflare'in eklediği bot tespit betiği düşürüyor (Cloudflare → Security → Bots).

---

## 14. Geliştirme fazları (Claude Code bu sırayla ilerler)

Her faz sonunda: testler geçer, `README.md` güncellenir, proje sahibine **"Nasıl test ederim?"** adımları yazılır ve onay beklenir.

**Faz 0 – Kurulum**
- Next.js + TS + Tailwind + shadcn/ui + next-intl iskeleti, ESLint/Prettier, Vitest, Playwright.
- Supabase CLI ile yerel geliştirme ortamı (`supabase start`), `.env.example`.
- GitHub Actions: lint + tip kontrolü + test.
- ✅ Kabul: `pnpm dev` ile 3 dilde "Merhaba" sayfası açılır, CI yeşil.

**Faz 1 – Harita ve okuma**
- Bölüm 5 şeması (tüm tablolar, enum'lar, RLS, okuma RPC'leri) + **Strasbourg için 15–20 sahte (seed) yer**. Seed yerleri uydurmadır ve adlarında "(démo)" geçer. Yazma kurallarıyla ilgili RPC'ler (`confirm_place`, `recompute_trust_levels`, `mark_stale_places`) Faz 3'te gelir.
- Harita, kümeleme, iğneler, alt çekmece listesi, mekân kartı, detay sayfası (SSG + 404 geri dönüşü), filtreler (vakit filtresi hariç).
- ✅ Kabul: Telefonda harita açılır, yer seçilir, kart görünür, filtreler çalışır.

**Faz 2 – Giriş ve yer ekleme**
- Sihirli bağlantı (e-postada bağlantı + 6 haneli kod) + Google girişi, profil oluşturma, ekleme sihirbazı, mükerrer kontrolü, hız sınırları.
- **Apple girişi Faz 9'a ertelendi** (karar: 30 Kasım 2026). Apple Developer üyeliği yıllık 99 $ ve zaten mağaza sürümü için gerekecek. Kod Apple'a hazır tutulur.
- Fotoğraf ekleme adımı Faz 4'te sihirbaza eklenir.
- Ana ekrandaki arama kutusu ve "+ Yer ekle" butonu (8.2), adres önerisi (9.4).
- ✅ Kabul: Yeni üye yer ekler, yer "doğrulanmamış" olarak hemen görünür.

**Faz 3 – Doğrulama, puan, düzenleme, şikayet**
- Bölüm 6'nın tamamı (pg_cron işleri dahil), revizyon geçmişi, güvenilir üye hesabı.
- Profilde **Hesabımı sil** ve **Verilerimi indir** (8.6, GDPR). Eklenen yerler kalır, "Gönüllü" olarak anonimleşir.
- ✅ Kabul: 3 farklı test kullanıcısı doğrulayınca yer "doğrulandı" olur. 2 "artık değil" bildirimi gelince "kapanmış olabilir" olur. Bu senaryolar Playwright ile otomatik test edilir.

**Faz 4 – Fotoğraflar ve moderasyon paneli**
- İstemci tarafı küçültme + EXIF silme (testli), pending/public akışı, moderatör bölgeleri, moderasyon paneli, moderasyon logu.
- ✅ Kabul: Fotoğraf onaylanmadan görünmez. Yüklenen dosyada GPS verisi olmadığı test ile kanıtlanır.

**Faz 5 – Namaz vakitleri**
- Bölüm 9: vakitler sayfası, şerit, yöntem ayarları, kıble, "vakit çıkmadan ulaşılabilir" filtresi.
- ✅ Kabul: Strasbourg için hesaplanan vakitler seçilen yöntemle tutarlı çıkar (birim testleri; referans değerler bilinen bir kaynaktan alınır).

**Faz 6 – PWA ve çevrimdışı**
- Bölüm 10.
- ✅ Kabul: Uçak modunda son bakılan bölgenin listesi ve kartları açılır. Çevrimdışı eklenen yer, bağlantı gelince gönderilir.

**Faz 7 – SEO, statik sayfalar, yayın**
- Şehir sayfaları, sitemap, JSON-LD, hreflang, Hakkında (ismin anlamı ve hadis, bkz. 1.2.1) / Kurallar / Gizlilik sayfaları, `_headers` ile güvenlik başlıkları, Lighthouse hedefleri.
- Supabase üretim projesi (Frankfurt), Brevo SMTP bağlantısı, Cloudflare Pages yayını + proje sahibinin alan adı, gece derlemesi iş akışı, 404 geri dönüşü (bkz. 2.1). Faz 1'den kalan iş: 404 geri dönüşünde mekân yüklenirken kısa süre görünen "sayfa bulunamadı" yazısı giderilecek.
- Admin ekranı: moderatör atama ve moderatör bölgesi tanımlama (Faz 4'ten ertelendi).
- Proje sahibine adım adım kurulum rehberi (`docs/DEPLOY.md`): Supabase, Brevo ve Cloudflare hesaplarında nereye tıklanacağı ve hangi anahtarın nereye yapıştırılacağı.
- ✅ Kabul: Canlı adreste çalışır, Lighthouse hedefleri (Bölüm 13, içerik sayfaları ve harita ekranı ayrı) tutar. Yeni eklenen bir mekânın bağlantısı gece derlemesinden önce de açılır.

**Uygulama notları (Faz 7):**
- Alan adı tek ortam değişkeninde: `NEXT_PUBLIC_SITE_URL` (varsayılan `https://sabil.miraczor.dev`). İletişim adresi: `NEXT_PUBLIC_CONTACT_EMAIL` (varsayılan `contact@miraczor.dev`, karar: 1 Aralık 2026). Gizlilik sayfasında veri sorumlusu olarak proje sahibinin adı yazar.
- Uzun sayfa metinleri `messages/*.json` içinde; boş satır paragraf, `- ` ile başlayan satırlar madde listesi olur.
- Şehir sayfaları `places.city` alanından otomatik üretilir (kapalı ve gizli yerler hariç). Pilot şehir Strasbourg'un sayfası veri olmasa da vardır. Şehir sayfasının bağlantısı mekân sayfasında yalnızca o şehrin sayfası derlemede varsa gösterilir (derleme `/city-pages.json` listesini üretir, mekân sayfası onu okur).
- ~~JSON-LD~~ (Faz 8'de kaldırıldı, bkz. 2.1). Open Graph görseli tek ve dilden bağımsızdır (`public/og.png`, `scripts/gen-icons.mjs` üretir).
- Güvenlik başlıkları `scripts/gen-headers.mjs` ile derlemede `out/_headers` dosyasına yazılır (izinli adresler ortam değişkenlerinden gelir). Statik dışa aktarım nonce kullanamadığı için CSP'de `script-src 'unsafe-inline'` vardır. Yerel sunucu (`scripts/serve-out.mjs`) aynı başlıkları uygular, böylece uçtan uca testler gerçek CSP altında çalışır.
- 404 geri dönüşündeki "sayfa bulunamadı" yanıp sönmesi: `404.html` ilk boyamadan önce küçük bir satır içi betikle adresin mekân adresi olup olmadığına bakar ve öyleyse yazıyı gizler.
- Gece derlemesi: GitHub Actions cron UTC çalıştığı için 01:00 ve 02:00 UTC'de iki iş tanımlıdır; yalnızca Paris saatiyle 03:xx'e denk gelen Cloudflare deploy hook'unu tetikler.

**Faz 8 – Gerçek veri (Strasbourg)**
- (Açık karar 16.2'ye bağlı) OpenStreetMap'ten ibadet yerlerini (önce Strasbourg, sonra anakara Fransa'nın tamamı) (`amenity=place_of_worship` + `religion=muslim`) Overpass API ile çeken bir **içe aktarma betiği** (`scripts/import-osm.ts`). İçe aktarılan yerler `unverified` durumunda ve `source = 'osm'` etiketiyle gelir.
- Saha ekibi için toplu ekleme kolaylığı: CSV'den içe aktarma (yalnızca admin).

**Uygulama notları (Faz 8):**
- `places` tablosuna `source` (`community` / `osm` / `csv`) ve `osm_ref` (ör. `node/123`, tekil) alanları eklenir. İçe aktarılan yerlerin `created_by` alanı boştur; revizyon geçmişinde `source = 'import'` yazar. Günlük ekleme sınırı içe aktarmaya uygulanmaz.
- `scripts/import-osm.ts` veritabanına doğrudan yazmaz: Overpass'tan bir belediyenin (`--city`, varsayılan Strasbourg) yerlerini çeker ve admin CSV biçiminde bir dosya üretir. Dosya `/admin` ekranından yüklenir; böylece servis anahtarı gerekmez ve yükleme öncesi önizleme yapılır.
- CSV içe aktarma yalnızca admin içindir (`admin_import_places` RPC'si). Önce deneme çalıştırması her satır için sonucu gösterir (eklenecek / zaten var / olası mükerrer / hatalı), admin onaylayınca yazılır. Aynı kategoride 50 m içinde bir yer varsa satır "olası mükerrer" sayılır ve atlanır. Bir seferde en çok 500 satır.
- CSV sütunları: `name, category, lat, lng, address, city, country_code, wudu, women_section, capacity, notes, osm_ref`. Ayraç virgül veya noktalı virgül olabilir (Excel'in Fransızca sürümü `;` kullanır).
- Ülke içe aktarması: `pnpm import:osm:france` anakara Fransa'yı (Korsika dahil, kutu `41.3,-5.2,51.1,9.6`) 3×3 parçada sorgular. Her yerin belediyesi Overpass'ta `is_in` ile bulunur ve `city` alanına yazılır (OSM'de adresi olmasa da). Çıktı en çok 500 satırlık dosyalara bölünür (`osm-fr-1.csv`…), şehre göre sıralıdır. Denizaşırı bölgeler (Réunion, Mayotte, Antiller, Guyane…) şimdilik alınmaz: saat dilimleri ve vakit hesaplama yöntemleri ayrıca karara bağlanacak.
- Karttan moderasyon (karar: 2 Aralık 2026): moderatör ve admin, mekân kartının altında **Doğrula / Kalıcı olarak kapandı / Gizle** butonlarını görür (gizli yerde **Gizliliği kaldır**). Panel kuyrukları doğrulanmış yerleri listelemediği için yerlere ulaşmanın yolu budur. Moderatörler gizli yerlerin kartını açabilir (`place_detail`), ziyaretçiler ve üyeler açamaz. Kalıcı silme arayüzde yoktur; gizlemek geri alınabilir ve gizli bir OSM yeri yeniden içe aktarılmaz.
- Fotoğraf ve açılış saati dış kaynaklardan otomatik alınmaz (karar: 1 Aralık 2026). Google verisi kullanım koşulları ve ODbL nedeniyle kullanılamaz. Strasbourg'daki OSM kayıtlarında `opening_hours` yok. Wikipedia'daki tek fotoğraf (Grande Mosquée, CC BY-SA 3.0) yazar/lisans gösterimi gerektirir; fotoğraflarda bu alanlar olmadığı için alınmadı. Fotoğrafları ve saatleri topluluk ve saha ekibi ekler. Başka şehirlerde çok sayıda özgür lisanslı fotoğraf çıkarsa fotoğraflara atıf alanı (yazar, lisans, kaynak) eklenmesi yeniden değerlendirilir.

**Faz 9 – Mağaza uygulamaları (sonra)**
- Capacitor ile iOS/Android sarmalayıcı, yerel konum izni, mağaza görselleri.
- Apple ile giriş (Faz 2'den ertelendi; Apple Developer üyeliği gerekir).

---

## 15. Kapsam dışı (v1'de yok)

- Bildirimler / ezan sesi
- Cuma namazı bilgisi (v2 adayı)
- Yoğunluk bilgisi
- Cemaatle namaz için buluşma / sosyal özellikler
- Yorum yazma (yalnızca puan var; metin yorumları moderasyon yükünü artırır)
- Arapça ve diğer diller (yapı hazır, çeviri sonra)
- Rota hesaplama (harici harita uygulamasına yönlendirilir)
- Bağış sayfası entegrasyonu (yalnızca Hakkında sayfasında dış bağlantı olabilir)

---

## 16. Açık kararlar (proje sahibi karar verecek)

1. **Alan adı ve marka kontrolü.** İsim **Sabil** olarak kararlaştırıldı. ~~Alan adı~~ → ilk yayın **`sabil.miraczor.dev`** (proje sahibinin mevcut alan adının alt alanı); proje büyüyünce **`sabil.app`** alınıp taşınacaktı (karar: 30 Kasım 2026), ancak bu alan adı başkası tarafından kullanılıyor (2 Aralık 2026). Taşımayı kolaylaştırmak için alan adı kodda tek bir ortam değişkeninde tutulur. Marka araştırması yapıldı (2 Aralık 2026, TMview): "SABIL" kelime markası INPI'de tescilli (no. 5285786; sınıflar 9, 16, 28, 35, 38, 41, 42). **Açık karar:** ismin korunup korunmayacağı.
2. ~~**Veri lisansı**~~ → OSM verisi içe aktarılır, yer veritabanı **ODbL** ile açık lisanslanır (karar: 1 Aralık 2026). Haritada ve Hakkında sayfasında "© OpenStreetMap katkıcıları" yazar, OSM'den gelen yerin kartında kaynak bağlantısı görünür. Üyelerin eklediği bilgiler de ODbL kapsamındadır (Kurallar sayfasında yazar). Veritabanının bir kopyası iletişim adresinden istenebilir; ileride indirilebilir bir döküm eklenebilir.
3. ~~**Kod lisansı**~~ → **AGPL-3.0** (türevler de açık kalır; karar: 30 Kasım 2026).
4. ~~**Fransa için varsayılan vakit hesaplama yöntemi**~~ → **UOIF 12°** (karar: 30 Kasım 2026). Yerel camilerle konuşulunca gerekirse `DEFAULT_PRAYER_SETTINGS` tek satırla değiştirilir.
5. **Dernek yapısı** (Alsace-Moselle yerel hukuku). ~~Veri sorumlusu~~ → şimdilik **proje sahibi (kişi olarak)**; ileride bir dernek kurulursa gizlilik politikasında dernekle değiştirilecek (karar: 30 Kasım 2026).
6. **MAWAQIT ile iş birliği:** Camiler için onların verisine bağlantı veya yönlendirme yapılıp yapılmayacağı.
7. **E-posta servisi ve tıklama takibi.** Brevo, giriş e-postalarındaki bağlantıları kendi takip sunucusundan (`sendibt…`) geçiriyor; ücretsiz hesapta kapatma ayarı yok. Bu, 1.3'teki "takip yok" ilkesiyle çelişiyor ve e-postaların spam'e düşme ihtimalini artırıyor. 6 haneli kod takipten geçmiyor. **Karar (1 Aralık 2026):** Pilotta şimdilik Brevo ile devam; yayını duyurmadan önce takipsiz bir SMTP servisine (ör. Resend) geçiş veya Brevo destek talebi yeniden değerlendirilecek. **Güncelleme (2 Aralık 2026):** Brevo kalıyor; 1.3'e istisna yazıldı ve gizlilik sayfasında açıklandı.
