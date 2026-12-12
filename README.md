# Para İmparatorluğu Online

Dört oyunculu, gerçek zamanlı ekonomi strateji oyununun ilk çalışan sunucu iskeleti.

## Gereksinimler
- Node.js 20+
- PostgreSQL

## Yerelde çalıştırma
1. PostgreSQL veritabanı oluştur.
2. `.env.example` dosyasını `.env` olarak kopyala ve `DATABASE_URL` değerini doldur.
3. `npm install`
4. `npm start`
5. `http://localhost:3000` adresini aç.

## Render üzerinde yayınlama
1. Bu klasörü GitHub deposuna yükle.
2. Render'da **New > Blueprint** ile depoyu seç; `render.yaml` servisi tanımlar.
3. Render servisine `DATABASE_URL` ortam değişkenini bağlı PostgreSQL veritabanının bağlantı adresi olarak gir.
4. Deploy tamamlanınca Render URL'sini arkadaşlarınla paylaş.

## İlk sürüm kapsamı
- 4 kişilik oda ve 6 karakterli oda kodu
- Lobi ve oyun başlatma
- 5 yatırım seçeneği
- Kararların tüm oyuncular seçene kadar gizli tutulması
- Tur sonuçlarının sunucu tarafında hesaplanması
- PostgreSQL üzerinde oyun durumunun saklanması

## Bilinen ilk sürüm sınırları
- Yeniden bağlanma için oyuncu oturumu şu an socket bağlantı kimliğine dayanıyor; tarayıcı yenilenirse eski oyuncu kimliği geri alınamaz. Üretim yayını öncesi kalıcı oyuncu token'ı eklenmelidir.
- Oda sahibi/host yetkisi ve kötüye kullanım önlemleri ilk sürümde temel seviyededir.
- Yatırım modeli prototip amaçlıdır; denge ve ekonomi kuralları sonraki aşamada genişletilmelidir.
- Üretim için HTTPS, rate limiting, kimlik doğrulama, sunucu logları ve veritabanı yedekleme eklenmelidir.
