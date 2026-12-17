"""Smoke test both portable ZIPs in a project with an ES module parent."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
for name, subdir in [('skill', 'happy-play'), ('workbuddy', '')]:
    with TemporaryDirectory() as tmp:
        project = Path(tmp)
        (project / 'package.json').write_text('{"type":"module"}', encoding='utf8')
        unpack = project / 'skills'
        with ZipFile(root / f'dist/happy-play-{name}.zip') as archive:
            archive.extractall(unpack)
        skill = unpack / subdir
        run(['node', 'scripts/play.js', '--version'], cwd=skill, check=True)
        output = project / 'preview.html'
        run(['node', 'scripts/build.js', 'examples/collector.html', output], cwd=skill, check=True)
        if output.read_text(encoding='utf8') != (skill / 'collector.html').read_text(encoding='utf8'):
            raise ValueError(f'{name} did not reproduce the collector example')
        if name == 'skill':
            run(['node', 'scripts/install.js', 'skill', unpack, '--update'], cwd=root, check=True)
        print(f'{name} ZIP verified')
