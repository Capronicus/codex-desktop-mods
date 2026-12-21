"""Read and patch desktop archives, including builds with a separate webview ASAR."""
import hashlib
import json
from pathlib import Path
import shutil
import struct
import tempfile


def digest(data):
    return hashlib.sha256(data).hexdigest()


class _Archive:
    def __init__(self, path):
        self.path = Path(path)
        self.stream = self.path.open('rb')
        try:
            size, pickle_size, _, json_size = struct.unpack('<IIII', self.stream.read(16))
            if size != 4 or json_size > pickle_size - 4:
                raise ValueError('Unknown app archive format')
            self.header = self.stream.read(json_size)
            self.tree = json.loads(self.header)
            self.start = 8 + pickle_size
        except BaseException:
            self.stream.close()
            raise

    def read(self, entry):
        if entry.get('unpacked') or 'offset' not in entry:
            raise ValueError('Expected a packed app component')
        self.stream.seek(self.start + int(entry['offset']))
        data = self.stream.read(entry['size'])
        if len(data) != entry['size']:
            raise ValueError('Incomplete desktop archive')
        return data

    def write(self, destination, patches):
        end = self.stream.seek(0, 2)
        for entry, content in patches:
            block = entry['integrity']['blockSize']
            entry.update(offset=str(end - self.start), size=len(content))
            entry['integrity'].update(hash=digest(content), blocks=[
                digest(content[i:i + block]) for i in range(0, len(content), block)])
            end += len(content)
        encoded = json.dumps(self.tree, ensure_ascii=False, separators=(',', ':')).encode()
        payload = (4 + len(encoded) + 3) & ~3
        with destination.open('wb') as dst:
            dst.write(struct.pack('<IIII', 4, payload + 4, payload, len(encoded)))
            dst.write(encoded)
            dst.write(bytes(payload - 4 - len(encoded)))
            self.stream.seek(self.start)
            shutil.copyfileobj(self.stream, dst, 4 * 1024 * 1024)
            for _, content in patches:
                dst.write(content)


class Archive:
    """Expose one logical tree while retaining each entry's original archive owner."""
    def __init__(self, path):
        app = _Archive(path)
        self.archives = [app]
        self.stream = app.stream  # Kept for catalogue callers that need the source path.
        try:
            self.tree = {'files': dict(app.tree['files'])}
            if 'webview' not in self.tree['files']:
                webview = _Archive(Path(path).with_name('webview.asar'))
                self.archives.append(webview)
                self.tree['files']['webview'] = webview.tree['files']['webview']
            self.header_digest = digest(app.header) if len(self.archives) == 1 else digest(
                b'codex-split-asar\0' + b'\0'.join(bytes.fromhex(digest(a.header)) for a in self.archives))
            self.owners = {}
            def visit(entry, owner):
                self.owners[id(entry)] = owner
                for child in entry.get('files', {}).values():
                    visit(child, owner)
            for archive in self.archives:
                visit(archive.tree, archive)
        except BaseException:
            self.close()
            raise

    def read(self, entry):
        return self.owners[id(entry)].read(entry)

    def _invalidate_code_cache(self, patches):
        """Drop compiled CommonJS code for replaced scripts in the output only."""
        files = self.tree['files']
        index = files.get('.owl-cjs-cache.json')
        if not index:
            return
        modified = {id(entry) for entry, _ in patches}
        scripts = files['.vite']['files']['build']['files']
        cache = json.loads(self.read(index))
        removed = []
        for name, entry in scripts.items():
            key = '.vite/build/' + name
            if id(entry) in modified and key in cache:
                compiled = name + '.owl-cjs-cache'
                if compiled not in scripts or digest(self.read(scripts[compiled])) != cache[key]:
                    raise ValueError('Unexpected desktop code cache for ' + name)
                removed.append(compiled)
                del cache[key]
        if removed:
            for name in removed:
                del scripts[name]
            patches.append((index, json.dumps(cache, separators=(',', ':')).encode()))

    def write(self, destination, patches):
        """Stage every output before replacing anything; never follow destination symlinks."""
        destination = Path(destination)
        targets = {a: destination if i == 0 else destination.with_name(a.path.name)
                   for i, a in enumerate(self.archives)}
        for target in targets.values():
            if target.is_symlink() or any(target.resolve() == a.path.resolve() for a in self.archives):
                raise ValueError('The patched archive must be a separate regular file')
        patches = list(patches)
        self._invalidate_code_cache(patches)
        grouped = {a: [] for a in self.archives}
        seen = set()
        for entry, content in patches:
            if id(entry) in seen:
                raise ValueError('Duplicate archive patch')
            seen.add(id(entry))
            grouped[self.owners[id(entry)]].append((entry, content))
        with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
            for i, a in enumerate(self.archives):
                a.write(Path(tmp) / str(i), grouped[a])
            for i, a in enumerate(self.archives):
                (Path(tmp) / str(i)).replace(targets[a])

    def close(self):
        for archive in self.archives:
            archive.stream.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
