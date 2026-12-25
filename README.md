# KAAN uçuş simülatörü

Tarayıcıda çalışan 3B KAAN savaş uçağı uçuş simülatörü. Uçuş, gerçek kıyı ve yükseklik verisiyle kurulan İstanbul Boğazı üstünde ya da Ankara çevresinde başlar. Uçağı dışarıdan izleyebilir ya da kendin uçurabilirsin.

## Özellikler

- **İki grafik motoru:** Varsayılan motor WebGPU'dur. Tarayıcı desteklemiyorsa simülatör kendiliğinden klasik WebGL sürümüne geçer.
- **İki başlangıç şehri:** İstanbul (Boğaz) ve Ankara (Mürted). Ankara arazisi gerçek harita değildir, bölgeye benzetilmiştir.
- **Başlangıç durumları:** Havada, pistte kalkış, son yaklaşma ve 11 km'de Mach 1,8 denemesi.
- **Uçak sistemleri:** Açılıp kapanan iniş takımı, kanopi ve silah kapakları.
- **Mühimmat:** Gövde içi yuvalara ve kanat altı pilonlara Gökdoğan, Bozdoğan, SOM-J ve TEBER-82 yüklenebilir.
- **Boyalar:** Varsayılan boyasız P1, Türk Hava Kuvvetleri ve başka ülkelerin boyaları. Desen, renk, amblem ve kuyruk yazısı seçilerek kişisel kamuflaj da yapılabilir.
- **Hava ve ışık:** Kış ikindisi, açık öğle, gün batımı ve mehtaplı gece.
- **Kameralar:** Sinema, takip, yandan, önden, alttan, üstten ve yanından geçiş.
- **Sıfırlama:** "Her şeyi sıfırla" düğmesi bütün ayarları ilk hâline döndürür ve kişisel kamuflajı siler.
- **Telefon desteği:** Dokunmatik kumanda kolu ve gaz.

## Çalıştırma

Derleme adımı ya da kurulacak paket yoktur. Harita dosyaları okunabilsin diye sayfanın bir yerel sunucudan açılması gerekir; `index.html` dosyasına çift tıklamak yetmez.

```bash
git clone https://github.com/echorulez/kaan.git
cd kaan
python3 -m http.server 8000
```

Ardından tarayıcıda <http://localhost:8000> adresini aç. Three.js ve yazı tipi internetten yüklendiği için bağlantı gerekir.

Klasik WebGL sürümü ayarlardaki "Grafik motoru" bölümünden seçilebilir.

## Klavye

| Tuş | İşlev |
| --- | --- |
| Ok tuşları | Yatış ve yunuslama |
| W / S | Gaz artır / azalt |
| A / D | İstikamet |
| G | Tekerlek |
| K | Kanopi |
| B | Silah kapağı |
| Boşluk | Ateş |
| C | Kamera değiştir |
| O | İzle |
| H | Arayüzü gizle |

Görüntüyü sürükleyerek uçağın çevresinde dönebilir, fare tekerleğiyle ya da iki parmakla yaklaşabilirsin.

## Dosya yapısı

| Yol | İçerik |
| --- | --- |
| `index.html` | Sayfa, arayüz ve motor seçimi |
| `css/style.css` | Arayüz stilleri |
| `js/main.js` | Uçuş modeli, kameralar, kumandalar ve arayüz |
| `js/aircraft.js` | Uçak modeli |
| `js/livery.js` | Boya, desen, amblem ve panel çizgileri |
| `js/world.js` | Gökyüzü, arazi, meydan, bulutlar ve izler |
| `js/city.js` | İstanbul: kıyı, binalar ve yükseklik |
| `js/gpu.js` | WebGPU çizici, gölgelendiriciler ve hacimli bulutlar |
| `data/` | İstanbul harita verisi (PNG içine kodlanmış) |

## Veri kaynakları

- Kıyı, göller ve binalar: © [OpenStreetMap](https://www.openstreetmap.org/copyright) katkıcıları (ODbL).
- Yükseklik: Copernicus DEM GLO-30, © DLR e.V. 2010–2014 ve © Airbus Defence and Space GmbH 2014–2018, AB ve ESA'nın COPERNICUS programı kapsamında.
- Yerleşim yoğunluğu: İBB Açık Veri Portalı durak konumları.

Bu verilerden türetilen `data/` içindeki harita dosyaları [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) ile sunulur.

3B çizim için [Three.js](https://threejs.org) kullanılır.
