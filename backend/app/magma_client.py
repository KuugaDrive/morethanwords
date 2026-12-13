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
        start_date: str | None = None,
        end_date: str | None = None,
        search: str | None = None,
    ) -> list[dict[str, Any]]:
        """
        Menyediakan data simulasi gempa bumi Indonesia (termasuk sampel Kabupaten Bogor)
        dengan struktur 100% mengikuti skema resmi MAGMA Open API v2.
        """
        today_wib = datetime.now(WIB).date()
        try:
            end_dt = date.fromisoformat(end_date) if end_date else today_wib
        except ValueError:
            end_dt = today_wib
        try:
            start_dt = (
                date.fromisoformat(start_date)
                if start_date
                else end_dt - timedelta(days=180)
            )
        except ValueError:
            start_dt = end_dt - timedelta(days=180)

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
            # Sampel simulasi wilayah Kabupaten Bogor (untuk pengujian mode mock)
            {
                "id": "a1b2c3d4-2001-4a00-8001-000000000012",
                "judul": "ANALISIS GEOLOGI KEJADIAN GEMPA BUMI DI 24 KM BARATDAYA KAB-BOGOR-JABAR",
                "deskripsi": (
                    "<p>Gempa bumi tektonik dangkal terjadi di wilayah barat daya Kabupaten Bogor, Jawa Barat, "
                    "dengan magnitudo M 4,6 pada kedalaman 10 km akibat aktivitas sesar aktif lokal.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Masyarakat diimbau tetap tenang dan waspada terhadap gempa susulan.</li>"
                    "<li>Periksa kondisi dinding bangunan sebelum kembali beraktivitas di dalam ruangan.</li></ul>"
                ),
                "local_datetime": _dt_str(0.10, "06:12:40"),
                "time_zone": "WIB",
                "magnitude": 4.6,
                "kedalaman": 10.0,
                "latitude": -6.71,
                "longitude": 106.62,
                "lokasi": "KAB-BOGOR-JABAR",
                "kota_terdekat": "24 km BaratDaya KAB-BOGOR-JABAR",
                "intensitas": "III-IV MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/earthquake/event-study/simulasi-bogor-1/detail",
                    "description": "Kajian Gempa Bumi Kabupaten Bogor M 4.6 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-2002-4a00-8001-000000000013",
                "judul": "ANALISIS GEOLOGI KEJADIAN GEMPA BUMI DI 18 KM TENGGARA KAB-BOGOR-JABAR",
                "deskripsi": (
                    "<p>Gempa bumi berkekuatan M 3,9 terjadi di tenggara Kabupaten Bogor pada kedalaman 14 km "
                    "dan dirasakan ringan di sekitar Cisarua dan Megamendung.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Tetap tenang dan ikuti arahan petugas BPBD Kabupaten Bogor.</li>"
                    "<li>Waspadai potensi gerakan tanah pada lereng terjal saat hujan deras.</li></ul>"
                ),
                "local_datetime": _dt_str(0.38, "14:25:18"),
                "time_zone": "WIB",
                "magnitude": 3.9,
                "kedalaman": 14.0,
                "latitude": -6.68,
                "longitude": 106.92,
                "lokasi": "KAB-BOGOR-JABAR",
                "kota_terdekat": "18 km Tenggara KAB-BOGOR-JABAR",
                "intensitas": "II-III MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/earthquake/event-study/simulasi-bogor-2/detail",
                    "description": "Kajian Gempa Bumi Kabupaten Bogor M 3.9 — MAGMA Indonesia",
                },
            },
            {
                "id": "a1b2c3d4-2003-4a00-8001-000000000014",
                "judul": "ANALISIS GEOLOGI KEJADIAN GEMPA BUMI DI 31 KM BARATLAUT KAB-BOGOR-JABAR",
                "deskripsi": (
                    "<p>Gempa bumi bermagnitudo M 5,1 pada kedalaman 112 km di wilayah barat laut Kabupaten Bogor "
                    "dipicu aktivitas subduksi Lempeng Indo-Australia di bawah Pulau Jawa.</p>"
                ),
                "rekomendasi": (
                    "<ul><li>Masyarakat diimbau tetap tenang dan memantau informasi resmi PVMBG dan BMKG.</li></ul>"
                ),
                "local_datetime": _dt_str(0.62, "20:41:05"),
                "time_zone": "WIB",
                "magnitude": 5.1,
                "kedalaman": 112.0,
                "latitude": -6.42,
                "longitude": 106.51,
                "lokasi": "KAB-BOGOR-JABAR",
                "kota_terdekat": "31 km BaratLaut KAB-BOGOR-JABAR",
                "intensitas": "II MMI",
                "berpotensi_tsunami": False,
                "share": {
                    "url": "https://magma.esdm.go.id/earthquake/event-study/simulasi-bogor-3/detail",
                    "description": "Kajian Gempa Bumi Kabupaten Bogor M 5.1 — MAGMA Indonesia",
                },
            },
        ]

        query = (search or "").strip().lower()
        if query:
            raw_records = [
                item
                for item in raw_records
                if query in str(item.get("lokasi", "")).lower()
                or query in str(item.get("kota_terdekat", "")).lower()
                or query in str(item.get("judul", "")).lower()
            ]

        return [cls._enrich_earthquake_record(item) for item in raw_records]

    async def _fetch_live_earthquake_page(
        self,
        client: httpx.AsyncClient,
        token: str,
        start_date: str | None,
        end_date: str | None,
        search: str | None,
        page: int,
    ) -> dict[str, Any]:
        url = f"{self._normalized_base_url()}/api/v2/earthquake-tsunami/filter"
        query_params: dict[str, Any] = {"page": page}
        if start_date:
            query_params["start_date"] = start_date
        if end_date:
            query_params["end_date"] = end_date
        if search:
            query_params["search"] = search

        try:
            response = await client.get(
                url,
                params=query_params,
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
        start_date: str | None = None,
        end_date: str | None = None,
        search: str | None = None,
        ttl_seconds: int | None = None,
    ) -> dict[str, Any]:
        """
        Mengambil data kajian Gempa Bumi & Tsunami dari Valkey cache atau MAGMA Open API v2.
        Semua parameter filter (`start_date`, `end_date`, `search`) bersifat opsional.
        """
        ttl = ttl_seconds or settings.cache_ttl_seconds
        normalized_search = (search or "").strip()
        start_key = start_date or "all"
        end_key = end_date or "all"
        search_key = normalized_search.lower() if normalized_search else "all"
        full_cache_key = (
            f"{self.EARTHQUAKE_CACHE_PREFIX}{start_key}:{end_key}:{search_key}"
        )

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
            enriched_records = self._generate_mock_earthquakes(
                start_date=start_date,
                end_date=end_date,
                search=normalized_search or None,
            )
            source_meta = {
                "pages_fetched": 1,
                "total_available": len(enriched_records),
                "mode": "mock",
                "search": normalized_search or None,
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
                    search=normalized_search or None,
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
                        search=normalized_search or None,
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
                "search": normalized_search or None,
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

    async def fetch_geohazard_location(
        self,
        lat: float,
        lng: float,
        ttl_seconds: int = 3600,
    ) -> dict[str, Any]:
        """
        Point-in-polygon zonasi multi-bencana geologi resmi PVMBG (tanpa token):
        Gunung Api (KRB), Gerakan Tanah, Gempabumi (KRB), dan Tsunami.
        """
        cache_key = f"magma:geohazard:loc:{lat:.4f}:{lng:.4f}"
        try:
            cached_raw = await self._redis.get(cache_key)
            if cached_raw:
                cached = json.loads(cached_raw)
                return {
                    "lat": round(lat, 5),
                    "lng": round(lng, 5),
                    "source": "MAGMA Indonesia, PVMBG (Geospatial API)",
                    "fetched_at": cached["fetched_at"],
                    "cache_hit": True,
                    "data": cached["data"],
                }
        except (RedisError, json.JSONDecodeError, KeyError):
            pass

        url = f"{self._normalized_base_url()}/api/public/geohazard/my-location"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(
                    url,
                    params={"lat": round(lat, 6), "lng": round(lng, 6)},
                    headers={"Accept": "application/json"},
                )
        except httpx.TimeoutException:
            raise RuntimeError(
                "Permintaan zonasi bahaya geologi ke server PVMBG melewati batas waktu."
            ) from None
        except httpx.RequestError:
            raise RuntimeError(
                "Gagal terhubung ke Geospatial API PVMBG."
            ) from None

        if response.status_code == 400:
            raise ValueError(
                "Koordinat berada di luar jangkauan wilayah Indonesia (lat -11.5..6.5, lng 94.5..141.5)."
            )
        if response.status_code == 429:
            raise RuntimeError(
                "Batas rate limit Geospatial API PVMBG tercapai (HTTP 429). Coba lagi sesaat lagi."
            )
        if response.status_code >= 400:
            raise RuntimeError(
                f"Geospatial API PVMBG mengembalikan kesalahan (HTTP {response.status_code})."
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise RuntimeError(
                "Respons Geospatial API PVMBG bukan JSON yang valid."
            ) from exc

        if not isinstance(payload, dict) or not isinstance(payload.get("data"), dict):
            raise RuntimeError(
                "Struktur respons Geospatial API PVMBG tidak sesuai skema."
            )

        fetched_at = self._now_wib_iso()
        data = payload["data"]

        try:
            await self._redis.set(
                cache_key,
                json.dumps({"data": data, "fetched_at": fetched_at}),
                ex=ttl_seconds,
            )
        except RedisError:
            pass

        return {
            "lat": round(lat, 5),
            "lng": round(lng, 5),
            "source": "MAGMA Indonesia, PVMBG (Geospatial API)",
            "fetched_at": fetched_at,
            "cache_hit": False,
            "data": data,
        }

    async def fetch_ground_movements(
        self,
        search: str | None = None,
        start_date: str | None = None,
        end_date: str | None = None,
        ttl_seconds: int | None = None,
    ) -> dict[str, Any]:
        """
        Mengambil daftar Laporan Tanggapan & Penyelidikan Gerakan Tanah resmi PVMBG
        dari `/api/v2/ground-movement/filter` dengan cache Valkey.
        """
        ttl = ttl_seconds or settings.cache_ttl_seconds
        normalized_search = (search or "").strip()
        cache_key = (
            f"magma:data:gm:{start_date or 'all'}:{end_date or 'all'}:"
            f"{normalized_search.lower() if normalized_search else 'all'}"
        )

        try:
            cached_raw = await self._redis.get(cache_key)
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

        token = await self.get_bearer_token()
        url = f"{self._normalized_base_url()}/api/v2/ground-movement/filter"
        params: dict[str, Any] = {"page": 1}
        if normalized_search:
            params["search"] = normalized_search
        if start_date:
            params["start_date"] = start_date
        if end_date:
            params["end_date"] = end_date

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                response = await client.get(
                    url,
                    params=params,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Accept": "application/json",
                    },
                )
        except httpx.TimeoutException:
            raise RuntimeError(
                "Permintaan laporan gerakan tanah ke MAGMA API melewati batas waktu."
            ) from None
        except httpx.RequestError:
            raise RuntimeError(
                "Gagal terhubung ke endpoint gerakan tanah MAGMA API."
            ) from None

        if response.status_code == 401:
            try:
                await self._redis.delete(self.TOKEN_KEY)
            except RedisError:
                pass
            raise RuntimeError("Sesi token MAGMA API tidak valid atau kedaluwarsa (HTTP 401).")
        if response.status_code == 429:
            raise RuntimeError("Rate limit MAGMA API tercapai (HTTP 429). Coba lagi sesaat lagi.")
        if response.status_code >= 400:
            raise RuntimeError(
                f"MAGMA API mengembalikan kesalahan (HTTP {response.status_code}) saat mengambil laporan gerakan tanah."
            )

        payload = response.json()
        raw_items = payload.get("data") if isinstance(payload, dict) else []
        if not isinstance(raw_items, list):
            raw_items = []

        meta_obj = payload.get("meta") if isinstance(payload, dict) else {}
        source_meta = {
            "pages_fetched": 1,
            "total_available": int((meta_obj or {}).get("total") or len(raw_items)),
            "mode": "live_magma_v2",
            "search": normalized_search or None,
        }
        fetched_at = self._now_wib_iso()

        try:
            await self._redis.set(
                cache_key,
                json.dumps(
                    {
                        "data": raw_items,
                        "fetched_at": fetched_at,
                        "source_meta": source_meta,
                    }
                ),
                ex=ttl,
            )
        except RedisError:
            pass

        return {
            "data": raw_items,
            "fetched_at": fetched_at,
            "cache_hit": False,
            "cache_ttl_seconds": ttl,
            "source_meta": source_meta,
        }

    async def fetch_ground_movement_detail(
        self,
        report_id: str,
        ttl_seconds: int = 1800,
    ) -> dict[str, Any]:
        """
        Mengambil detail penuh laporan penyelidikan/tanggapan gerakan tanah resmi PVMBG
        (`/api/v2/ground-movement/{id}`) dengan sanitasi teks anti-XSS & cache Valkey 30 menit.
        """
        clean_id = report_id.strip()
        cache_key = f"magma:data:gm:detail:{clean_id}"
        try:
            cached_raw = await self._redis.get(cache_key)
            if cached_raw:
                cached = json.loads(cached_raw)
                return {
                    "data": cached["data"],
                    "fetched_at": cached["fetched_at"],
                    "cache_hit": True,
                    "cache_ttl_seconds": ttl_seconds,
                }
        except (RedisError, json.JSONDecodeError, KeyError):
            pass

        token = await self.get_bearer_token()
        url = f"{self._normalized_base_url()}/api/v2/ground-movement/{clean_id}"

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                response = await client.get(
                    url,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Accept": "application/json",
                    },
                )
        except httpx.TimeoutException:
            raise RuntimeError(
                "Permintaan detail laporan gerakan tanah ke MAGMA API melewati batas waktu."
            ) from None
        except httpx.RequestError:
            raise RuntimeError(
                "Gagal terhubung ke endpoint detail gerakan tanah MAGMA API."
            ) from None

        if response.status_code == 404:
            raise ValueError("Laporan gerakan tanah tidak ditemukan.")
        if response.status_code >= 400:
            raise RuntimeError(
                f"MAGMA API mengembalikan kesalahan (HTTP {response.status_code}) saat mengambil detail gerakan tanah."
            )

        payload = response.json()
        raw_data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(raw_data, dict):
            raise RuntimeError("Struktur respons detail gerakan tanah MAGMA API tidak valid.")

        laporan = raw_data.get("laporan") or {}
        rek_list = raw_data.get("rekomendasi") or []
        rek_html = "\n".join(str(x) for x in rek_list) if isinstance(rek_list, list) else str(rek_list or "")

        enriched_detail = {
            **raw_data,
            "deskripsi_text": clean_html_to_text(laporan.get("deskripsi")),
            "rekomendasi_text": clean_html_to_text(rek_html),
        }
        fetched_at = self._now_wib_iso()

        try:
            await self._redis.set(
                cache_key,
                json.dumps({"data": enriched_detail, "fetched_at": fetched_at}),
                ex=ttl_seconds,
            )
        except RedisError:
            pass

        return {
            "data": enriched_detail,
            "fetched_at": fetched_at,
            "cache_hit": False,
            "cache_ttl_seconds": ttl_seconds,
        }

    async def fetch_volcano_var_list(
        self,
        ttl_seconds: int = 600,
    ) -> dict[str, Any]:
        """
        Mengambil Laporan Aktivitas Gunung Api (VAR) terbaru untuk seluruh gunung api
        Indonesia dari `/api/v2/volcano/var` dengan cache Valkey 10 menit.
        """
        cache_key = "magma:data:volcano:var:all"
        try:
            cached_raw = await self._redis.get(cache_key)
            if cached_raw:
                cached = json.loads(cached_raw)
                return {
                    "data": cached["data"],
                    "fetched_at": cached["fetched_at"],
                    "cache_hit": True,
                    "cache_ttl_seconds": ttl_seconds,
                }
        except (RedisError, json.JSONDecodeError, KeyError):
            pass

        token = await self.get_bearer_token()
        url = f"{self._normalized_base_url()}/api/v2/volcano/var"

        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                response = await client.get(
                    url,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Accept": "application/json",
                    },
                )
        except httpx.TimeoutException:
            raise RuntimeError(
                "Permintaan laporan VAR gunung api ke MAGMA API melewati batas waktu."
            ) from None
        except httpx.RequestError:
            raise RuntimeError(
                "Gagal terhubung ke endpoint VAR gunung api MAGMA API."
            ) from None

        if response.status_code == 401:
            try:
                await self._redis.delete(self.TOKEN_KEY)
            except RedisError:
                pass
            raise RuntimeError("Sesi token MAGMA API tidak valid atau kedaluwarsa (HTTP 401).")
        if response.status_code == 429:
            raise RuntimeError("Rate limit MAGMA API tercapai (HTTP 429). Coba lagi sesaat lagi.")
        if response.status_code >= 400:
            raise RuntimeError(
                f"MAGMA API mengembalikan kesalahan (HTTP {response.status_code}) saat mengambil VAR gunung api."
            )

        raw_list = response.json()
        if not isinstance(raw_list, list):
            raise RuntimeError("Struktur respons VAR gunung api MAGMA API bukan array JSON.")

        status_labels = {
            1: "Level I (Normal)",
            2: "Level II (Waspada)",
            3: "Level III (Siaga)",
            4: "Level IV (Awas)",
        }

        cleaned: list[dict[str, Any]] = []
        for item in raw_list:
            if not isinstance(item, dict):
                continue
            ga = item.get("gunung_api") or {}
            lt = item.get("laporan_terakhir") or {}
            vis = lt.get("visual") or {}
            klim = lt.get("klimatologi") or {}
            gempa = lt.get("gempa") or {}
            status_num = int(ga.get("status") or 1)

            cleaned.append(
                {
                    "gunung_api": {
                        **ga,
                        "status_label": status_labels.get(status_num, f"Level {status_num}"),
                    },
                    "laporan_terakhir": {
                        "noticenumber": lt.get("noticenumber"),
                        "tanggal": lt.get("tanggal"),
                        "dibuat_oleh": lt.get("dibuat_oleh"),
                        "visual_deskripsi": html.unescape(str(vis.get("deskripsi") or "")).strip(),
                        "visual_lainnya": html.unescape(str(vis.get("lainnya") or "")).strip(),
                        "visual_foto": vis.get("foto"),
                        "klimatologi_deskripsi": html.unescape(str(klim.get("deskripsi") or "")).strip(),
                        "gempa_deskripsi": [
                            html.unescape(str(g)).strip()
                            for g in (gempa.get("deskripsi") or [])
                            if str(g).strip()
                        ],
                        "rekomendasi_text": html.unescape(str(lt.get("rekomendasi") or "")).strip(),
                    },
                    "url": item.get("url"),
                    "share": item.get("share"),
                }
            )

        fetched_at = self._now_wib_iso()

        try:
            await self._redis.set(
                cache_key,
                json.dumps({"data": cleaned, "fetched_at": fetched_at}),
                ex=ttl_seconds,
            )
        except RedisError:
            pass

        return {
            "data": cleaned,
            "fetched_at": fetched_at,
            "cache_hit": False,
            "cache_ttl_seconds": ttl_seconds,
        }


magma_client = MagmaAPIClient()
