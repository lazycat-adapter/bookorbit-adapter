"""Check the service images and local scripts that will go into the LPK."""
from pathlib import Path
import re

import yaml


# LazyCat's image copy service returns a content-derived tag, or an OCI digest.
DELIVERED_IMAGE = re.compile(
    r"registry\.lazycat\.cloud/(?:[a-z0-9][a-z0-9._-]*/)*[a-z0-9][a-z0-9._-]*"
    r"(?::[0-9a-f]{16}|@sha256:[0-9a-f]{64})"
)


def verify(project: Path) -> None:
    manifest = yaml.safe_load((project / "lzc-manifest.yml").read_text())
    for name, service in manifest["services"].items():
        if not DELIVERED_IMAGE.fullmatch(service["image"]):
            raise ValueError(f"Service {name} needs a copied LazyCat registry image")

    content = (project / "content").resolve()
    prefix = "file:///lzcapp/pkg/content/"
    for inject in manifest["application"]["injects"]:
        for action in inject["do"]:
            src = action["src"]
            if not src.startswith(prefix):
                raise ValueError(f"Expected local inject script in {inject['id']}")
            path = (content / src.removeprefix(prefix)).resolve()
            if not path.is_relative_to(content) or not path.is_file():
                raise ValueError(f"Missing packaged script {src}")
    for startup_file in ("start-bookorbit.sh", "init-secrets.cjs"):
        if not (content / startup_file).is_file():
            raise ValueError(f"Missing BookOrbit startup file {startup_file}")


if __name__ == "__main__":
    verify(Path(__file__).resolve().parents[1])
