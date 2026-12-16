#!/usr/bin/env python3
"""Checks the existing LAN viewer on Android without sending projection commands."""
import argparse
import re
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = 'es.proyecta.ensayo.preview'

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--serial', required=True)
    args = parser.parse_args()
    base = ['adb', '-s', args.serial]
    passed = failed = 0

    def adb(*cmd, binary=False):
        return subprocess.run(base + list(cmd), check=True, capture_output=True,
                              text=not binary, encoding=None if binary else 'utf-8',
                              errors=None if binary else 'replace').stdout

    def snapshot():
        raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        start, end = raw.find('<?xml'), raw.find('</hierarchy>')
        if start < 0 or end < 0:
            raise RuntimeError('No se pudo leer el árbol de accesibilidad')
        nodes = list(ET.fromstring(raw[start:end + len('</hierarchy>')]).iter('node'))
        if not any(n.get('package') == PACKAGE for n in nodes):
            raise RuntimeError('La aplicación de prueba no está visible')
        return nodes

    def label(node):
        return node.get('text') or node.get('content-desc') or ''

    def wait_for(predicate, description):
        deadline = time.monotonic() + 25
        while time.monotonic() < deadline:
            nodes = snapshot()
            if predicate(nodes):
                return nodes
        raise RuntimeError('No se observó: ' + description)

    def press(target):
        nodes = wait_for(lambda items: any(label(n) == target for n in items), target)
        node = next(n for n in nodes if label(n) == target)
        match = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
        if not match:
            raise RuntimeError('Control sin posición accesible: ' + target)
        left, top, right, bottom = map(int, match.groups())
        if left >= right or top >= bottom:
            raise RuntimeError('Control fuera de pantalla: ' + target)
        adb('shell', 'input', 'tap', str((left + right) // 2), str((top + bottom) // 2))

    def full_view(nodes):
        app = next(n for n in nodes if n.get('package') == PACKAGE and n.get('class') == 'android.widget.FrameLayout')
        web = next(n for n in nodes if n.get('package') == PACKAGE and n.get('class') == 'android.webkit.WebView')
        return app.get('bounds') == web.get('bounds')

    def run(name, action):
        nonlocal passed, failed
        try:
            action()
            passed += 1
            print('PASS ' + name, flush=True)
        except Exception as error:
            failed += 1
            directory = Path(tempfile.mkdtemp(prefix='proyecta-viewer-device-'))
            (directory / 'error.txt').write_text(str(error), encoding='utf-8')
            try:
                (directory / 'pantalla.png').write_bytes(adb('exec-out', 'screencap', '-p', binary=True))
            except (OSError, subprocess.SubprocessError):
                pass
            print('FAIL ' + name + ' · evidencia privada: ' + str(directory), flush=True)
            raise

    try:
        run('abrir Visor', lambda: press('Visor'))
        run('seleccionar Escenario', lambda: press('Escenario'))
        run('entrar en pantalla limpia', lambda: press('Pantalla limpia'))
        run('pantalla completa y controles de salida', lambda: wait_for(
            lambda ns: any(label(n) == 'Mostrar controles' for n in ns)
            and not any(label(n) == 'Canciones' for n in ns) and full_view(ns), 'pantalla completa'))
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
        run('Atrás restaura navegación', lambda: wait_for(
            lambda ns: any(label(n) == 'Pantalla limpia' for n in ns)
            and any(label(n) == 'Canciones' for n in ns) and not full_view(ns), 'navegación normal'))
        run('volver a pantalla limpia', lambda: press('Pantalla limpia'))
        run('salir con Mostrar controles', lambda: press('Mostrar controles'))
        run('controles restaurados', lambda: wait_for(
            lambda ns: any(label(n) == 'Canciones' for n in ns) and not full_view(ns), 'controles normales'))
    except (Exception, KeyboardInterrupt):
        print(f'Resumen: {passed} PASS, {failed} FAIL', flush=True)
        return 1
    print(f'Resumen: {passed} PASS, {failed} FAIL', flush=True)
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
