"""Create the private document bucket without granting direct client access."""

from app.core.config import settings
from app.core.security import auth_admin
from app.services.attachments import MAX_SIZE, TYPES

storage = auth_admin().storage
existing = next(
    (bucket for bucket in storage.list_buckets() if bucket.id == settings.storage_bucket), None
)
if existing:
    if existing.public:
        raise RuntimeError("Refusing to use a public document bucket")
    print("Private document bucket already exists")
else:
    storage.create_bucket(
        settings.storage_bucket,
        options={
            "public": False,
            "file_size_limit": MAX_SIZE,
            "allowed_mime_types": sorted(set(TYPES.values())),
        },
    )
    print("Created private document bucket with 20 MB limit and allowed document types")
assert storage.get_bucket(settings.storage_bucket).public is False
