"""Install the mods in a per-user copy of the Windows ChatGPT desktop app."""
import argparse
import errno
from contextlib import contextmanager
import hashlib
import importlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import stat
import struct
import subprocess
import sys
import tempfile
import threading
import time

patcher = importlib.import_module('sidebar-colours')
SOURCE = Path(__file__).resolve().parent
FILES = (*patcher.MOD_FILES, 'windows_mods.py')
FAMILY = 'OpenAI.Codex_2p2nqsd0c76g0'
MARKER = 'Capronicus Codex Desktop Mods launcher'
EXE = 'ChatGPT.exe'
ASAR = Path('resources') / 'app.asar'
WEBVIEW = ASAR.with_name('webview.asar')
MANIFEST = ASAR.with_name('codex-mod-build.json')
REV = re.compile(r'[0-9a-f]{64}')
STAGING = re.compile(r'tmp[0-9a-z_]{8}')
# Electron binds the desktop archives in its INTEGRITY/ELECTRONASAR resource.
INTEGRITY = re.compile(
    rb'\[\{"file":"resources\\\\app\.asar","alg":"SHA256","value":"([0-9a-fA-F]{64})"\}'
    rb'(?:,\{"file":"resources\\\\webview\.asar","alg":"SHA256","value":"([0-9a-fA-F]{64})"\})?\]')


def data_dir():
    return Path(os.environ['LOCALAPPDATA']) / 'OpenAI' / 'Capronicus' / 'CodexDesktopMods'


def shortcut():
    return Path(os.environ['APPDATA']) / 'Microsoft/Windows/Start Menu/Programs/ChatGPT (Desktop Mods).lnk'


def powershell(script, **variables):
    # User paths are data, never interpolated into shell commands.
    exe = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    output = subprocess.run([str(exe), '-NoProfile', '-NonInteractive', '-Command',
        "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); " + script],
        env={**os.environ, **{k: str(v) for k,v in variables.items()}}, capture_output=True,
        encoding='utf-8', errors='replace', timeout=45, creationflags=subprocess.CREATE_NO_WINDOW)
    if output.returncode:
        raise ValueError(output.stderr.strip() or 'Windows PowerShell failed.')
    return output.stdout.strip()


def package():
    info = powershell("""
        $p=Get-AppxPackage -Name OpenAI.Codex |
          Where-Object {$_.PackageFamilyName -eq $env:MOD_FAMILY} |
          Sort-Object Version -Descending | Select-Object -First 1
        if ($p) { @{root=$p.InstallLocation; version=$p.Version.ToString()} | ConvertTo-Json -Compress }
    """, MOD_FAMILY=FAMILY)
    if not info:
        return None
    props = json.loads(info)
    return Path(props['root']) / 'app', props['version']


def asar_hash(archive):
    with archive.open('rb') as src:
        tag, _, _, size = struct.unpack('<IIII', src.read(16))
        if tag != 4 or not 0 < size <= 64 * 1024 * 1024:
            raise ValueError('Unknown desktop archive header.')
        header = src.read(size)
        if len(header) != size:
            raise ValueError('Incomplete desktop archive header.')
    return hashlib.sha256(header).hexdigest()


def set_integrity(app, stage):
    """Verify every original header before updating the staged copy's records."""
    exe = stage / EXE
    image = exe.read_bytes()
    if image[:2] != b'MZ':
        raise ValueError('Unrecognised Windows executable.')
    matches = list(INTEGRITY.finditer(image))
    names = archives(app)
    expected = tuple(asar_hash(app / name).encode('ascii') for name in names)
    if (len(matches) != 1 or archives(stage) != names
            or tuple(h.lower() for h in matches[0].groups() if h) != expected):
        raise ValueError('The installed executable and original app archive headers do not match.')
    replacements = [asar_hash(stage / name).encode('ascii') for name in names]
    # Fixed-length replacement keeps both resource offsets and checks intact.
    with exe.open('r+b') as dst:
        for index, digest in enumerate(replacements, 1):
            dst.seek(matches[0].start(index))
            dst.write(digest)


def tool_version():
    digest = hashlib.sha256()
    for name in FILES:
        digest.update((SOURCE / name).read_bytes())
    return digest.hexdigest()


def archives(app):
    return (ASAR, WEBVIEW) if (app / WEBVIEW).is_file() else (ASAR,)


def revision(app, version, tools):
    digest = hashlib.sha256((str(app) + '\0' + version + '\0' + tools).encode('utf-8'))
    for name in (Path(EXE), *archives(app)):
        digest.update(name.as_posix().encode())
        st = (app / name).stat()
        digest.update(struct.pack('<QQ', st.st_size, st.st_mtime_ns))
    return digest.hexdigest()


def cache_directory(path):
    info = path.lstat()
    return (stat.S_ISDIR(info.st_mode)
            and not getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def retire(path):
    # A previous cleanup may still have a retired copy of the same revision.
    return path.rename(path.with_name('retired-' + secrets.token_hex(32)))


def complete(app, dest, key):
    try:
        if not cache_directory(dest) or not cache_directory(dest / 'resources'):
            return False
        for name in (EXE, '.complete', MANIFEST, *archives(app)):
            info = (dest / name).lstat()
            if (not stat.S_ISREG(info.st_mode) or not info.st_size
                    or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                return False
        return (dest / '.complete').read_text(encoding='ascii') == key
    except (OSError, UnicodeError):
        return False


def failure(root, key):
    try:
        doc = json.loads((root / 'unsupported.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) and doc.get('revision') == key and isinstance(doc.get('reason'), str) else None


def runtime(app, version, root, retry=False):
    from renderer_1117 import UnsupportedBuild
    key = revision(app, version, tool_version())
    cache = root / 'runtimes'
    dest = cache / key
    cache.mkdir(parents=True, exist_ok=True)
    if not cache_directory(cache):
        raise ValueError('Expected an ordinary runtime cache directory.')
    if os.path.lexists(dest):
        if not cache_directory(dest):
            raise ValueError('The runtime cache path is not an ordinary directory.')
        if complete(app, dest, key):
            return dest
        if running_copy(dest):
            raise ValueError('Quit the modded desktop app, including its tray icon, then retry to rebuild its cached copy.')
        retire(dest)
    blocked = failure(root, key)
    if blocked:
        if not retry:
            raise ValueError(blocked['reason'])
        # A fresh probe may fail for a transient reason. Do not retain an older refusal.
        (root / 'unsupported.json').unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        stage = Path(tmp) / 'app'
        (stage / 'resources').mkdir(parents=True)
        original = app / ASAR
        # The patcher validates before writing anything. Reject incompatible
        # renderers before copying the rest of the Store installation.
        try:
            report = patcher.patch_archive(stage / ASAR, archive=original)
        except UnsupportedBuild as error:
            if key == revision(app, version, tool_version()):
                patcher.atomic_write(root / 'unsupported.json', json.dumps({
                    'revision': key, 'reason': str(error), 'compatibility': error.report}).encode())
            raise

        def skip(folder, names):
            if Path(folder) != app / 'resources':
                return []
            return [name.name for name in archives(app) if (stage / name).is_file()]

        shutil.copytree(app, stage, copy_function=shutil.copyfile, ignore=skip, dirs_exist_ok=True)
        (stage / 'resources/codex-mod-build.json').write_text(
            json.dumps({**patcher.build_info(), 'compatibility': report}), encoding='utf-8')
        if key != revision(app, version, tool_version()):
            raise ValueError('Windows updated ChatGPT during installation. Retry the operation.')
        set_integrity(app, stage)
        if key != revision(app, version, tool_version()):
            raise ValueError('Windows updated ChatGPT during installation. Retry the operation.')
        (stage / '.complete').write_text(key, encoding='ascii')
        if not complete(app, stage, key):
            raise ValueError('The staged desktop copy is incomplete.')
        stage.rename(dest)
        (root / 'unsupported.json').unlink(missing_ok=True)
    return dest


@contextmanager
def locked():
    import msvcrt
    root = data_dir()
    root.mkdir(parents=True, exist_ok=True)
    with (root / 'install.lock').open('a+b') as lock:
        lock.seek(0)
        # Store updates can take longer than the ten-second LK_LOCK limit.
        deadline = time.monotonic() + 240
        while True:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError as exc:
                if exc.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK) or time.monotonic() >= deadline:
                    raise
                time.sleep(0.5)
        try:
            yield root
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def shortcut_kind():
    link = shortcut()
    if not link.exists():
        return 'stock'
    description = powershell("((New-Object -ComObject WScript.Shell).CreateShortcut($env:MOD_LINK)).Description",
                             MOD_LINK=link)
    return 'mod' if description == MARKER else 'custom'


def save_shortcut(root, tools, exe):
    link = shortcut()
    link.parent.mkdir(parents=True, exist_ok=True)
    # A .lnk in the same directory makes the final switch atomic.
    with tempfile.TemporaryDirectory(dir=link.parent) as tmp:
        staged = Path(tmp) / link.name
        python = Path(sys.executable)
        windowed = python.with_name('pythonw.exe')
        powershell("""
            $s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:MOD_LINK)
            $s.TargetPath=$env:MOD_PYTHON; $s.Arguments=$env:MOD_ARGS
            $s.Description=$env:MOD_MARKER; $s.WorkingDirectory=$env:MOD_ROOT
            $s.IconLocation=$env:MOD_ICON+',0'; $s.Save()
        """, MOD_LINK=staged, MOD_PYTHON=windowed if windowed.is_file() else python,
            MOD_ARGS=subprocess.list2cmdline(['-B', str(tools / 'windows_mods.py'), 'launch']),
            MOD_ROOT=root, MOD_MARKER=MARKER, MOD_ICON=exe)
        os.replace(staged, link)


def install_tools(root):
    parent = root / 'tools'
    dest = parent / tool_version()
    if not dest.is_dir():
        parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=parent) as tmp:
            stage = Path(tmp) / 'tools'
            stage.mkdir()
            for name in FILES:
                shutil.copyfile(SOURCE / name, stage / name)
            stage.rename(dest)
    return dest


def running_copy(directory):
    # Do not remove even a helper DLL while the old runtime is in use.
    answer = powershell("""
        $prefix=$env:MOD_CACHE+'\x5c'
        $processes=Get-CimInstance Win32_Process -ErrorAction Stop
        foreach ($p in $processes) {
          if ($p.ExecutablePath -and $p.ExecutablePath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) {
            Write-Output 'busy'; break
          }
          if (!$p.ExecutablePath -and $p.Name -in @('ChatGPT.exe','Codex.exe')) { Write-Output 'busy'; break }
        }
    """, MOD_CACHE=directory)
    return answer == 'busy'


def cache_entries(root):
    import runtime_cache
    cache = root / 'runtimes'
    try:
        state = json.loads((root / 'runtime.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        state = {}
    if not isinstance(state, dict):
        state = {}
    try:
        # One process query for the entire inventory, including old revisions.
        identifiers = powershell(r"""
            $prefix=$env:MOD_CACHE+'\'
            foreach ($p in (Get-CimInstance Win32_Process -ErrorAction Stop)) {
              if (!$p.ExecutablePath -and $p.Name -in @('ChatGPT.exe','Codex.exe')) { Write-Output '?'; break }
              if ($p.ExecutablePath -and $p.ExecutablePath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) {
                Write-Output $p.ExecutablePath.Substring($prefix.Length).Split('\')[0]
              }
            }
        """, MOD_CACHE=cache)
        busy = None if '?' in identifiers else set(identifiers.lower().splitlines())
    except (OSError, ValueError, subprocess.SubprocessError):
        busy = None
    return runtime_cache.inspect_cache(cache, state.get('current'), state.get('previous'), busy)


def prune(root, keep=None, previous=None):
    directory = root / 'runtimes'
    if not directory.is_dir():
        return True
    if not cache_directory(directory):
        raise ValueError('Expected an ordinary runtime cache directory.')
    old = [p for p in directory.iterdir() if REV.fullmatch(p.name) and p not in (keep, previous) and cache_directory(p)]
    retired = [p for p in directory.glob('retired-*') if REV.fullmatch(p.name[8:]) and cache_directory(p)]
    # An interrupted rebuild leaves its staging copy. Builds hold the install lock,
    # so any staging directory seen here is finished with.
    retired += [p for p in directory.glob('tmp*') if STAGING.fullmatch(p.name) and cache_directory(p)]
    if (old or retired) and running_copy(directory):
        return False
    done = True
    for path in old:
        try:
            retired.append(retire(path))
        except OSError as exc:
            if getattr(exc, 'winerror', None) not in (5, 32, 33, 183):
                raise
            done = False
    for path in retired:
        try:
            shutil.rmtree(path)
        except OSError as exc:
            if getattr(exc, 'winerror', None) not in (5, 32, 33):
                raise
            done = False
    return done


def prune_unused(root, keep):
    # A denied process query or a locked old helper should not block the new app.
    try:
        current = json.loads((root / 'runtime.json').read_text(encoding='utf-8'))
        if not isinstance(current, dict) or current.get('current') != keep.name:
            return
        previous = current.get('previous')
        if previous is not None and not (isinstance(previous, str) and REV.fullmatch(previous)):
            return
        prune(root, keep, keep.parent / previous if previous else None)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass


def status():
    pkg = package()
    kind = shortcut_kind()
    if pkg is None:
        state = 'desktop_package_missing'
    elif kind == 'custom':
        state = 'personal_launcher_in_use'
    elif kind == 'stock':
        state = 'not_installed'
    else:
        key = revision(*pkg, tool_version())
        path = data_dir() / 'runtimes' / key
        state = 'ready' if complete(pkg[0], path, key) else 'needs_refresh'
        blocked = failure(data_dir(), key)
        if state != 'ready' and blocked:
            return {'desktop_build': pkg[1], 'menu_launcher': kind, 'patch_state': 'incompatible_build',
                    'reason': blocked.get('reason'), 'compatibility': blocked.get('compatibility'),
                    'compatibility_source': 'cached failure'}
    result = {'desktop_build': pkg and pkg[1], 'menu_launcher': kind, 'patch_state': state}
    if state == 'ready':
        patcher.add_cached_report(result, path / 'resources/codex-mod-build.json')
    return result


def save_ready(root, dest):
    try:
        current = json.loads((root / 'runtime.json').read_text(encoding='utf-8'))
        if isinstance(current, dict) and current.get('current') == dest.name and (root / 'build-ready.json').is_file():
            return
    except (OSError, ValueError):
        current = {}
    previous = current.get('current') if isinstance(current, dict) else None
    if previous == dest.name:
        previous = current.get('previous')
    if not isinstance(previous, str) or not REV.fullmatch(previous) or previous == dest.name:
        # Older launchers only saved a build manifest. Retain the newest
        # complete copy on upgrade, even when the previous app has exited.
        import runtime_cache
        candidates = []
        for candidate in dest.parent.iterdir():
            if candidate != dest and REV.fullmatch(candidate.name):
                try:
                    if runtime_cache.windows_layout(candidate):
                        candidates.append((candidate.stat().st_mtime_ns, candidate.name))
                except (OSError, UnicodeError):
                    continue
        previous = max(candidates)[1] if candidates else None
    patcher.atomic_write(root / 'build-ready.json', (dest / MANIFEST).read_bytes())
    patcher.atomic_write(root / 'runtime.json', json.dumps({'current':dest.name,'previous':previous}).encode())


def apply():
    with locked() as root:
        if shortcut_kind() == 'custom':
            raise ValueError('A different Start menu shortcut already uses this name.')
        pkg = package()
        if not pkg:
            raise ValueError('Install the Windows ChatGPT desktop app with Codex from the Microsoft Store.')
        dest = runtime(*pkg, root, retry=True)
        tools = install_tools(root)
        save_shortcut(root, tools, pkg[0] / EXE)
        save_ready(root, dest)
        prune_unused(root, dest)
    return 'Installed. Fully quit ChatGPT, then open ChatGPT (Desktop Mods) from Start.'


def remove():
    with locked() as root:
        if shortcut_kind() == 'mod':
            shortcut().unlink()
        for name in ('build-ready.json', 'runtime.json', 'unsupported.json'):
            (root / name).unlink(missing_ok=True)
        if not prune(root):
            return 'Shortcut removed. Quit the modded app and run removal again to clean up the cache.'
        directory = root / 'tools'
        if directory.is_dir():
            for path in directory.iterdir():
                if REV.fullmatch(path.name) and (path / 'windows_mods.py').is_file():
                    shutil.rmtree(path)
    return 'Removed the Windows mod launcher and cached app. Your chat profile is preserved.'


def with_progress(task):
    """Run a long rebuild beside a small window, so the first launch after an update is not silent."""
    try:
        import tkinter
        from tkinter import ttk
    except ImportError:
        return task()
    outcome = {}

    def work():
        try:
            outcome['value'] = task()
        except BaseException as exc:
            outcome['error'] = exc

    worker = threading.Thread(target=work, daemon=True)
    worker.start()
    # The window is a courtesy. Whatever happens to it, the rebuild decides the result.
    try:
        window = tkinter.Tk()
        window.title('Codex Desktop Mods')
        window.resizable(False, False)
        window.protocol('WM_DELETE_WINDOW', lambda: None)
        ttk.Label(window, padding=16, text='Preparing ChatGPT with your desktop mods.\n'
                  'This runs once after each app update and can take a minute.').pack()
        bar = ttk.Progressbar(window, mode='indeterminate', length=320)
        bar.pack(padx=16, pady=(0, 16))
        bar.start(12)

        def poll():
            if worker.is_alive():
                window.after(200, poll)
            else:
                window.destroy()

        window.after(200, poll)
        window.mainloop()
    except Exception:
        pass
    worker.join()
    if 'error' in outcome:
        raise outcome['error']
    return outcome['value']


def start_packaged(exe):
    # The app discovers the registered core, sandbox service and profile through
    # its MSIX identity. Keep that identity when starting the private copy.
    powershell("Invoke-CommandInDesktopPackage -PackageFamilyName $env:MOD_FAMILY "
               "-AppId App -Command $env:MOD_EXE", MOD_FAMILY=FAMILY, MOD_EXE=exe)


def open_stock():
    subprocess.Popen(['explorer.exe', 'shell:AppsFolder\\' + FAMILY + '!App'])


def launch():
    try:
        with locked() as root:
            pkg = package()
            if not pkg:
                raise ValueError('The Windows ChatGPT package is unavailable.')
            key = revision(*pkg, tool_version())
            ready = complete(pkg[0], root / 'runtimes' / key, key) or failure(root, key)
            dest = runtime(*pkg, root) if ready else with_progress(lambda: runtime(*pkg, root))
            save_ready(root, dest)
            prune_unused(root, dest)
            start_packaged(dest / EXE)
    except Exception as exc:  # Any failure to prepare the patched copy opens the stock app.
        import ctypes
        open_stock()
        ctypes.windll.user32.MessageBoxW(None, 'Opening the standard ChatGPT app.\n\n' + str(exc),
                                         'Codex Desktop Mods', 0x40)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['status', 'install', 'launch', 'uninstall'])
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.exit(1, 'This launcher runs on Windows. On Linux use sidebar-colours.py.\n')
    actions = {'status': status, 'install': apply, 'uninstall': remove, 'launch': launch}
    try:
        result = actions[args.action]()
        if result is not None:
            print(json.dumps(result) if isinstance(result, dict) else result)
    except (OSError, ValueError, KeyError, struct.error, subprocess.SubprocessError) as exc:
        parser.exit(1, str(exc) + '\n')


if __name__ == '__main__':
    main()
