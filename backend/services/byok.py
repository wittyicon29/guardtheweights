"""BYOK (Bring Your Own Key) configuration, SSRF guard, and FastAPI dependency."""

from dataclasses import dataclass
import ipaddress
from typing import Optional
from urllib.parse import urlparse

from fastapi import Header, HTTPException

from config import settings

BLOCKED_METADATA_HOSTS = frozenset(
    {
        "metadata.google.internal",
        "metadata.goog",
        "metadata",
    }
)

LOCAL_HOSTNAMES = frozenset({"localhost", "127.0.0.1", "::1"})


def redact_secret(text: str, secret: Optional[str]) -> str:
    """Replace any occurrence of secret inside text with '[REDACTED]'."""
    if not text or not secret:
        return text
    return text.replace(secret, "[REDACTED]")


@dataclass(frozen=True)
class BYOKConfig:
    """Ephemeral per-request BYOK configuration. Never persisted or logged with raw keys."""

    base_url: str
    api_key: str
    model: str
    provider: str = "byok"
    use_for_judge: bool = False

    def __repr__(self) -> str:
        return (
            f"BYOKConfig(base_url={self.base_url!r}, api_key='[REDACTED]', "
            f"model={self.model!r}, provider={self.provider!r}, "
            f"use_for_judge={self.use_for_judge!r})"
        )

    def __str__(self) -> str:
        return self.__repr__()


def validate_byok_base_url(raw_url: str, allow_local: bool = False) -> str:
    """
    Validate and normalize a user-supplied OpenAI-compatible base URL with SSRF protections.

    Raises:
        ValueError: If the URL scheme, credentials, hostname, or IP address is disallowed.
    """
    if not isinstance(raw_url, str):
        raise ValueError("BYOK base URL must be a string")

    cleaned = raw_url.strip().rstrip("/")
    if not cleaned:
        raise ValueError("BYOK base URL must not be empty")

    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("https", "http"):
        raise ValueError(
            f"Unsupported BYOK URL scheme '{scheme or 'missing'}'. Only https is allowed."
        )

    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Embedded credentials are not allowed in BYOK base URL")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise ValueError("BYOK base URL must include a valid hostname")

    if hostname in BLOCKED_METADATA_HOSTS:
        raise ValueError(f"Blocked metadata hostname in BYOK base URL: {hostname}")

    local_allowed = bool(allow_local or settings.debug)

    if hostname == "localhost" or hostname.endswith(".localhost"):
        if not local_allowed:
            raise ValueError("Localhost endpoints are not allowed for BYOK base URL")
    else:
        try:
            ip = ipaddress.ip_address(hostname)
        except ValueError:
            ip = None

        if ip is not None:
            if ip.is_loopback:
                if not local_allowed:
                    raise ValueError(
                        f"Loopback IP address '{hostname}' is not allowed for BYOK base URL"
                    )
            elif (
                ip.is_private
                or ip.is_link_local
                or ip.is_multicast
                or ip.is_reserved
                or ip.is_unspecified
            ):
                raise ValueError(
                    f"Private or restricted IP address '{hostname}' is not allowed for BYOK base URL"
                )

    if scheme == "http":
        if not (local_allowed and hostname in LOCAL_HOSTNAMES):
            raise ValueError("BYOK base URL must use https")

    return cleaned


async def get_byok_config(
    x_byok_base_url: Optional[str] = Header(default=None, alias="X-BYOK-Base-Url"),
    x_byok_api_key: Optional[str] = Header(default=None, alias="X-BYOK-Api-Key"),
    x_byok_model: Optional[str] = Header(default=None, alias="X-BYOK-Model"),
    x_byok_provider: Optional[str] = Header(default=None, alias="X-BYOK-Provider"),
    x_byok_use_for_judge: Optional[str] = Header(
        default=None, alias="X-BYOK-Use-For-Judge"
    ),
) -> Optional[BYOKConfig]:
    """
    FastAPI dependency extracting optional BYOK configuration from request headers.
    Returns None when no core BYOK headers are provided; raises HTTP 400 on partial or invalid config.
    """
    base_url = (x_byok_base_url or "").strip()
    api_key = (x_byok_api_key or "").strip()
    model = (x_byok_model or "").strip()

    if not base_url and not api_key and not model:
        return None

    if not (base_url and api_key and model):
        raise HTTPException(
            status_code=400,
            detail="BYOK requires X-BYOK-Base-Url, X-BYOK-Api-Key, and X-BYOK-Model headers",
        )

    try:
        validated_url = validate_byok_base_url(base_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    provider = (x_byok_provider or "").strip() or "byok"
    use_for_judge = (x_byok_use_for_judge or "").strip().lower() in ("true", "1")

    return BYOKConfig(
        base_url=validated_url,
        api_key=api_key,
        model=model,
        provider=provider,
        use_for_judge=use_for_judge,
    )
