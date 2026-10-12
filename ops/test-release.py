"""Exercise the deploy script's remote phase in an isolated filesystem.

HTTP and systemd are stubbed; real tar, node, shell, and filesystem operations run.
The filesystem shims give macOS Linux mv -Tf and cp -an semantics.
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
        node = shutil.which("node")
        self.assertIsNotNone(node)
        self.script = REMOTE.replace("/var/www/vizio", str(self.root)).replace("/usr/local/bin/node", shlex.quote(node))
        for release in ("first", "second", "failed"):
            build = self.root / "build" / release
            (build / "assets").mkdir(parents=True)
            (build / "server").mkdir()
            (build / "server/index.js").write_text("// relay placeholder")
            (build / "index.html").write_text(release)
            (build / "assets" / f"{release}-hash.js").write_text(release)
            target = self.root / "releases" / release
            target.mkdir(parents=True)
            subprocess.run(["tar", "-czf", str(target / "build.tar.gz"), "-C", str(build), "."], check=True)

    def deploy(self, release, *, html_healthy=True, relay_healthy=True, restart_healthy=True):
        stubs = f"""
        systemctl() {{ return 0; }}
        sudo() {{
          printf '%s\\n' "$*" >> {shlex.quote(str(self.root / 'service-events'))}
          {'return 0' if restart_healthy else 'return 1'}
        }}
        sleep() {{ return 0; }}
        mv() {{
          {shlex.quote(sys.executable)} -c 'import os,sys; os.replace(sys.argv[1],sys.argv[2])' "$2" "$3"
        }}
        cp() {{
          {shlex.quote(sys.executable)} -c 'import pathlib,shutil,sys; src=pathlib.Path(sys.argv[1]); dst=pathlib.Path(sys.argv[2]); [shutil.copy2(p,dst/p.name) for p in src.iterdir() if not (dst/p.name).exists()]' "$2" "$3"
        }}
        curl() {{
          case "$*" in
            *3001/api/ai/health*) printf '%s' '{'{"enabled":true,"keyConfigured":false}' if relay_healthy else '{"enabled":false}'}' ;;
            *) {'cat index.html' if html_healthy else 'printf broken'} ;;
          esac
        }}
        """
        return subprocess.run(["bash", "-s", "--", release], input=stubs + self.script,
                              text=True, capture_output=True, cwd=self.root)

    def test_release_archive_includes_importable_relay_registry(self):
        repo = Path(__file__).resolve().parent.parent
        packaging = next(line for line in (repo / 'ops/deploy-lightsail.sh').read_text().splitlines() if line.startswith('COPYFILE_DISABLE='))
        archive = self.root / 'actual-release.tar.gz'
        result = subprocess.run(['bash', '-c', packaging], cwd=repo, env={**os.environ, 'archive': str(archive)}, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        extracted = self.root / 'extracted'
        extracted.mkdir()
        with tarfile.open(archive) as package:
            self.assertIn('shared/assistant-providers.js', package.getnames())
            self.assertIn('shared/package.json', package.getnames())
            for member in package.getmembers():
                self.assertFalse(Path(member.name).is_absolute())
                self.assertNotIn('..', Path(member.name).parts)
            package.extractall(extracted)
        result = subprocess.run(['node', '--input-type=module', '-e', "import('./server/index.js').then(m => { if(typeof m.createRelayServer !== 'function') process.exit(1) })"], cwd=extracted, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_asset_retention_and_healthcheck_rollback(self):
        for release in ("first", "second"):
            result = self.deploy(release)
            self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / "current/index.html").read_text(), "second")
        for release in ("first", "second"):
            self.assertEqual((self.root / "shared/assets" / f"{release}-hash.js").read_text(), release)
        self.assertNotEqual(self.deploy("failed", html_healthy=False).returncode, 0)
        self.assertEqual((self.root / "current/index.html").read_text(), "second")
        self.assertEqual((self.root / "service-events").read_text().count('restart vizio-ai.service'), 4)

    def test_failed_relay_health_restores_previous_release_and_restarts_it(self):
        self.assertEqual(self.deploy("first").returncode, 0)
        self.assertNotEqual(self.deploy("failed", relay_healthy=False).returncode, 0)
        self.assertEqual((self.root / "current/index.html").read_text(), "first")
        self.assertEqual((self.root / "service-events").read_text().count('restart vizio-ai.service'), 3)

    def test_failed_first_release_removes_current_link_and_stops_relay(self):
        self.assertNotEqual(self.deploy("first", html_healthy=False).returncode, 0)
        self.assertFalse((self.root / "current").is_symlink())
        self.assertIn('stop vizio-ai.service', (self.root / "service-events").read_text())

    def test_restart_failure_rolls_back(self):
        self.assertEqual(self.deploy("first").returncode, 0)
        self.assertNotEqual(self.deploy("failed", restart_healthy=False).returncode, 0)
        self.assertEqual((self.root / "current/index.html").read_text(), "first")


if __name__ == "__main__":
    unittest.main()
