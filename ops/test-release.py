"""Exercise the deploy script's remote phase in an isolated filesystem.

HTTP is stubbed; real tar, shell, and filesystem operations run.
The filesystem shims give macOS Linux mv -Tf and cp -a --update=none semantics.
"""
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import os
import tarfile
import unittest

REMOTE = (Path(__file__).with_name("deploy-lightsail.sh").read_text()
          .split("<<'REMOTE'\n", 1)[1].rsplit("\nREMOTE", 1)[0])


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.script = REMOTE.replace("/var/www/vizio", str(self.root))
        for release in ("first", "second", "failed"):
            build = self.root / "build" / release
            (build / "assets").mkdir(parents=True)
            (build / "index.html").write_text(release)
            (build / "assets" / f"{release}-hash.js").write_text(release)
            target = self.root / "releases" / release
            target.mkdir(parents=True)
            subprocess.run(["tar", "-czf", str(target / "build.tar.gz"), "-C", str(build), "."], check=True)

    def deploy(self, release, *, html_healthy=True):
        stubs = f"""
        sudo() {{
          printf '%s\\n' "$*" >> {shlex.quote(str(self.root / 'service-events'))}
          return 0
        }}
        sleep() {{ return 0; }}
        mv() {{
          {shlex.quote(sys.executable)} -c 'import os,sys; os.replace(sys.argv[1],sys.argv[2])' "$2" "$3"
        }}
        cp() {{
          {shlex.quote(sys.executable)} -c 'import pathlib,shutil,sys; src=pathlib.Path(sys.argv[1]); dst=pathlib.Path(sys.argv[2]); [shutil.copy2(p,dst/p.name) for p in src.iterdir() if not (dst/p.name).exists()]' "${{@: -2:1}}" "${{@: -1}}"
        }}
        curl() {{
          {'cat index.html' if html_healthy else 'printf broken'}
        }}
        """
        return subprocess.run(["bash", "-s", "--", release], input=stubs + self.script,
                              text=True, capture_output=True, cwd=self.root)

    def test_release_archive_is_static_only(self):
        repo = Path(__file__).resolve().parent.parent
        script = (repo / 'ops/deploy-lightsail.sh').read_text()
        packaging = next(line for line in script.splitlines() if line.startswith('COPYFILE_DISABLE='))
        archive = self.root / 'actual-release.tar.gz'
        result = subprocess.run(['bash', '-c', packaging], cwd=repo, env={**os.environ, 'archive': str(archive)}, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        with tarfile.open(archive) as package:
            for member in package.getmembers():
                self.assertFalse(Path(member.name).is_absolute())
                self.assertNotIn('..', Path(member.name).parts)
                self.assertFalse(member.name.startswith(('server/', './server/', 'shared/')), member.name)
            self.assertIn('THIRD_PARTY_NOTICES.md', package.getnames())
        for banned in ('vizio-ai', 'relay', 'systemctl', 'test:server'):
            self.assertNotIn(banned, script)
        self.assertNotRegex(script, r'\b(node|nodejs)\b|node_modules')

    def test_asset_retention_and_healthcheck_rollback(self):
        for release in ("first", "second"):
            result = self.deploy(release)
            self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / "current/index.html").read_text(), "second")
        for release in ("first", "second"):
            self.assertEqual((self.root / "shared/assets" / f"{release}-hash.js").read_text(), release)
        self.assertNotEqual(self.deploy("failed", html_healthy=False).returncode, 0)
        self.assertEqual((self.root / "current/index.html").read_text(), "second")
        self.assertFalse((self.root / "service-events").exists())

    def test_the_overview_takes_the_front_and_the_editor_moves_to_app(self):
        build = self.root / "build" / "fronted"
        (build / "assets").mkdir(parents=True)
        (build / "index.html").write_text("editor")
        (build / "welcome.html").write_text("overview")
        target = self.root / "releases" / "fronted"
        target.mkdir(parents=True)
        subprocess.run(["tar", "-czf", str(target / "build.tar.gz"), "-C", str(build), "."], check=True)
        result = self.deploy("fronted")
        self.assertEqual(result.returncode, 0, result.stderr)
        current = self.root / "current"
        self.assertEqual((current / "index.html").read_text(), "overview")
        self.assertEqual((current / "app.html").read_text(), "editor")
        self.assertEqual((current / "welcome.html").read_text(), "overview")

    def test_assets_are_copied_without_the_nonportable_cp_n(self):
        script = (Path(__file__).with_name("deploy-lightsail.sh")).read_text()
        self.assertNotRegex(script, r"\bcp\s+-\w*n\b")
        self.assertIn("--update=none", script)

    def test_an_existing_asset_is_never_overwritten(self):
        shared = self.root / "shared/assets"
        shared.mkdir(parents=True)
        (shared / "first-hash.js").write_text("kept")
        self.assertEqual(self.deploy("first").returncode, 0)
        self.assertEqual((shared / "first-hash.js").read_text(), "kept")

    def test_failed_first_release_removes_current_link(self):
        self.assertNotEqual(self.deploy("first", html_healthy=False).returncode, 0)
        self.assertFalse((self.root / "current").is_symlink())
        self.assertFalse((self.root / "service-events").exists())


if __name__ == "__main__":
    unittest.main()
