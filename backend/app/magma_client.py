import json
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import redis.asyncio as redis
from redis.exceptions import RedisError

from app.config import settings

WIB = timezone(timedelta(hours=7))


class MagmaAPIClient:
    TOKEN_KEY = "magma:auth:bearer_token"
    LOGIN_COOLDOWN_KEY = "magma:auth:login_cooldown"
    LOGIN_COOLDOWN_SECONDS = 3600  # Aturan lomba: maks. 1x login per jam
    DATA_CACHE_PREFIX = "magma:data:"

    def __init__(self) -> None:
        self._redis = redis.from_url(settings.valkey_url, decode_responses=True)

    @staticmethod
    def _now_wib_iso() -> str:
        return datetime.now(WIB).isoformat(timespec="seconds")

    async def ping_cache(self) -> bool:
        try:
            return bool(await self._redis.ping())
        except RedisError:
            return False

    @staticmethod
    def _generate_mock_data(endpoint: str = "/v1/volcanoes") -> list[dict[str, Any]]:
        """Data simulasi gunung api Indonesia sementara selama USE_MOCK_DATA=true."""
        return [
            {
                "id": "BRM",
                "name": "Gunung Bromo",
                "province": "Jawa Timur",
                "latitude": -7.9425,
                "longitude": 112.953,
                "official_status": "Level II (Waspada)",
                "event_count_30d": 4,
                "max_column_height_m": 100,
            },
            {
                "id": "TKP",
                "name": "Gunung Tangkuban Parahu",
                "province": "Jawa Barat",
                "latitude": -6.7596,
                "longitude": 107.6098,
                "official_status": "Level I (Normal)",
                "event_count_30d": 2,
                "max_column_height_m": 50,
            },
            {
                "id": "SLM",
                "name": "Gunung Slamet",
                "province": "Jawa Tengah",
                "latitude": -7.242,
                "longitude": 109.208,
                "official_status": "Level II (Waspada)",
                "event_count_30d": 6,
                "max_column_height_m": 150,
            },
            {
                "id": "RNJ",
                "name": "Gunung Rinjani",
                "province": "Nusa Tenggara Barat",
                "latitude": -8.4113,
                "longitude": 116.4573,
                "official_status": "Level I (Normal)",
                "event_count_30d": 3,
                "max_column_height_m": 80,
            },
            {
                "id": "SMR",
                "name": "Gunung Semeru",
                "province": "Jawa Timur",
                "latitude": -8.1077,
                "longitude": 112.9224,
                "official_status": "Level II (Waspada)",
                "event_count_30d": 42,
                "max_column_height_m": 800,
            },
            {
                "id": "DKN",
                "name": "Gunung Dukono",
                "province": "Maluku Utara",
                "latitude": 1.693,
                "longitude": 127.894,
                "official_status": "Level II (Waspada)",
                "event_count_30d": 48,
                "max_column_height_m": 900,
            },
            {
                "id": "MRP",
                "name": "Gunung Marapi",
                "province": "Sumatera Barat",
                "latitude": -0.381,
                "longitude": 100.473,
                "official_status": "Level II (Waspada)",
                "event_count_30d": 35,
                "max_column_height_m": 650,
            },
            {
                "id": "ILW",
                "name": "Gunung Ili Lewotolok",
                "province": "Nusa Tenggara Timur",
                "latitude": -8.272,
                "longitude": 123.505,
                "official_status": "Level II (Waspada)",
                "event_count_30d": 39,
                "max_column_height_m": 750,
            },
            {
                "id": "MER",
                "name": "Gunung Merapi",
                "province": "DI Yogyakarta & Jawa Tengah",
                "latitude": -7.5407,
                "longitude": 110.4457,
                "official_status": "Level III (Siaga)",
                "event_count_30d": 96,
                "max_column_height_m": 1900,
            },
            {
                "id": "IBU",
                "name": "Gunung Ibu",
                "province": "Maluku Utara",
                "latitude": 1.488,
                "longitude": 127.63,
                "official_status": "Level III (Siaga)",
                "event_count_30d": 108,
                "max_column_height_m": 2200,
            },
            {
                "id": "LWT",
                "name": "Gunung Lewotobi Laki-laki",
                "province": "Nusa Tenggara Timur",
                "latitude": -8.5419,
                "longitude": 122.775,
                "official_status": "Level IV (Awas)",
                "event_count_30d": 122,
                "max_column_height_m": 2600,
            },
        ]

    async def _get_bearer_token(self) -> str:
        cached_token = await self._redis.get(self.TOKEN_KEY)
        if cached_token:
            return cached_token

        in_cooldown = await self._redis.exists(self.LOGIN_COOLDOWN_KEY)
        if in_cooldown:
            raise RuntimeError(
                "Login MAGMA sedang dalam cooldown 1 jam untuk mematuhi batas rate limit."
            )

        if not settings.magma_app_id or not settings.magma_secret_key:
            raise RuntimeError(
                "MAGMA_APP_ID dan MAGMA_SECRET_KEY belum diatur di file .env."
            )

        # TODO (10 Des): Sesuaikan endpoint & payload login dengan dokumentasi resmi MAGMA API
        login_url = f"{settings.magma_api_base_url.rstrip('/')}/v1/auth/login"
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                login_url,
                json={
                    "app_id": settings.magma_app_id,
                    "secret_key": settings.magma_secret_key,
                },
            )
            response.raise_for_status()
            payload = response.json()

        token = (
            payload.get("access_token")
            or payload.get("token")
            or (payload.get("data") or {}).get("token")
        )
        if not token:
            raise RuntimeError("Token autentikasi tidak ditemukan pada respons MAGMA API.")

        token_ttl = int(payload.get("expires_in", self.LOGIN_COOLDOWN_SECONDS))
        await self._redis.set(self.TOKEN_KEY, token, ex=max(60, token_ttl - 60))
        await self._redis.set(
            self.LOGIN_COOLDOWN_KEY, "1", ex=self.LOGIN_COOLDOWN_SECONDS
        )
        return token

    async def fetch_data(
        self,
        endpoint: str,
        cache_key: str,
        ttl_seconds: int | None = None,
    ) -> dict[str, Any]:
        ttl = ttl_seconds or settings.cache_ttl_seconds
        full_cache_key = f"{self.DATA_CACHE_PREFIX}{cache_key}"

        try:
            cached_raw = await self._redis.get(full_cache_key)
            if cached_raw:
                cached = json.loads(cached_raw)
                return {
                    "data": cached["data"],
                    "fetched_at": cached["fetched_at"],
                    "cache_hit": True,
                    "cache_ttl_seconds": ttl,
                }
        except (RedisError, json.JSONDecodeError, KeyError):
            pass

        if settings.use_mock_data:
            data: Any = self._generate_mock_data(endpoint)
        else:
            token = await self._get_bearer_token()
            url = f"{settings.magma_api_base_url.rstrip('/')}/{endpoint.lstrip('/')}"
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(
                    url,
                    headers={"Authorization": f"Bearer {token}"},
                )
                response.raise_for_status()
                data = response.json()

        fetched_at = self._now_wib_iso()

        try:
            await self._redis.set(
                full_cache_key,
                json.dumps({"data": data, "fetched_at": fetched_at}),
                ex=ttl,
            )
        except RedisError:
            pass

        return {
            "data": data,
            "fetched_at": fetched_at,
            "cache_hit": False,
            "cache_ttl_seconds": ttl,
        }


magma_client = MagmaAPIClient()
