from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    magma_api_base_url: str = "https://api.magma.esdm.go.id"
    magma_app_id: str = ""
    magma_secret_key: str = ""

    valkey_url: str = "redis://valkey:6379/0"
    cache_ttl_seconds: int = 300  # Default simpan cache 5 menit
    allowed_origins: str = "http://localhost:5173"

    # Ubah menjadi false setelah mendapat kredensial & dokumentasi resmi besok
    use_mock_data: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


settings = Settings()
