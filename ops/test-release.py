"""Exercise the deploy script's remote phase against an isolated filesystem."""
from pathlib import Path
import subprocess
import tempfile
import unittest

REMOTE = (Path(__file__).with_name("deploy-lightsail.sh").read_text()
          .split("<<'REMOTE'\n", 1)[1].rsplit("\nREMOTE", 1)[0])


class ReleaseTests(unittest.TestCase):
    def test_asset_retention_and_healthcheck_rollback(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            script = REMOTE.replace("/var/www/vizio", temp)
            for release in ("first", "second", "failed"):
                build = root / "build"
                build.mkdir(exist_ok=True)
                (build / "assets").mkdir(exist_ok=True)
                (build / "index.html").write_text(release)
                (build / "assets" / f"{release}-hash.js").write_text(release)
                target = root / "releases" / release
                target.mkdir(parents=True)
                subprocess.run(["tar", "-czf", str(target / "build.tar.gz"),
                                "-C", str(build), "."], check=True)
                for path in (build / "assets").iterdir():
                    path.unlink()

            def deploy(release, healthy):
                # Replace only HTTP transport; execute the actual remote script.
                response = 'cat index.html' if healthy else 'printf broken'
                return subprocess.run(["bash", "-s", "--", release],
                                      input=f'curl() {{ {response}; }}\n{script}',
                                      text=True, capture_output=True, cwd=temp)

            self.assertEqual(deploy("first", True).returncode, 0)
            self.assertEqual(deploy("second", True).returncode, 0)
            self.assertEqual((root / "current" / "index.html").read_text(), "second")
            for release in ("first", "second"):
                self.assertEqual((root / "shared/assets" / f"{release}-hash.js").read_text(), release)
            self.assertNotEqual(deploy("failed", False).returncode, 0)
            self.assertEqual((root / "current" / "index.html").read_text(), "second")

    def test_failed_first_release_removes_current_link(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            target = root / "releases/first"
            target.mkdir(parents=True)
            (root / "index.html").write_text("first")
            subprocess.run(["tar", "-czf", str(target / "build.tar.gz"),
                            "-C", temp, "index.html"], check=True)
            script = REMOTE.replace("/var/www/vizio", temp)
            result = subprocess.run(["bash", "-s", "--", "first"],
                                    input='curl() { printf broken; }\n' + script,
                                    text=True, capture_output=True, cwd=temp)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse((root / "current").is_symlink())


if __name__ == "__main__":
    unittest.main()
