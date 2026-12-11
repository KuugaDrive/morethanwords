import html
import json
import re
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from typing import Any

import httpx
import redis.asyncio as redis
from redis.exceptions import RedisError

from app.config import settings

WIB = timezone(timedelta(hours=7))


class _SafeHTMLTextExtractor(HTMLParser):
    """Mengubah HTML dasar dari API menjadi teks polos bersih tanpa tag (anti-XSS)."""

    BLOCK_TAGS = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6"}
    SKIP_TAGS = {"script", "style"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._chunks: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag_lower = tag.lower()
        if tag_lower in self.SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth > 0:
            return
        if tag_lower == "li":
            self._chunks.append("\n• ")
        elif tag_lower == "br":
            self._chunks.append("\n")

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()
        if tag_lower in self.SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
            return
        if self._skip_depth > 0:
            return
        if tag_lower in self.BLOCK_TAGS:
            self._chunks.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0 and data:
            self._chunks.append(data)

    def get_text(self) -> str:
        joined = html.unescape("".join(self._chunks))
        lines = [re.sub(r"[ \t]+", " ", line).strip() for line in joined.splitlines()]
        cleaned_lines = [line for line in lines if line]
        return "\n".join(cleaned_lines)


def clean_html_to_text(raw_html: Any) -> str:
    """Membersihkan tag HTML menjadi teks polos yang aman ditampilkan."""
    if not raw_html or not isinstance(raw_html, str):
        return ""
    parser = _SafeHTMLTextExtractor()
    parser.feed(raw_html)
    parser.close()
    return parser.get_text()


class MagmaAPIClient:
    TOKEN_KEY = "magma:auth:bearer_token"
    LOGIN_COOLDOWN_KEY = "magma:auth:login_cooldown"
    LOGIN_COOLDOWN_SECONDS = 3600  # Aturan lomba: maks. 1x login sukses per jam
    EARTHQUAKE_CACHE_PREFIX = "magma:data:eq:"
    MAX_LIVE_PAGES = 2  # Batas maksimal 2 halaman agar hemat kuota 60 req/menit

    def __init__(self) -> None:
        self._redis = redis.from_url(settings.valkey_url, decode_responses=True)

    @staticmethod
    def _now_wib() -> datetime:
        return datetime.now(WIB)

    @classmethod
    def _now_wib_iso(cls) -> str:
        return cls._now_wib().isoformat(timespec="seconds")

    @staticmethod
    def _normalized_base_url() -> str:
        base = settings.magma_api_base_url.strip().rstrip("/")
        if base.endswith("/api"):
            base = base[:-4]
        return base

    async def ping_cache(self) -> bool:
        try:
            return bool(await self._redis.ping())
        except RedisError:
            return False

    @staticmethod
    def _parse_token_ttl(payload: dict[str, Any]) -> int:
        """Menghitung TTL token dari expired_at atau days_remaining dengan margin aman."""
        expired_at = payload.get("expired_at")
        if isinstance(expired_at, str) and expired_at.strip():
            try:
                exp_dt = datetime.strptime(
                    expired_at.strip(), "%Y-%m-%d %H:%M:%S"
                ).replace(tzinfo=WIB)
                remaining = int((exp_dt - datetime.now(WIB)).total_seconds()) - 300
                if remaining >= 300:
                    return remaining
            except ValueError:
                pass

        days_remaining = payload.get("days_remaining")
        if isinstance(days_remaining, (int, float)) and days_remaining > 0:
            return max(300, int(days_remaining * 86400) - 300)

        return MagmaAPIClient.LOGIN_COOLDOWN_SECONDS

    async def get_bearer_token(self) -> str:
        """
        Mengambil Bearer Token dari Valkey atau login ke MAGMA Open API v2.
        Kredensial dikirim lewat query parameters tanpa pernah tercatat di pesan error.
        """
        try:
            cached_token = await self._redis.get(self.TOKEN_KEY)
            if cached_token:
                return cached_token

            in_cooldown = await self._redis.exists(self.LOGIN_COOLDOWN_KEY)
            if in_cooldown:
                raise RuntimeError(
                    "Batas login MAGMA (maks. 1 kali per jam) sedang aktif. "
                    "Tunggu hingga cooldown selesai sebelum mencoba login kembali."
                )
        except RedisError:
            # Jika Valkey sementara tidak dapat diakses, lanjutkan validasi kredensial
            pass

        if not settings.magma_app_id or not settings.magma_secret_key:
            raise RuntimeError(
                "Kredensial MAGMA API belum diatur pada konfigurasi server."
            )

        login_url = f"{self._normalized_base_url()}/api/login/stakeholder"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                response = await client.post(
                    login_url,
                    params={
                        "app_id": settings.magma_app_id,
                        "secret_key": settings.magma_secret_key,
                    },
                    headers={"Accept": "application/json"},
                )
        except httpx.TimeoutException:
            raise RuntimeError(
                "Permintaan autentikasi ke server MAGMA API melewati batas waktu."
            ) from None
        except httpx.RequestError:
            raise RuntimeError(
                "Tidak dapat terhubung ke server autentikasi MAGMA API."
            ) from None

        if response.status_code == 429:
            retry_after_raw = response.headers.get("Retry-After")
            cooldown_seconds = self.LOGIN_COOLDOWN_SECONDS
            if retry_after_raw and retry_after_raw.strip().isdigit():
                cooldown_seconds = max(60, int(retry_after_raw.strip()))
            try:
                await self._redis.set(
                    self.LOGIN_COOLDOWN_KEY, "1", ex=cooldown_seconds
                )
            except RedisError:
                pass

            retry_hint = (
                f" Silakan coba lagi setelah {retry_after_raw.strip()} detik."
                if retry_after_raw
                else " Silakan coba lagi dalam 1 jam."
            )
            raise RuntimeError(
                f"Batas rate limit login MAGMA API tercapai (HTTP 429).{retry_hint}"
            )

        if response.status_code >= 400:
            raise RuntimeError(
                f"Autentikasi ke MAGMA API gagal (HTTP {response.status_code}). "
                "Periksa konfigurasi kredensial server."
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise RuntimeError(
                "Respons autentikasi dari MAGMA API bukan JSON yang valid."
            ) from exc

        token = payload.get("token")
        if not token or not isinstance(token, str):
            raise RuntimeError(
                "Token autentikasi tidak ditemukan pada respons MAGMA API."
            )

        token_ttl = self._parse_token_ttl(payload)
        try:
            await self._redis.set(self.TOKEN_KEY, token, ex=token_ttl)
            await self._redis.set(
                self.LOGIN_COOLDOWN_KEY, "1", ex=self.LOGIN_COOLDOWN_SECONDS
            )
        except RedisError:
            pass

        return token

    @staticmethod
    def _enrich_earthquake_record(record: dict[str, Any]) -> dict[str, Any]:
        """
        Mempertahankan seluruh field resmi MAGMA apa adanya dan menambahkan
        versi teks bersih anti-XSS (`rekomendasi_text`, `deskripsi_text`).
        """
        enriched = dict(record)
        enriched["deskripsi_text"] = clean_html_to_text(record.get("deskripsi"))
        enriched["rekomendasi_text"] = clean_html_to_text(record.get("rekomendasi"))
        return enriched

    @classmethod
    def _generate_mock_earthquakes(
        cls,
        start_date: str,
        end_date: str,
    ) -> list[dict[str, Any]]:
        """
        Menyediakan 11 data simulasi gempa bumi Indonesia dengan struktur 100%
        mengikuti skema resmi MAGMA Open API v2 (/api/v2/earthquake-tsunami/filter).
        """
        try:
            end_dt = date.fromisoformat(end_date)
            start_dt = date.fromisoformat(start_date)
        except ValueError:
            end_dt = datetime.now(WIB).date()
            start_dt = end_dt - timedelta(days=60)

        span_days = max(1, (end_dt - start_dt).days)

        def _dt_str(fraction_from_end: float, clock: str) -> str:
            offset = int(round(span_days * fraction_from_end))
            target = max(start_dt, end_dt - timedelta(days=offset))
            return f"{target.isoformat()} {clock}"

        raw_records: list[dict[str, Any]] = [
            # Klaster intensitas permukaan rendah (magnitudo kecil / kedalaman dalam)
            {
                "id": "a1b2c3d4-1001-4a00-8001-000000000001",
                "judul": "Kajian Kejadian Gempa Bumi Laut Banda M 4.4",
                "deskripsi": (
                    "<p>Gempa bumi tektonik terjadi di perairan Laut Banda pada kedalaman menengah hingga dalam. "
                    "Berdasarkan lokasi episenter dan kedalaman hiposenter, gempa ini dipicu aktivitas subduksi Lempeng Indo-Australia.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Masyarakat diimbau tetap tenang dan tidak terpancing isu yang tidak dapat dipertanggungjawabkan.</li>"
                    "<li>Ikuti informasi resmi dari PVMBG dan BMKG.</li></ul>"
                ),
                "local_datetime": _dt_str(0.08, "04:18:22"),
                "time_zone": "WIB",
                "magnitude": 4.4,
                "kedalaman": 165.0,
                "latitude": -6.32,
                "longitude": 130.15,
                "lokasi": "Laut Banda, Maluku",
                "kota_terdekat": "142 km Barat Laut Saumlaki, Maluku",
                "intensitas": None,
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-laut-banda-1",
                    "description": "Kajian Gempa Bumi Laut Banda M 4.4 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1002-4a00-8001-000000000002",
                "judul": "Kajian Kejadian Gempa Bumi Teluk Tomini M 4.2",
                "deskripsi": (
                    "<p>Gempa bumi terjadi di wilayah Teluk Tomini dengan hiposenter dalam (140 km). "
                    "Getaran dirasakan sangat lemah di sebagian wilayah pesisir Gorontalo tanpa laporan kerusakan.</p>"
                ),
                "rekomendasi": (
                    "<p>Masyarakat diimbau tetap tenang, beraktivitas normal, serta memantau informasi kebencanaan resmi.</p>"
                ),
                "local_datetime": _dt_str(0.19, "11:42:10"),
                "time_zone": "WIB",
                "magnitude": 4.2,
                "kedalaman": 140.0,
                "latitude": -0.28,
                "longitude": 122.45,
                "lokasi": "Teluk Tomini, Gorontalo",
                "kota_terdekat": "78 km Tenggara Pohuwato, Gorontalo",
                "intensitas": "II MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-teluk-tomini-2",
                    "description": "Kajian Gempa Bumi Teluk Tomini M 4.2 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1003-4a00-8001-000000000003",
                "judul": "Kajian Kejadian Gempa Bumi Laut Flores M 4.6",
                "deskripsi": (
                    "<p>Kejadian gempa bumi bermagnitudo 4,6 pada kedalaman 188 km di Laut Flores. "
                    "Tidak terdapat laporan kerusakan bangunan maupun gangguan aktivitas masyarakat.</p>"
                ),
                "rekomendasi": (
                    "<p>Tetap tenang dan pastikan sumber informasi gempa bumi berasal dari kanal resmi pemerintah.</p>"
                ),
                "local_datetime": _dt_str(0.31, "22:05:49"),
                "time_zone": "WIB",
                "magnitude": 4.6,
                "kedalaman": 188.0,
                "latitude": -7.45,
                "longitude": 121.62,
                "lokasi": "Laut Flores, Nusa Tenggara Timur",
                "kota_terdekat": "115 km Barat Laut Larantuka, NTT",
                "intensitas": None,
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-laut-flores-3",
                    "description": "Kajian Gempa Bumi Laut Flores M 4.6 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1004-4a00-8001-000000000004",
                "judul": "Kajian Kejadian Gempa Bumi Laut Sulawesi M 4.5",
                "deskripsi": (
                    "<p>Gempa bumi dalam di perairan Laut Sulawesi dengan kedalaman 152 km akibat deformasi lempeng tersubduksi.</p>"
                ),
                "rekomendasi": (
                    "<p>Masyarakat diminta tetap tenang dan terus memperbarui pengetahuan mitigasi gempa bumi.</p>"
                ),
                "local_datetime": _dt_str(0.54, "07:31:15"),
                "time_zone": "WIB",
                "magnitude": 4.5,
                "kedalaman": 152.0,
                "latitude": 2.15,
                "longitude": 124.28,
                "lokasi": "Laut Sulawesi, Sulawesi Utara",
                "kota_terdekat": "94 km Barat Laut Tahuna, Sulawesi Utara",
                "intensitas": None,
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-laut-sulawesi-4",
                    "description": "Kajian Gempa Bumi Laut Sulawesi M 4.5 — MAGMA Indonesia",
                },
            },
            # Klaster intensitas menengah (magnitudo sedang, kedalaman sedang)
            {
                "id": "a1b2c3d4-1005-4a00-8001-000000000005",
                "judul": "Kajian Kejadian Gempa Bumi Selatan Garut M 5.3",
                "deskripsi": (
                    "<p>Gempa bumi bermagnitudo 5,3 mengguncang wilayah selatan Garut pada kedalaman 58 km. "
                    "Guncangan dirasakan cukup nyata di Garut, Tasikmalaya, dan sebagian Bandung Raya.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Periksa kondisi dinding dan atap bangunan sebelum kembali masuk ke dalam ruangan.</li>"
                    "<li>Waspadai potensi gempa susulan dengan intensitas lebih kecil.</li></ul>"
                ),
                "local_datetime": _dt_str(0.12, "15:24:08"),
                "time_zone": "WIB",
                "magnitude": 5.3,
                "kedalaman": 58.0,
                "latitude": -7.82,
                "longitude": 107.61,
                "lokasi": "Samudra Hindia Selatan Jawa Barat",
                "kota_terdekat": "68 km Barat Daya Kabupaten Garut, Jawa Barat",
                "intensitas": "III-IV MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-garut-5",
                    "description": "Kajian Gempa Bumi Selatan Garut M 5.3 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1006-4a00-8001-000000000006",
                "judul": "Kajian Kejadian Gempa Bumi Pesisir Barat Bengkulu M 5.5",
                "deskripsi": (
                    "<p>Gempa bumi tektonik berkekuatan M 5,5 pada kedalaman 48 km terjadi di barat daya Bengkulu "
                    "terkait aktivitas zona megathrust Sumatra.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Pastikan bangunan tempat tinggal tahan gempa dan tidak terdapat retakan struktural.</li>"
                    "<li>Waspadai longsoran pada lereng terjal apabila terjadi hujan lebat pascagempa.</li></ul>"
                ),
                "local_datetime": _dt_str(0.26, "19:11:37"),
                "time_zone": "WIB",
                "magnitude": 5.5,
                "kedalaman": 48.0,
                "latitude": -4.18,
                "longitude": 102.04,
                "lokasi": "Perairan Barat Daya Bengkulu",
                "kota_terdekat": "49 km Barat Daya Kota Bengkulu, Bengkulu",
                "intensitas": "III-IV MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-bengkulu-6",
                    "description": "Kajian Gempa Bumi Bengkulu M 5.5 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1007-4a00-8001-000000000007",
                "judul": "Kajian Kejadian Gempa Bumi Selatan Malang M 5.4",
                "deskripsi": (
                    "<p>Gempa bumi M 5,4 berpusat di Samudra Hindia selatan Jawa Timur pada kedalaman 64 km. "
                    "Getaran dirasakan di Malang, Blitar, hingga Lumajang.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Masyarakat diimbau tetap waspada terhadap gempa susulan dan memeriksa kestabilan bangunan.</li>"
                    "<li>Hindari bangunan yang mengalami retak parah atau miring.</li></ul>"
                ),
                "local_datetime": _dt_str(0.41, "08:53:44"),
                "time_zone": "WIB",
                "magnitude": 5.4,
                "kedalaman": 64.0,
                "latitude": -8.74,
                "longitude": 112.56,
                "lokasi": "Samudra Hindia Selatan Jawa Timur",
                "kota_terdekat": "71 km Selatan Kabupaten Malang, Jawa Timur",
                "intensitas": "III MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-malang-7",
                    "description": "Kajian Gempa Bumi Selatan Malang M 5.4 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1008-4a00-8001-000000000008",
                "judul": "Kajian Kejadian Gempa Bumi Laut Maluku M 5.6",
                "deskripsi": (
                    "<p>Gempa bumi M 5,6 pada kedalaman 52 km di Laut Maluku dipicu aktivitas subduksi ganda Lempeng Laut Maluku.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Tetap tenang dan ikuti arahan BPBD setempat serta informasi resmi PVMBG.</li>"
                    "<li>Waspadai gempa bumi susulan yang mungkin masih terjadi.</li></ul>"
                ),
                "local_datetime": _dt_str(0.67, "13:09:50"),
                "time_zone": "WIB",
                "magnitude": 5.6,
                "kedalaman": 52.0,
                "latitude": 1.12,
                "longitude": 126.42,
                "lokasi": "Laut Maluku, Maluku Utara",
                "kota_terdekat": "98 km Barat Laut Ternate, Maluku Utara",
                "intensitas": "III MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-laut-maluku-8",
                    "description": "Kajian Gempa Bumi Laut Maluku M 5.6 — MAGMA Indonesia",
                },
            },
            # Klaster intensitas permukaan tinggi / dangkal (magnitudo besar & kedalaman dangkal)
            {
                "id": "a1b2c3d4-1009-4a00-8001-000000000009",
                "judul": "Kajian Kejadian Gempa Bumi Kepulauan Mentawai M 6.6",
                "deskripsi": (
                    "<p>Gempa bumi dangkal berkekuatan M 6,6 pada kedalaman 14 km terjadi di barat Kepulauan Mentawai. "
                    "Guncangan kuat dirasakan di Siberut, Tuapejat, hingga Kota Padang.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Warga pesisir diminta segera menjauhi pantai menuju tempat tinggi jika merasakan guncangan kuat lebih dari 20 detik.</li>"
                    "<li>Hindari bangunan retak, tiang listrik, dan tebing rawan longsor.</li>"
                    "<li>Ikuti komando evakuasi resmi dari BPBD, BMKG, dan PVMBG.</li></ul>"
                ),
                "local_datetime": _dt_str(0.04, "02:47:19"),
                "time_zone": "WIB",
                "magnitude": 6.6,
                "kedalaman": 14.0,
                "latitude": -1.68,
                "longitude": 99.18,
                "lokasi": "Perairan Barat Kepulauan Mentawai, Sumatera Barat",
                "kota_terdekat": "54 km Barat Daya Tuapejat, Sumatera Barat",
                "intensitas": "V-VI MMI",
                "berpotensi_tsunami": True,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-mentawai-9",
                    "description": "Kajian Gempa Bumi Kepulauan Mentawai M 6.6 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1010-4a00-8001-000000000010",
                "judul": "Kajian Kejadian Gempa Bumi Donggala - Palu M 6.3",
                "deskripsi": (
                    "<p>Gempa bumi dangkal M 6,3 dengan kedalaman 11 km akibat aktivitas sesar aktif di wilayah Sulawesi Tengah. "
                    "Guncangan kuat dirasakan warga di Donggala dan Kota Palu.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Segera keluar menuju area lapang yang aman dari reruntuhan bangunan saat guncangan mereda.</li>"
                    "<li>Waspadai potensi gempa susulan, retakan tanah, dan bahaya likuefaksi pada endapan lunak.</li>"
                    "<li>Pantau pembaruan resmi PVMBG dan BPBD Sulawesi Tengah.</li></ul>"
                ),
                "local_datetime": _dt_str(0.15, "17:36:02"),
                "time_zone": "WIB",
                "magnitude": 6.3,
                "kedalaman": 11.0,
                "latitude": -0.56,
                "longitude": 119.74,
                "lokasi": "Sesar Palu-Koro, Sulawesi Tengah",
                "kota_terdekat": "28 km Utara Palu, Sulawesi Tengah",
                "intensitas": "V MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-donggala-10",
                    "description": "Kajian Gempa Bumi Donggala - Palu M 6.3 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-1011-4a00-8001-000000000011",
                "judul": "Kajian Kejadian Gempa Bumi Selatan Pacitan - Yogyakarta M 6.4",
                "deskripsi": (
                    "<p>Gempa bumi dangkal berkekuatan M 6,4 pada kedalaman 16 km berpusat di Samudra Hindia selatan Jawa. "
                    "Guncangan kuat dirasakan di Pacitan, Gunungkidul, Bantul, hingga Surakarta.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Terapkan prinsip Merunduk-Berlindung-Berpegangan saat gempa berlangsung, lalu evakuasi tertib ke titik kumpul.</li>"
                    "<li>Masyarakat pesisir selatan Jawa diimbau tetap siaga mengikuti informasi resmi potensi tsunami.</li>"
                    "<li>Periksa jaringan listrik dan gas rumah tangga sebelum digunakan kembali.</li></ul>"
                ),
                "local_datetime": _dt_str(0.35, "21:14:55"),
                "time_zone": "WIB",
                "magnitude": 6.4,
                "kedalaman": 16.0,
                "latitude": -8.62,
                "longitude": 110.92,
                "lokasi": "Samudra Hindia Selatan Jawa Tengah - DIY",
                "kota_terdekat": "52 km Barat Daya Pacitan, Jawa Timur",
                "intensitas": "IV-V MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/v1/gempabumi-tsunami/kajian/simulasi-pacitan-11",
                    "description": "Kajian Gempa Bumi Selatan Pacitan M 6.4 — MAGMA Indonesia",
                },
            },
        ]

        return [cls._enrich_earthquake_record(item) for item in raw_records]

    async def _fetch_live_earthquake_page(
        self,
        client: httpx.AsyncClient,
        token: str,
        start_date: str,
        end_date: str,
        page: int,
    ) -> dict[str, Any]:
        url = f"{self._normalized_base_url()}/api/v2/earthquake-tsunami/filter"
        try:
            response = await client.get(
                url,
                params={
                    "start_date": start_date,
                    "end_date": end_date,
                    "page": page,
                },
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/json",
                },
            )
        except httpx.TimeoutException as exc:
            raise RuntimeError(
                "Permintaan data gempa bumi ke MAGMA API melewati batas waktu."
            ) from exc
        except httpx.RequestError as exc:
            raise RuntimeError(
                "Gagal terhubung ke endpoint data gempa bumi MAGMA API."
            ) from exc

        if response.status_code == 401:
            # Hapus token kedaluwarsa/tidak valid agar percobaan berikutnya meminta token baru
            try:
                await self._redis.delete(self.TOKEN_KEY)
            except RedisError:
                pass
            raise RuntimeError(
                "Sesi token MAGMA API tidak valid atau kedaluwarsa (HTTP 401)."
            )

        if response.status_code == 429:
            retry_after = response.headers.get("Retry-After")
            hint = (
                f" Coba lagi setelah {retry_after.strip()} detik."
                if retry_after
                else ""
            )
            raise RuntimeError(
                f"Rate limit pengambilan data MAGMA API tercapai (HTTP 429).{hint}"
            )

        if response.status_code >= 400:
            raise RuntimeError(
                f"MAGMA API mengembalikan kesalahan (HTTP {response.status_code}) "
                "saat mengambil data gempa bumi."
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise RuntimeError(
                "Respons data gempa bumi dari MAGMA API bukan JSON yang valid."
            ) from exc

        if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
            raise RuntimeError(
                "Struktur respons data gempa bumi MAGMA API tidak sesuai skema."
            )

        return payload

    async def fetch_earthquakes(
        self,
        start_date: str,
        end_date: str,
        ttl_seconds: int | None = None,
    ) -> dict[str, Any]:
        """
        Mengambil data kajian Gempa Bumi & Tsunami dari Valkey cache atau MAGMA Open API v2.
        """
        ttl = ttl_seconds or settings.cache_ttl_seconds
        full_cache_key = f"{self.EARTHQUAKE_CACHE_PREFIX}{start_date}:{end_date}"

        try:
            cached_raw = await self._redis.get(full_cache_key)
            if cached_raw:
                cached = json.loads(cached_raw)
                return {
                    "data": cached["data"],
                    "fetched_at": cached["fetched_at"],
                    "cache_hit": True,
                    "cache_ttl_seconds": ttl,
                    "source_meta": cached.get("source_meta", {}),
                }
        except (RedisError, json.JSONDecodeError, KeyError):
            pass

        source_meta: dict[str, Any] = {}
        if settings.use_mock_data:
            enriched_records = self._generate_mock_earthquakes(start_date, end_date)
            source_meta = {
                "pages_fetched": 1,
                "total_available": len(enriched_records),
                "mode": "mock",
            }
        else:
            token = await self.get_bearer_token()
            combined_raw: list[dict[str, Any]] = []
            pages_fetched = 0
            total_available = 0

            async with httpx.AsyncClient(timeout=20.0) as client:
                page1 = await self._fetch_live_earthquake_page(
                    client=client,
                    token=token,
                    start_date=start_date,
                    end_date=end_date,
                    page=1,
                )
                combined_raw.extend(page1.get("data") or [])
                pages_fetched = 1

                page1_meta = page1.get("meta") or {}
                last_page = int(page1_meta.get("last_page") or 1)
                total_available = int(page1_meta.get("total") or len(combined_raw))

                # Tarik halaman 2 jika tersedia (maksimal 2 halaman agar hemat kuota 60 req/menit)
                if last_page >= 2 and self.MAX_LIVE_PAGES >= 2:
                    page2 = await self._fetch_live_earthquake_page(
                        client=client,
                        token=token,
                        start_date=start_date,
                        end_date=end_date,
                        page=2,
                    )
                    combined_raw.extend(page2.get("data") or [])
                    pages_fetched = 2

            enriched_records = [
                self._enrich_earthquake_record(item)
                for item in combined_raw
                if isinstance(item, dict)
            ]
            source_meta = {
                "pages_fetched": pages_fetched,
                "total_available": total_available,
                "mode": "live_magma_v2",
            }

        fetched_at = self._now_wib_iso()

        try:
            await self._redis.set(
                full_cache_key,
                json.dumps(
                    {
                        "data": enriched_records,
                        "fetched_at": fetched_at,
                        "source_meta": source_meta,
                    }
                ),
                ex=ttl,
            )
        except RedisError:
            pass

        return {
            "data": enriched_records,
            "fetched_at": fetched_at,
            "cache_hit": False,
            "cache_ttl_seconds": ttl,
            "source_meta": source_meta,
        }


magma_client = MagmaAPIClient()
