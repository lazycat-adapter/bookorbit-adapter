import hashlib
from pathlib import Path
import subprocess
from runpy import run_path
from tempfile import TemporaryDirectory
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[1]
verify = run_path(str(ROOT / "scripts" / "verify-package.py"))["verify"]


class PackagingTests(unittest.TestCase):
    def test_runtime_images_and_injects(self):
        verify(ROOT)

    def test_build_rejects_external_image_for_any_service(self):
        with TemporaryDirectory() as temp:
            project = Path(temp)
            manifest = {"services": {"extra": {"image": "ghcr.io/other/app:v1"}}}
            (project / "lzc-manifest.yml").write_text(yaml.safe_dump(manifest))
            with self.assertRaisesRegex(ValueError, "extra"):
                verify(project)

    def test_store_identity(self):
        package = yaml.safe_load((ROOT / "package.yml").read_text())
        self.assertEqual(package["package"], "cloud.lazycat.app.bookorbit")
        self.assertEqual(set(package["unsupported_platforms"]), {"android", "ios"})
        self.assertEqual(package["locales"]["zh-CN"]["description"],
                         "在懒猫微服中搭建个人数字书库，集中导入、整理、阅读和管理电子书、PDF、有声书与漫画。")
        self.assertEqual(hashlib.sha256((ROOT / "icon.png").read_bytes()).hexdigest(),
                         "e9f02f3ba23ed7069e835c307fc46b3dee8a1b54a1a40c022179448f7c68b2ad")

    def test_restricts_independent_auth_to_the_opds_feed(self):
        app = yaml.safe_load((ROOT / "lzc-manifest.yml").read_text())["application"]
        self.assertEqual(app["public_path"], ["/api/v1/opds", "!/api/v1/opds-users"])
        self.assertNotIn("oidc_redirect_path", app)
        self.assertTrue(all(hook["auth_required"] for hook in app["injects"]))
        for hook in app["injects"]:
            self.assertNotIn("stable_secret", repr(hook))


    def test_instance_secrets_are_private_unique_and_stable(self):
        script = ROOT / "content" / "init-secrets.cjs"
        services = yaml.safe_load((ROOT / "lzc-manifest.yml").read_text())["services"]
        expected = {env.split("=", 1)[0].removesuffix("_FILE")
                    for env in services["bookorbit"]["environment"] if "_FILE=" in env}
        with TemporaryDirectory() as temp:
            directory = Path(temp) / "instance"
            def initialize(path):
                subprocess.run(["node", script, path], check=True)
                return {f.name: f.read_text().strip() for f in path.iterdir()}
            first = initialize(directory)
            self.assertEqual(set(first), expected)
            self.assertEqual(len(first), 6)
            self.assertEqual(len(set(first.values())), 6)
            for filename, value in first.items():
                self.assertRegex(value, r"^[0-9a-f]{64}$")
                self.assertEqual((directory / filename).stat().st_mode & 0o777, 0o600)
            self.assertEqual(directory.stat().st_mode & 0o777, 0o700)
            self.assertEqual(first, initialize(directory))
            self.assertTrue(set(first.values()).isdisjoint(initialize(Path(temp) / "second").values()))
